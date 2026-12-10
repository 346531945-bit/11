import { BadRequestException, Logger } from '@nestjs/common';
import type { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { randomBytes, randomUUID } from 'crypto';
import { createWriteStream, readFileSync, writeFileSync } from 'fs';
import { unlink } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import type { IncomingMessage } from 'http';
import type {
  VideoGenParams,
  VideoProviderAdapter,
  VideoProviderConfig,
  VideoStatusResult,
  VideoSubmitResult,
} from './video-provider-adapter';

const ZHIYING_IMAGE_MAX_BYTES = 16 * 1024 * 1024;
const ZHIYING_VIDEO_MAX_BYTES = 64 * 1024 * 1024;

/**
 * 智颖AI 视频服务商适配器
 *
 * 特征：baseUrl 包含 zhiyingai，或 platform 包含「智颖」
 * - 生成端点：POST /v1/generations，请求头 Idempotency-Key + Bearer
 * - 参考素材仅支持 file_ 开头的文件 ID；URL 形式的参考图/视频自动下载后通过
 *   POST /v1/files (multipart/form-data, 字段名 file) 上传换取 fileId，再填入
 *   reference_images / reference_videos 数组
 * - 上传失败或大小超限的素材单独跳过并记 warn，不阻塞整任务
 * - 临时文件用完即清，不落盘留存
 * - 费用字段：cost_points（可能在顶层、data、task 等不同位置）
 */
export class ZhiyingProviderAdapter implements VideoProviderAdapter {
  matches(config: { platform: string; baseUrl: string }): boolean {
    return (
      config.platform.includes('智颖') ||
      config.baseUrl.includes('zhiyingai')
    );
  }

  getReceiptProviderKey(): string {
    return 'zhiying';
  }

  async submitVideo(
    params: VideoGenParams,
    config: VideoProviderConfig,
    httpService: HttpService,
    logger: Logger,
  ): Promise<VideoSubmitResult> {
    const url = this.buildUrl(config.baseUrl, config.videoEndpoint || '/generations');
    const headers = this.buildHeaders(config);

    const detectedResolution = params.resolution || this.detectResolution(params.model);

    const body: Record<string, unknown> = {
      model: params.model,
      prompt: params.prompt,
      duration: params.duration ?? 30,
      aspect_ratio: params.aspectRatio ?? '9:16',
    };

    if (detectedResolution) {
      body.resolution = detectedResolution;
    }

    if (params.referenceImages && params.referenceImages.length > 0) {
      const imageFileIds = await this.batchUploadToFileIds(
        params.referenceImages,
        'image',
        config,
        httpService,
        logger,
      );
      if (imageFileIds.length > 0) {
        body.reference_images = imageFileIds;
      }
    }

    if (params.referenceVideos && params.referenceVideos.length > 0) {
      const videoFileIds = await this.batchUploadToFileIds(
        params.referenceVideos,
        'video',
        config,
        httpService,
        logger,
      );
      if (videoFileIds.length > 0) {
        body.reference_videos = videoFileIds;
      }
    }

    logger.log(
      `[视频生成-智颖] 提交请求: url=${url} model=${params.model} duration=${body.duration} refImages=${params.referenceImages?.length ?? 0} refVideos=${params.referenceVideos?.length ?? 0}`,
    );

    const response = await firstValueFrom(
      httpService.post<Record<string, unknown>>(url, body, {
        headers,
        timeout: 180000,
      }),
    );

    const data = response.data;
    let taskId = '';
    let status = '';

    if (typeof data.id === 'string') {
      taskId = data.id;
      status = String(data.status ?? 'processing');
    } else if (typeof data.task_id === 'string') {
      taskId = data.task_id;
      status = String(data.status ?? 'processing');
    } else if (data.data && typeof data.data === 'object') {
      const inner = data.data as Record<string, unknown>;
      if (typeof inner.id === 'string') {
        taskId = inner.id;
        status = String(inner.status ?? 'processing');
      } else if (typeof inner.task_id === 'string') {
        taskId = inner.task_id;
        status = String(inner.status ?? 'processing');
      }
    }

    if (!taskId) {
      logger.warn(
        `智颖视频生成响应格式不匹配: ${JSON.stringify(data).slice(0, 200)}`,
      );
      throw new BadRequestException('视频生成响应格式不匹配，无法提取任务 ID');
    }

    logger.log(
      `视频生成任务已提交: provider=${config.platform} model=${params.model} taskId=${taskId} status=${status}`,
    );

    return { taskId, status };
  }

  async getStatus(
    taskId: string,
    config: VideoProviderConfig,
    httpService: HttpService,
    _logger: Logger,
  ): Promise<VideoStatusResult> {
    const endpoint = config.videoEndpoint || '/generations';
    const url = this.buildUrl(config.baseUrl, `${endpoint}/${taskId}`);
    const headers = this.buildHeaders(config);

    const response = await firstValueFrom(
      httpService.get<Record<string, unknown>>(url, { headers, timeout: 30000 }),
    );

    const data = response.data;

    // 优先尝试内层 data 对象
    let target: Record<string, unknown> = data;
    if (data.data && typeof data.data === 'object' && !Array.isArray(data.data)) {
      target = data.data as Record<string, unknown>;
    }

    // 提取状态
    let status = '';
    if (typeof target.status === 'string') {
      status = target.status;
    } else if (typeof data.status === 'string') {
      status = data.status;
    }

    // 提取进度
    let progress: number | undefined;
    if (typeof target.progress === 'number') {
      progress = target.progress;
    } else if (typeof data.progress === 'number') {
      progress = data.progress;
    }

    // 提取结果视频 URL
    let resultUrl: string | undefined;
    const urlFields = ['result_url', 'video_url', 'url', 'videoUrl', 'resultUrl'];
    for (const field of urlFields) {
      const val = target[field];
      if (typeof val === 'string' && val.startsWith('http')) {
        resultUrl = val;
        break;
      }
    }
    if (!resultUrl) {
      for (const field of urlFields) {
        const val = data[field];
        if (typeof val === 'string' && val.startsWith('http')) {
          resultUrl = val;
          break;
        }
      }
    }

    // 提取缩略图
    let thumbnailUrl: string | undefined;
    const thumbFields = ['thumbnail_url', 'cover_url', 'poster_url', 'thumbnail'];
    for (const field of thumbFields) {
      const val = target[field];
      if (typeof val === 'string' && val.startsWith('http')) {
        thumbnailUrl = val;
        break;
      }
    }

    // 提取错误信息
    let errorMessage: string | undefined;
    if (status === 'failed' || status === 'error' || status === 'FAILED') {
      const errorFields = ['error_message', 'error_msg', 'errMsg', 'message'];
      for (const field of errorFields) {
        const val = target[field];
        if (typeof val === 'string' && val.length > 0) {
          errorMessage = val;
          break;
        }
      }
    }

    return { status: status || 'processing', progress, resultUrl, thumbnailUrl, errorMessage, rawData: data };
  }

  async cancel(
    taskId: string,
    config: VideoProviderConfig,
    httpService: HttpService,
    logger: Logger,
  ): Promise<boolean> {
    const endpoint = config.videoEndpoint || '/generations';
    const url = this.buildUrl(config.baseUrl, `${endpoint}/${taskId}/cancel`);
    const headers = this.buildHeaders(config);

    try {
      await firstValueFrom(
        httpService.post(url, {}, { headers, timeout: 30000 }),
      );
      logger.log(
        `视频生成任务取消成功: provider=${config.platform} taskId=${taskId}`,
      );
      return true;
    } catch (error) {
      const errStatus = (error as { response?: { status?: number } }).response?.status;
      if (errStatus === 404 || errStatus === 405) {
        logger.warn(
          `取消生成失败 (${url}): status=${errStatus}, 端点不支持`,
        );
      } else {
        logger.warn(
          `取消生成失败 (${url}): status=${errStatus}`,
        );
      }
      return false;
    }
  }

  extractCost(data: Record<string, unknown>): number | string | null {
    // 直接在顶层查找
    if (data.cost_points !== undefined && data.cost_points !== null) {
      return data.cost_points as number | string;
    }
    // 在 data 内层查找
    if (data.data && typeof data.data === 'object' && !Array.isArray(data.data)) {
      const inner = data.data as Record<string, unknown>;
      if (inner.cost_points !== undefined && inner.cost_points !== null) {
        return inner.cost_points as number | string;
      }
      // task 子对象
      if (inner.task && typeof inner.task === 'object' && !Array.isArray(inner.task)) {
        const task = inner.task as Record<string, unknown>;
        if (task.cost_points !== undefined && task.cost_points !== null) {
          return task.cost_points as number | string;
        }
      }
    }
    // task 顶层
    if (data.task && typeof data.task === 'object' && !Array.isArray(data.task)) {
      const task = data.task as Record<string, unknown>;
      if (task.cost_points !== undefined && task.cost_points !== null) {
        return task.cost_points as number | string;
      }
    }
    // 备选字段名
    const altFields = ['costPoints', 'credits', 'points', 'consumed_points', 'used_points'];
    for (const field of altFields) {
      if (data[field] !== undefined && data[field] !== null && String(data[field]).length > 0) {
        return data[field] as number | string;
      }
      if (data.data && typeof data.data === 'object' && !Array.isArray(data.data)) {
        const inner = data.data as Record<string, unknown>;
        if (inner[field] !== undefined && inner[field] !== null && String(inner[field]).length > 0) {
          return inner[field] as number | string;
        }
      }
    }
    return null;
  }

  // ====== 素材上传：URL 转 fileId ======

  private async batchUploadToFileIds(
    sources: string[],
    kind: 'image' | 'video',
    config: VideoProviderConfig,
    httpService: HttpService,
    logger: Logger,
  ): Promise<string[]> {
    const result: string[] = [];
    for (const src of sources) {
      const fileId = await this.uploadUrlToFileId(src, kind, config, httpService, logger);
      if (fileId) {
        result.push(fileId);
      }
    }
    const skipped = sources.length - result.length;
    if (skipped > 0) {
      logger.warn(
        `[视频生成-智颖] ${kind === 'image' ? `${skipped}张参考图` : `${skipped}个参考视频`}上传失败或超限已跳过，成功${result.length}个`,
      );
    }
    return result;
  }

  private async uploadUrlToFileId(
    src: string,
    kind: 'image' | 'video',
    config: VideoProviderConfig,
    httpService: HttpService,
    logger: Logger,
  ): Promise<string | null> {
    if (src.startsWith('file_')) {
      return src;
    }

    const maxBytes = kind === 'image' ? ZHIYING_IMAGE_MAX_BYTES : ZHIYING_VIDEO_MAX_BYTES;
    const sizeLimitMB = Math.round(maxBytes / 1024 / 1024);
    let tmpPath: string | null = null;
    try {
      // base64 data URL：直接解码写入临时文件
      if (src.startsWith('data:')) {
        const match = src.match(/^data:([^;]+);base64,(.+)$/);
        if (!match) {
          logger.warn(`[素材上传-智颖] 无效的data URL格式: ${src.slice(0, 60)}`);
          return null;
        }
        const buffer = Buffer.from(match[2], 'base64');
        if (buffer.length > maxBytes) {
          logger.warn(
            `[素材上传-智颖] ${kind}超过${sizeLimitMB}MB上限 (${Math.round(buffer.length / 1024 / 1024)}MB)，已跳过`,
          );
          return null;
        }
        const ext = this.extFromMime(match[1]);
        tmpPath = join(tmpdir(), `zhiying-data-${randomBytes(8).toString('hex')}${ext}`);
        writeFileSync(tmpPath, buffer);
      } else if (src.startsWith('http://') || src.startsWith('https://')) {
        tmpPath = await this.downloadToTmp(src, maxBytes, httpService, logger);
      } else {
        logger.warn(`[素材上传-智颖] 跳过非URL/非fileId素材: ${src.slice(0, 80)}`);
        return null;
      }

      if (!tmpPath) {
        return null;
      }
      const fileId = await this.uploadFile(tmpPath, src, kind, config, httpService, logger);
      return fileId;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.warn(
        `[素材上传-智颖] ${kind}上传失败已跳过: ${errMsg} (src=${src.slice(0, 60)}...)`,
      );
      return null;
    } finally {
      if (tmpPath) {
        unlink(tmpPath).catch(() => {});
      }
    }
  }

  private async downloadToTmp(
    url: string,
    maxBytes: number,
    httpService: HttpService,
    logger: Logger,
  ): Promise<string | null> {
    const sizeLimitMB = Math.round(maxBytes / 1024 / 1024);
    const filename = `zhiying-dl-${randomBytes(8).toString('hex')}.bin`;
    const filePath = join(tmpdir(), filename);

    try {
      const response = await firstValueFrom(
        httpService.get<IncomingMessage>(url, {
          responseType: 'stream',
          timeout: 120000,
          maxRedirects: 5,
          validateStatus: (status: number) => status >= 200 && status < 300,
        }),
      );

      const stream = response.data;
      const contentLength = response.headers['content-length'];
      if (contentLength) {
        const len = Number(contentLength);
        if (!Number.isNaN(len) && len > maxBytes) {
          logger.warn(
            `[素材上传-智颖] URL文件${sizeLimitMB}MB超限 (${Math.round(len / 1024 / 1024)}MB)，跳过: ${url.slice(0, 80)}`,
          );
          return null;
        }
      }

      await new Promise<void>((resolve, reject) => {
        let totalBytes = 0;
        const writer = createWriteStream(filePath);
        stream.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > maxBytes) {
            writer.destroy();
            reject(new Error(`文件超过${sizeLimitMB}MB限制`));
          }
        });
        stream.on('error', (err: Error) => {
          writer.destroy();
          reject(err);
        });
        stream.pipe(writer);
        writer.on('finish', () => resolve());
        writer.on('error', (err: Error) => reject(err));
      });

      return filePath;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.warn(`[素材上传-智颖] 下载失败: ${errMsg} (url=${url.slice(0, 60)}...)`);
      unlink(filePath).catch(() => {});
      return null;
    }
  }

  private extFromMime(mime: string): string {
    const lower = mime.toLowerCase();
    if (lower.includes('png')) return '.png';
    if (lower.includes('jpeg') || lower.includes('jpg')) return '.jpg';
    if (lower.includes('gif')) return '.gif';
    if (lower.includes('webp')) return '.webp';
    if (lower.includes('mp4')) return '.mp4';
    if (lower.includes('webm')) return '.webm';
    if (lower.includes('mov')) return '.mov';
    if (lower.includes('mpeg') || lower.includes('mp3')) return '.mp3';
    if (lower.includes('wav')) return '.wav';
    return '.bin';
  }

  private async uploadFile(
    filePath: string,
    originalUrl: string,
    kind: 'image' | 'video',
    config: VideoProviderConfig,
    httpService: HttpService,
    logger: Logger,
  ): Promise<string> {
    const base = config.baseUrl.replace(/\/$/, '');
    const uploadUrl = `${base}/files`;
    const headers: Record<string, string> = {};
    if (config.authType === 'bearer') {
      headers['Authorization'] = `Bearer ${config.apiKey}`;
    } else if (config.authType === 'custom_header' && config.authHeaderName) {
      headers[config.authHeaderName] = config.apiKey;
    }

    const form = new FormData();
    const buf = readFileSync(filePath);
    const blob = new Blob([buf]);
    form.append('file', blob, 'file');

    const formHeaders: Record<string, string> = {};
    if (config.authType === 'bearer') {
      formHeaders['Authorization'] = `Bearer ${config.apiKey}`;
    } else if (config.authType === 'custom_header' && config.authHeaderName) {
      formHeaders[config.authHeaderName] = config.apiKey;
    }

    const response = await firstValueFrom(
      httpService.post<Record<string, unknown>>(uploadUrl, form, {
        headers: formHeaders,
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
      if (typeof inner.id === 'string') {
        fileId = inner.id;
      } else if (typeof inner.file_id === 'string') {
        fileId = inner.file_id;
      }
    } else if (typeof data.file_id === 'string') {
      fileId = data.file_id;
    }

    if (!fileId || !fileId.startsWith('file_')) {
      throw new Error(
        `上传响应未返回有效file_ ID: ${JSON.stringify(data).slice(0, 200)}`,
      );
    }

    logger.log(
      `[素材上传-智颖] ${kind}上传成功: fileId=${fileId}, 原始URL=${originalUrl.slice(0, 60)}...`,
    );
    return fileId;
  }

  // ====== 私有工具方法 ======

  private buildUrl(baseUrl: string, endpoint: string): string {
    const base = baseUrl.replace(/\/$/, '');
    const ep = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    return `${base}${ep}`;
  }

  private buildHeaders(config: VideoProviderConfig): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID(),
    };
    switch (config.authType) {
      case 'bearer':
        headers['Authorization'] = `Bearer ${config.apiKey}`;
        break;
      case 'custom_header':
        if (config.authHeaderName) {
          headers[config.authHeaderName] = config.apiKey;
        }
        break;
      default:
        break;
    }
    return headers;
  }

  private detectResolution(model: string): string | undefined {
    const lower = model.toLowerCase();
    if (lower.includes('1080p')) return '1080p';
    if (lower.includes('768p')) return '768p';
    if (lower.includes('720p')) return '720p';
    if (lower.includes('480p')) return '480p';
    return undefined;
  }
}
