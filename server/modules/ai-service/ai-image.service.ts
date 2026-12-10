import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { FileService } from '@server/selfhosted/platform.module';
import { readFileSync, createWriteStream } from 'fs';
import { unlink, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomBytes } from 'crypto';
import type { IncomingMessage } from 'http';
import type { AiTaskType, AuthType } from '@shared/api.interface';
import { MAX_IMAGE_PROMPT_LENGTH } from '@server/common/utils/image-url.util';
import { CostLogsService } from '../cost-stats/cost-logs.service';
import { AiCacheService } from './ai-cache.service';
import { AiFallbackService } from './ai-fallback.service';
import type { UnifiedAiResult } from './ai-common.types';
import { calcImagePoints } from './ai-common.types';
import type { ImageGenerationResponse } from './dto/ai-generation.dto';

const ZHIYING_IMAGE_MAX_BYTES = 16 * 1024 * 1024;

@Injectable()
export class AiImageService {
  private readonly logger = new Logger(AiImageService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly aiCacheService: AiCacheService,
    private readonly aiFallbackService: AiFallbackService,
    private readonly costLogService: CostLogsService,
    private readonly fileService: FileService,
  ) {}

  /**
   * 统一的参考图预处理：将平台内部存储路径转为 base64 data URL
   * - data: 开头直接返回
   * - http/https 开头直接返回（公网 URL 外部服务商可下载）
   * - 内部路径（/spark/ 或 /app/ + storage/object/）→ 下载后转 base64 内联
   * 失败记 warn，返回原 URL（下游服务商可能自行丢弃）
   */
  private async prepareImageRef(url: string): Promise<string> {
    if (!url) return url;
    if (url.startsWith('data:')) return url;
    if (url.startsWith('http://') || url.startsWith('https://')) return url;

    const isInternalPath =
      (url.startsWith('/spark/') || url.startsWith('/app/')) &&
      url.includes('storage/object/');
    if (!isInternalPath) return url;

    try {
      const serverPort = process.env.SERVER_PORT || '3000';
      const internalUrl = `http://localhost:${serverPort}${url}`;
      this.logger.debug(`图片生成-内部路径转 base64: ${url.slice(0, 100)}`);

      const downloadResponse = await firstValueFrom(
        this.httpService.get<ArrayBuffer>(internalUrl, {
          responseType: 'arraybuffer',
          timeout: 60000,
        }),
      );
      const buffer = Buffer.from(downloadResponse.data);
      const fileName = url.split('/').pop() ?? 'image.png';
      const mimeType = this.inferMimeType(fileName);
      return `data:${mimeType};base64,${buffer.toString('base64')}`;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`图片生成-参考图预处理失败: ${errMsg}，保留原 URL`);
      return url;
    }
  }

  private inferMimeType(fileName: string): string {
    const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
    switch (ext) {
      case 'png': return 'image/png';
      case 'jpg':
      case 'jpeg': return 'image/jpeg';
      case 'webp': return 'image/webp';
      case 'gif': return 'image/gif';
      default: return 'image/png';
    }
  }

  async callImageGeneration(
    taskType: AiTaskType,
    prompt: string,
    options?: { size?: string; aspectRatio?: string; n?: number; model?: string; refType?: string; refId?: string; providerConfigId?: string; referenceImages?: string[] },
  ): Promise<UnifiedAiResult<{ url: string }>> {
    let modelUsed = '';
    let providerName = '';
    const imageCount = options?.n ?? 1;
    const refContext = { refType: options?.refType, refId: options?.refId };
    let recordType: 'estimated' | 'actual' = 'estimated';
    let rawCredits: string | undefined;
    let rawReceipt: Record<string, unknown> | undefined;
    let refImagesIgnored = false;
    let refImagesIgnoredCount = 0;
    let refImagesIgnoredReason = '';
    let refImagesZhiyingUploadFailed = 0;
    const result = await this.aiFallbackService.callWithFallback(
      taskType,
      async (config, model) => {
        providerName = config.platform;
        const url = this.aiCacheService.buildUrl(config.baseUrl, config.imageEndpoint);
        const headers: Record<string, string> = {
          ...this.aiCacheService.buildAuthHeaders(
            config.authType as AuthType,
            config.apiKey,
            config.authHeaderName,
          ),
          'Content-Type': 'application/json',
        };

        let finalPrompt = prompt;
        if (this.isShapewearProduct(prompt)) {
          finalPrompt = `${finalPrompt}\n\nSafety constraints: Product display only, everyday wear style, non-sexual presentation, no suggestive poses, non-medical claims, appropriate coverage.`;
        }

        // prompt 长度保护：超长则截断，避免触发服务商 token 上限导致全链回退失败
        if (finalPrompt.length > MAX_IMAGE_PROMPT_LENGTH) {
          const originalLen = finalPrompt.length;
          finalPrompt = `${finalPrompt.slice(0, 29900)}... [prompt truncated due to length limit]`;
          this.logger.warn(
            `图片生成 prompt 过长，已从 ${originalLen} 截断到 ${MAX_IMAGE_PROMPT_LENGTH}`,
          );
        }

        const modelToUse = model;
        modelUsed = modelToUse;

        const body: Record<string, unknown> = {
          model: modelToUse,
          prompt: finalPrompt,
          n: options?.n ?? 1,
          size: options?.size ?? '1024x1024',
        };

        const refImagesRaw = options?.referenceImages ?? [];
        const refImages = refImagesRaw.length > 0
          ? await Promise.all(refImagesRaw.map((u: string) => this.prepareImageRef(u)))
          : [];
        const baseUrlLower = config.baseUrl.toLowerCase();
        const platformLower = (config.platform || '').toLowerCase();
        const isZhiying = platformLower.includes('智颖')
          || baseUrlLower.includes('zhiyingai');
        const isLjvideo = platformLower.includes('ljvideo')
          || platformLower.includes('灵境')
          || baseUrlLower.includes('ljvideo');

        let imageUrl = url;
        let imageBody = body;
        let imageHeaders = headers;
        let responseParser: (resp: { data: Record<string, unknown> }) => { url?: string; b64Json?: string; usage?: unknown; credits?: string };

        if (isZhiying) {
          const ratio = options?.aspectRatio || this.sizeToRatio(options?.size ?? '1024x1024');
          const zhiyingResult = await this.callZhiyingImageGeneration(
            config, modelToUse, finalPrompt, ratio,
            options?.n ?? 1, refImages, headers,
          );
          return { url: zhiyingResult.imageUrl };
        }

        if (isLjvideo) {
          const ratio = options?.aspectRatio || this.sizeToRatio(options?.size ?? '1024x1024');
          const ljResult = await this.callLjvideoImageGeneration(
            config, modelToUse, finalPrompt, ratio,
            refImages, headers,
          );
          return { url: ljResult.imageUrl };
        }

        if (options?.aspectRatio && !options?.size) {
          body.size = this.ratioToSize(options.aspectRatio);
        }

        const reqHeaders = headers;
        if (refImages.length > 0) {
          body.reference_images = refImages;
          this.logger.log(
            `[图片生成] ${config.platform} 透传${refImages.length}张参考图（reference_images 字段）`,
          );
        }

        const response = await firstValueFrom(
          this.httpService.post<ImageGenerationResponse>(
            url,
            body,
            { headers: reqHeaders, timeout: this.getImageTimeout(modelToUse) },
          ),
        );

        const dataList = response.data.data;
        if (!dataList || !Array.isArray(dataList) || dataList.length === 0) {
          const respPreview = JSON.stringify(response.data).slice(0, 200);
          throw new BadRequestException(`图片生成响应为空或格式异常: ${respPreview}`);
        }
        const data = dataList[0];
        if (data?.url) {
          // 检查响应中是否有用量/费用字段（智增增等 OpenAI 兼容平台）
          // OpenAI 兼容平台响应结构因服务商而异，基础 data[0].url 路径外，
          // usage/credits 等字段不固定，用 Record<string, unknown> 安全读取
          const respData = response.data as unknown as Record<string, unknown>;
          if (respData.usage && typeof respData.usage === 'object') {
            recordType = 'actual';
            rawReceipt = { usage: respData.usage };
          } else {
            // 尝试从其他可能字段提取积分信息
            const creditFields = ['credits', 'cost', 'points', 'cost_points', 'consumed_points'];
            for (const field of creditFields) {
              const val = respData[field];
              if (val !== undefined && val !== null && String(val).length > 0) {
                recordType = 'actual';
                rawCredits = String(val);
                rawReceipt = { [field]: val };
                break;
              }
            }
          }
          return { url: data.url };
        }
        if (data?.b64_json) {
          // base64 返回先上传到云存储，避免下游把超长 data URL 再拼进 prompt
          const dataUrl = `data:image/png;base64,${data.b64_json}`;
          try {
            const buffer = Buffer.from(data.b64_json, 'base64');
            const fileMeta = await this.fileService.upload(buffer, {
              fileName: `ai-gen-${Date.now()}.png`,
              contentType: 'image/png',
              upsert: false,
            });
            if (fileMeta?.downloadURL) {
              return { url: fileMeta.downloadURL };
            }
          } catch (uploadErr) {
            const errMsg = uploadErr instanceof Error
              ? uploadErr.message
              : String(uploadErr);
            this.logger.error(
              `生图 base64 上传云存储失败，降级返回 data URL: ${errMsg}`,
            );
          }
          return { url: dataUrl };
        }
        throw new BadRequestException('图片生成结果为空');
      },
      'callImageGeneration',
      refContext,
      options?.providerConfigId,
      options?.model,
    );

    // 计算费用：calcImagePoints 按每张计费
    const pointsPerImage = calcImagePoints(modelUsed);
    const points = Math.round(pointsPerImage * imageCount * 100) / 100;
    const finalRecordType = recordType as 'estimated' | 'actual';
    result.pointsCharged = points;
    result.recordType = finalRecordType;
    if (rawCredits) result.rawCredits = rawCredits;
    if (rawReceipt) result.rawReceipt = rawReceipt;
    if (finalRecordType === 'actual' && rawCredits) result.currency = 'POINTS';

    const capability = this.aiCacheService.getCapabilityForTask(taskType);
    void this.costLogService.record({
      taskType,
      capability,
      providerId: result.providerConfigId,
      providerName,
      model: result.model,
      refType: options?.refType,
      refId: options?.refId,
      quantity: imageCount,
      points,
      status: 'success',
      recordType,
      rawCredits,
      currency: 'POINTS',
      rawReceipt,
    }).catch((e) => this.logger.warn('费用日志记录失败', e));

    if (refImagesIgnored) {
      result.metadata = {
        ...(result.metadata ?? {}),
        referenceImagesIgnored: true,
        referenceImagesIgnoredCount: refImagesIgnoredCount,
        referenceImagesIgnoredReason: refImagesIgnoredReason,
      };
    }
    if (refImagesZhiyingUploadFailed > 0) {
      result.metadata = {
        ...(result.metadata ?? {}),
        referenceImagesUploadFailed: refImagesZhiyingUploadFailed,
      };
    }

    return result;
  }

  /**
   * 根据模型决定图片生成超时时间
   * 默认 3 分钟，慢速模型统一延长避免超时
   */
  private getImageTimeout(model: string): number {
    // 图片生成默认3分钟超时，慢速模型适当延长
    const lower = model.toLowerCase();
    if (lower.includes('gpt-image') || lower.includes('dall') || lower.includes('flux')) {
      return 180000;
    }
    return 180000;
  }

  private sizeToRatio(size: string): string {
    const m = size.match(/^(\d+)x(\d+)$/i);
    if (!m) return '9:16';
    const w = Number(m[1]);
    const h = Number(m[2]);
    const g = (a: number, b: number): number => b === 0 ? a : g(b, a % b);
    const d = g(w, h);
    return `${w / d}:${h / d}`;
  }

  private ratioToSize(ratio: string): string {
    switch (ratio) {
      case '1:1': return '1024x1024';
      case '9:16': return '1024x1792';
      case '16:9': return '1792x1024';
      case '4:3': return '1024x768';
      case '3:4': return '768x1024';
      case '3:2': return '1024x682';
      case '2:3': return '682x1024';
      default: return '1024x1024';
    }
  }

  // ====== 智颖图片生成（统一 /v1/generations 端点，异步轮询） ======

  private async callZhiyingImageGeneration(
    config: typeof import('@server/database/schema').apiConfigs.$inferSelect,
    model: string,
    prompt: string,
    aspectRatio: string,
    n: number,
    referenceImages: string[],
    baseHeaders: Record<string, string>,
  ): Promise<{ imageUrl: string; usage?: unknown }> {
    const base = config.baseUrl.replace(/\/$/, '');
    const endpoint = config.imageEndpoint || '/generations';
    const genUrl = `${base}${endpoint}`;

    const body: Record<string, unknown> = {
      model,
      prompt,
      aspect_ratio: aspectRatio,
    };

    if (n > 1) {
      body.n = n;
    }

    if (referenceImages.length > 0) {
      const fileIds: string[] = [];
      let uploadFailedCount = 0;
      for (const refImg of referenceImages) {
        const fileId = await this.uploadZhiyingImage(refImg, config, baseHeaders);
        if (fileId) {
          fileIds.push(fileId);
        } else {
          uploadFailedCount += 1;
        }
      }
      if (fileIds.length > 0) {
        body.reference_images = fileIds;
        this.logger.log(
          `[图片生成-智颖] 参考图上传换ID完成，成功${fileIds.length}/${referenceImages.length}张` +
          (uploadFailedCount > 0 ? `，失败${uploadFailedCount}张` : ''),
        );
      } else {
        this.logger.warn(
          `[图片生成-智颖] 全部${referenceImages.length}张参考图上传失败，将以纯文生图方式提交`,
        );
      }
    }

    const idempotencyKey = `img-${randomBytes(12).toString('hex')}`;
    const headers = {
      ...baseHeaders,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    };

    this.logger.log(
      `[图片生成-智颖] 提交请求: url=${genUrl} model=${model} aspect_ratio=${aspectRatio} refImages=${referenceImages.length}`,
    );

    const submitResponse = await firstValueFrom(
      this.httpService.post<Record<string, unknown>>(genUrl, body, {
        headers,
        timeout: 30000,
      }),
    );

    const submitData = submitResponse.data;
    const taskId = typeof submitData.id === 'string' ? submitData.id : '';
    if (!taskId) {
      throw new BadRequestException(
        `智颖图片生成提交失败，无任务ID: ${JSON.stringify(submitData).slice(0, 200)}`,
      );
    }

    this.logger.log(`[图片生成-智颖] 任务已提交: ${taskId}，开始轮询`);

    const resultUrl = await this.pollZhiyingImageResult(config, base, taskId, headers, model);

    return { imageUrl: resultUrl };
  }

  private async pollZhiyingImageResult(
    config: typeof import('@server/database/schema').apiConfigs.$inferSelect,
    base: string,
    taskId: string,
    headers: Record<string, string>,
    model: string,
  ): Promise<string> {
    const endpoint = config.imageEndpoint || '/generations';
    const baseEndpoint = endpoint.replace(/\/(generations|tasks)\/?$/, '');
    const pollUrl = `${base}${baseEndpoint || ''}/generations/${taskId}`;
    const maxWaitMs = this.getImageTimeout(model);
    const intervalMs = 3000;
    const startTime = Date.now();

    while (Date.now() - startTime < maxWaitMs) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));

      const resp = await firstValueFrom(
        this.httpService.get<Record<string, unknown>>(pollUrl, {
          headers,
          timeout: 15000,
        }),
      );
      const data = resp.data;
      const status = typeof data.status === 'string' ? data.status : '';

      if (status === 'succeeded' || status === 'completed') {
        const urlFields = ['result_url', 'image_url', 'url', 'output_url'];
        for (const field of urlFields) {
          const val = data[field];
          if (typeof val === 'string' && val.startsWith('http')) {
            this.logger.log(`[图片生成-智颖] 任务成功: ${taskId}，耗时 ${Date.now() - startTime}ms`);
            return val;
          }
        }
        const outputs = data.outputs;
        if (Array.isArray(outputs) && outputs.length > 0) {
          const first = outputs[0] as Record<string, unknown>;
          for (const field of ['url', 'image_url', 'result_url']) {
            if (typeof first[field] === 'string' && (first[field] as string).startsWith('http')) {
              return first[field] as string;
            }
          }
        }
        throw new BadRequestException(
          `智颖图片生成成功但无法提取结果URL: ${JSON.stringify(data).slice(0, 200)}`,
        );
      }

      if (status === 'failed') {
        const errMsg = typeof data.error === 'string'
          ? data.error
          : (data.error && typeof data.error === 'object' && 'message' in data.error
            ? String((data.error as Record<string, unknown>).message)
            : '生成失败');
        throw new BadRequestException(`智颖图片生成失败: ${errMsg}`);
      }

      if (status === 'canceled') {
        throw new BadRequestException('智颖图片生成任务已取消');
      }
    }

    throw new BadRequestException(`智颖图片生成超时（${Math.round(maxWaitMs / 1000)}秒）`);
  }

  // ====== 灵境图片生成（原生API，异步轮询） ======

  private async callLjvideoImageGeneration(
    config: typeof import('@server/database/schema').apiConfigs.$inferSelect,
    model: string,
    prompt: string,
    aspectRatio: string,
    referenceImages: string[],
    baseHeaders: Record<string, string>,
  ): Promise<{ imageUrl: string; usage?: unknown }> {
    const base = config.baseUrl.replace(/\/$/, '');
    const genUrl = `${base}${config.imageEndpoint || '/images/generations'}`;

    const idempotencyKey = `lj-img-${randomBytes(12).toString('hex')}`;

    const headers = {
      ...baseHeaders,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    };

    const body: Record<string, unknown> = {
      model,
      prompt,
      aspect_ratio: aspectRatio,
    };

    const publicRefImages = referenceImages.filter(
      (u: string) => u.startsWith('http://') || u.startsWith('https://'),
    );

    if (publicRefImages.length > 0) {
      body.media = publicRefImages.map((url: string) => ({
        role: 'reference_image',
        type: 'image',
        url,
      }));
      this.logger.log(
        `[图片生成-灵境] 携带${publicRefImages.length}张参考图提交`,
      );
    } else if (referenceImages.length > 0) {
      this.logger.warn(
        `[图片生成-灵境] ${referenceImages.length}张参考图非公网URL（base64/内部路径），灵境不支持，已跳过`,
      );
    }

    this.logger.log(
      `[图片生成-灵境] 提交请求: url=${genUrl} model=${model} aspect_ratio=${aspectRatio}`,
    );

    const submitWithBody = async (reqBody: Record<string, unknown>): Promise<string> => {
      const submitResponse = await firstValueFrom(
        this.httpService.post<Record<string, unknown>>(genUrl, reqBody, {
          headers,
          timeout: 30000,
        }),
      );

      const submitResp = submitResponse.data;
      if (submitResp.code !== 200 && submitResp.code !== 0) {
        const msg = typeof submitResp.message === 'string' ? submitResp.message : '请求失败';
        throw new BadRequestException(`灵境图片生成提交失败: ${msg}`);
      }

      const data = submitResp.data as Record<string, unknown> | undefined;
      const runId = typeof data?.id === 'string' ? data.id : '';
      if (!runId) {
        throw new BadRequestException(
          `灵境图片生成提交失败，无任务ID: ${JSON.stringify(submitResp).slice(0, 200)}`,
        );
      }

      this.logger.log(`[图片生成-灵境] 任务已提交: ${runId}，开始轮询`);
      return this.pollLjvideoImageResult(base, runId, headers, model);
    };

    try {
      const resultUrl = await submitWithBody(body);
      return { imageUrl: resultUrl };
    } catch (err) {
      if (publicRefImages.length > 0) {
        const errMsg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `[图片生成-灵境] 带参考图生成失败（${errMsg}），降级为纯文生图重试`,
        );
        const fallbackBody = { ...body };
        delete fallbackBody.media;
        const resultUrl = await submitWithBody(fallbackBody);
        return { imageUrl: resultUrl };
      }
      throw err;
    }
  }

  private async pollLjvideoImageResult(
    base: string,
    runId: string,
    headers: Record<string, string>,
    model: string,
  ): Promise<string> {
    const pollUrl = `${base}/runs/${runId}`;
    const maxWaitMs = this.getImageTimeout(model);
    const intervalMs = 5000;
    const startTime = Date.now();

    while (Date.now() - startTime < maxWaitMs) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));

      const resp = await firstValueFrom(
        this.httpService.get<Record<string, unknown>>(pollUrl, {
          headers,
          timeout: 15000,
        }),
      );
      const respData = resp.data;
      const data = (respData.data ?? respData) as Record<string, unknown>;
      const status = typeof data.status === 'string' ? data.status : '';

      if (status === 'SUCCESS' || status === 'succeeded' || status === 'completed') {
        const url = this.extractLjvideoOutputUrl(data);
        if (url) {
          this.logger.log(`[图片生成-灵境] 任务成功: ${runId}，耗时 ${Date.now() - startTime}ms`);
          return url;
        }
        throw new BadRequestException(
          `灵境图片生成成功但无法提取结果URL: ${JSON.stringify(data).slice(0, 200)}`,
        );
      }

      if (status === 'FAILED' || status === 'failed' || status === 'FAILURE') {
        const errMsg = typeof data.error === 'string'
          ? data.error
          : (data.error_message as string | undefined) || '生成失败';
        throw new BadRequestException(`灵境图片生成失败: ${errMsg}`);
      }

      if (status === 'CANCELED' || status === 'canceled') {
        throw new BadRequestException('灵境图片生成任务已取消');
      }
    }

    throw new BadRequestException(`灵境图片生成超时（${Math.round(maxWaitMs / 1000)}秒）`);
  }

  private extractLjvideoOutputUrl(data: Record<string, unknown>): string | null {
    const outputs = data.outputs;
    if (typeof outputs === 'object' && outputs !== null) {
      const outObj = outputs as Record<string, unknown>;
      const images = outObj.images;
      if (Array.isArray(images) && images.length > 0) {
        for (const item of images as Record<string, unknown>[]) {
          for (const field of ['url', 'image_url', 'result_url', 'file_url']) {
            if (typeof item[field] === 'string' && (item[field] as string).startsWith('http')) {
              return item[field] as string;
            }
          }
        }
      }
      for (const field of ['url', 'image_url', 'result_url']) {
        const val = outObj[field];
        if (typeof val === 'string' && val.startsWith('http')) return val;
      }
    }
    if (Array.isArray(outputs) && outputs.length > 0) {
      for (const item of outputs as Record<string, unknown>[]) {
        for (const field of ['url', 'image_url', 'result_url', 'file_url']) {
          if (typeof item[field] === 'string' && (item[field] as string).startsWith('http')) {
            return item[field] as string;
          }
        }
      }
    }
    for (const field of ['result_url', 'image_url', 'url']) {
      if (typeof data[field] === 'string' && (data[field] as string).startsWith('http')) {
        return data[field] as string;
      }
    }
    return null;
  }

  private async uploadZhiyingImage(
    src: string,
    config: typeof import('@server/database/schema').apiConfigs.$inferSelect,
    baseHeaders: Record<string, string>,
  ): Promise<string | null> {
    if (src.startsWith('file_')) return src;

    const maxBytes = ZHIYING_IMAGE_MAX_BYTES;
    let tmpPath: string | null = null;
    try {
      if (src.startsWith('data:')) {
        tmpPath = await this.saveBase64ToTmp(src);
      } else if (src.startsWith('http://') || src.startsWith('https://')) {
        tmpPath = await this.downloadImageToTmp(src, maxBytes);
      } else if (
        (src.startsWith('/spark/') || src.startsWith('/app/')) &&
        src.includes('storage/object/')
      ) {
        const internalUrl = `http://localhost:${process.env.SERVER_PORT || '3000'}${src}`;
        tmpPath = await this.downloadImageToTmp(internalUrl, maxBytes);
      } else {
        this.logger.warn(`[图片生成-智颖] 跳过无法识别的参考图格式: ${src.slice(0, 80)}`);
        return null;
      }
      if (!tmpPath) return null;

      const base = config.baseUrl.replace(/\/$/, '');
      const uploadUrl = `${base}/files`;
      const form = new FormData();
      const buf = readFileSync(tmpPath);
      const blob = new Blob([buf]);
      form.append('file', blob, 'image.png');

      const response = await firstValueFrom(
        this.httpService.post<Record<string, unknown>>(uploadUrl, form, {
          headers: baseHeaders,
          timeout: 120000,
          maxBodyLength: Infinity,
          maxContentLength: Infinity,
        }),
      );

      const data = response.data;
      let fileId = '';
      if (typeof data.id === 'string') {
        fileId = data.id;
      } else if (data.data && typeof data.data === 'object' && !Array.isArray(data.data)) {
        const inner = data.data as Record<string, unknown>;
        if (typeof inner.id === 'string') fileId = inner.id;
        else if (typeof inner.file_id === 'string') fileId = inner.file_id;
      } else if (typeof data.file_id === 'string') {
        fileId = data.file_id;
      }

      if (!fileId || !fileId.startsWith('file_')) {
        throw new Error(`上传响应未返回有效file_ ID`);
      }
      this.logger.log(`[图片生成-智颖] 参考图上传成功: fileId=${fileId}`);
      return fileId;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`[图片生成-智颖] 参考图上传失败已跳过: ${errMsg}`);
      return null;
    } finally {
      if (tmpPath) {
        unlink(tmpPath).catch(() => {});
      }
    }
  }

  private async saveBase64ToTmp(dataUrl: string): Promise<string | null> {
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return null;
    try {
      const buffer = Buffer.from(match[2], 'base64');
      const ext = this.mimeToExt(match[1]);
      const filename = `zhiying-img-${randomBytes(8).toString('hex')}.${ext}`;
      const filePath = join(tmpdir(), filename);
      await writeFile(filePath, buffer);
      return filePath;
    } catch {
      return null;
    }
  }

  private mimeToExt(mime: string): string {
    switch (mime.toLowerCase()) {
      case 'image/png': return 'png';
      case 'image/jpeg': return 'jpg';
      case 'image/webp': return 'webp';
      case 'image/gif': return 'gif';
      default: return 'png';
    }
  }

  private async downloadImageToTmp(url: string, maxBytes: number): Promise<string | null> {
    const filename = `zhiying-img-${randomBytes(8).toString('hex')}.bin`;
    const filePath = join(tmpdir(), filename);
    try {
      const response = await firstValueFrom(
        this.httpService.get<IncomingMessage>(url, {
          responseType: 'stream',
          timeout: 60000,
          maxRedirects: 5,
          validateStatus: (status: number) => status >= 200 && status < 300,
        }),
      );
      const stream = response.data;
      const cl = response.headers['content-length'];
      if (cl) {
        const len = Number(cl);
        if (!Number.isNaN(len) && len > maxBytes) return null;
      }
      await new Promise<void>((resolve, reject) => {
        let total = 0;
        const writer = createWriteStream(filePath);
        stream.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total > maxBytes) {
            writer.destroy();
            reject(new Error('图片超限'));
          }
        });
        stream.on('error', (e: Error) => { writer.destroy(); reject(e); });
        stream.pipe(writer);
        writer.on('finish', () => resolve());
        writer.on('error', (e: Error) => reject(e));
      });
      return filePath;
    } catch {
      unlink(filePath).catch(() => {});
      return null;
    }
  }

  private isShapewearProduct(prompt: string): boolean {
    const lower = prompt.toLowerCase();
    const keywords = [
      'shapewear',
      '塑身',
      '内衣',
      'underwear',
      'bodysuit',
      'corset',
    ];
    return keywords.some((kw: string) => lower.includes(kw.toLowerCase()));
  }
}
