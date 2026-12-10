import { BadRequestException, Logger } from '@nestjs/common';
import type { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { randomUUID } from 'crypto';
import type {
  VideoGenParams,
  VideoProviderAdapter,
  VideoProviderConfig,
  VideoStatusResult,
  VideoSubmitResult,
} from './video-provider-adapter';

/**
 * 灵境视频 服务商适配器
 *
 * 特征：platform 包含 ljvideo / 灵境，或 baseUrl 包含 ljvideo
 * - 响应格式：{ code, message, data }，code=0/200 成功
 * - 模型名：使用目录返回的 model code（model- 前缀 + 数字 ID）；若传入纯数字 ID 会自动补前缀兼容
 * - 状态路径：/runs/{taskId}
 * - 结果 URL：data.outputs.asset.url
 * - 参考图：通用入口（/videos/generations 等 OpenAPI 风格）用 reference_images 字段（URL 数组）；平台接口（/contents/generations/tasks）用 content[] 组装 first_frame + reference_image
 * - 参考视频：平台接口通过 content[] role=reference_video 支持；通用入口用 reference_videos（URL 数组）
 */
export class LJVideoProviderAdapter implements VideoProviderAdapter {
  matches(config: { platform: string; baseUrl: string }): boolean {
    const platformLower = config.platform.toLowerCase();
    const baseUrlLower = config.baseUrl.toLowerCase();
    return (
      platformLower.includes('ljvideo') ||
      platformLower.includes('灵境') ||
      baseUrlLower.includes('ljvideo')
    );
  }

  getReceiptProviderKey(): string {
    return 'lingjing';
  }

  async submitVideo(
    params: VideoGenParams,
    config: VideoProviderConfig,
    httpService: HttpService,
    logger: Logger,
  ): Promise<VideoSubmitResult> {
    const url = this.buildUrl(config.baseUrl, config.videoEndpoint || '/generations');
    const headers = this.buildHeaders(config);

    const normalizedModel = this.normalizeModelCode(params.model);
    const variant = this.inferVariant(params.resolution);

    const body: Record<string, unknown> = {
      model: normalizedModel,
      prompt: params.prompt,
      duration: params.duration ?? 30,
      variant,
      aspect_ratio: params.aspectRatio ?? '9:16',
    };

    const videoEndpoint = config.videoEndpoint || '/generations';
    const endpointLower = videoEndpoint.toLowerCase();
    const isPlatformEndpoint = endpointLower.includes('/contents/generations/tasks');

    if (params.referenceImages && params.referenceImages.length > 0) {
      if (isPlatformEndpoint) {
        const contents: Array<Record<string, unknown>> = [
          { type: 'text', text: params.prompt },
        ];
        params.referenceImages.forEach((imgUrl: string, idx: number) => {
          const role = idx === 0 ? 'first_frame' : 'reference_image';
          contents.push({
            type: 'image_url',
            role,
            image_url: { url: imgUrl },
          });
        });
        body.content = contents;
        delete body.prompt;
        logger.log(
          `[视频生成-灵境] 平台接口透传${params.referenceImages.length}张参考图（content[]，first_frame+reference_image）`,
        );
      } else {
        body.reference_images = params.referenceImages;
        logger.log(
          `[视频生成-灵境] 通用入口透传${params.referenceImages.length}张参考图（reference_images 字段）`,
        );
      }
    } else if (isPlatformEndpoint) {
      body.content = [{ type: 'text', text: params.prompt }];
      delete body.prompt;
    }

    if (params.referenceVideos && params.referenceVideos.length > 0) {
      if (isPlatformEndpoint) {
        const contents = (body.content as Array<Record<string, unknown>>) || [];
        params.referenceVideos.forEach((vidUrl: string) => {
          contents.push({
            type: 'video_url',
            role: 'reference_video',
            video_url: { url: vidUrl },
          });
        });
        body.content = contents;
        logger.log(
          `[视频生成-灵境] 平台接口透传${params.referenceVideos.length}个参考视频（content[] reference_video）`,
        );
      } else {
        body.reference_videos = params.referenceVideos;
        logger.log(
          `[视频生成-灵境] 通用入口透传${params.referenceVideos.length}个参考视频（reference_videos 字段）`,
        );
      }
    }

    logger.log(
      `[视频生成-灵境] 提交请求: url=${url} model=${normalizedModel} duration=${body.duration} refImages=${params.referenceImages?.length ?? 0} refVideos=${params.referenceVideos?.length ?? 0} endpoint=${isPlatformEndpoint ? 'platform' : 'generic'}`,
    );

    const response = await this.submitVideoWithFallback(
      url,
      body,
      headers,
      httpService,
      logger,
      isPlatformEndpoint,
    );

    const data = response.data;

    const inner = data.data as Record<string, unknown> | null;
    if (!inner || typeof inner !== 'object') {
      throw new BadRequestException('视频生成响应格式不匹配，data 为空');
    }

    const taskId = typeof inner.id === 'string' ? inner.id
      : typeof inner.task_id === 'string' ? inner.task_id : '';
    const status = typeof inner.status === 'string' ? inner.status : 'processing';

    if (!taskId) {
      logger.warn(
        `灵境视频响应无任务ID: ${JSON.stringify(data).slice(0, 200)}`,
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
    // 灵境状态路径为 /runs/{taskId}
    const url = this.buildUrl(config.baseUrl, `/runs/${taskId}`);
    const headers = this.buildHeaders(config);

    const response = await firstValueFrom(
      httpService.get<Record<string, unknown>>(url, { headers, timeout: 30000 }),
    );

    const data = response.data;

    // 灵境业务码校验
    if (typeof data.code !== 'undefined') {
      const respCode = Number(data.code);
      if (respCode !== 0 && respCode !== 200) {
        const msg = typeof data.message === 'string' ? data.message : '灵境视频API返回错误';
        throw new BadRequestException(msg);
      }
    }

    // 内层 data 对象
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

    // 灵境视频：从 data.outputs.asset.url 提取结果 URL
    let resultUrl: string | undefined;
    const outputs = target.outputs;
    if (outputs && typeof outputs === 'object' && !Array.isArray(outputs)) {
      const asset = (outputs as Record<string, unknown>).asset;
      if (asset && typeof asset === 'object' && !Array.isArray(asset)) {
        const assetUrl = (asset as Record<string, unknown>).url;
        if (typeof assetUrl === 'string' && assetUrl.startsWith('http')) {
          resultUrl = assetUrl;
        }
      }
    }

    // 通用字段兜底
    if (!resultUrl) {
      const urlFields = ['result_url', 'video_url', 'url', 'videoUrl', 'resultUrl'];
      for (const field of urlFields) {
        const val = target[field];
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
      // 灵境视频：data.error 可能是字符串或对象
      if (!errorMessage && target.error) {
        if (typeof target.error === 'string') {
          errorMessage = target.error;
        } else if (typeof target.error === 'object') {
          const errObj = target.error as Record<string, unknown>;
          if (typeof errObj.message === 'string') {
            errorMessage = errObj.message;
          }
        }
      }
      if (!errorMessage && typeof data.error === 'object') {
        const errObj = data.error as Record<string, unknown>;
        if (typeof errObj.message === 'string') {
          errorMessage = errObj.message;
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
        return false;
      }
      return false;
    }
  }

  extractCost(data: Record<string, unknown>): number | string | null {
    // 先在 data 内层（灵境格式是 { code, data: {...} }）
    const inner = data.data && typeof data.data === 'object' && !Array.isArray(data.data)
      ? (data.data as Record<string, unknown>)
      : null;

    const searchTargets: Record<string, unknown>[] = [];
    if (inner) searchTargets.push(inner);
    searchTargets.push(data);

    const creditFields = [
      'actualCredits', 'actual_credits',
      'credits', 'credit',
      'costCredits', 'cost_credits',
      'consumedCredits', 'consumed_credits',
      'points', 'cost_points',
    ];

    for (const target of searchTargets) {
      // 直接字段
      for (const field of creditFields) {
        if (target[field] !== undefined && target[field] !== null && String(target[field]).length > 0) {
          return target[field] as number | string;
        }
      }
      // assistantMessage.credits
      const assistantMsg = target.assistantMessage;
      if (assistantMsg && typeof assistantMsg === 'object' && !Array.isArray(assistantMsg)) {
        const msg = assistantMsg as Record<string, unknown>;
        for (const field of ['credits', 'actualCredits', 'cost']) {
          if (msg[field] !== undefined && msg[field] !== null && String(msg[field]).length > 0) {
            return msg[field] as number | string;
          }
        }
      }
      // outputs 中查找
      const outputs = target.outputs;
      if (outputs && typeof outputs === 'object' && !Array.isArray(outputs)) {
        const out = outputs as Record<string, unknown>;
        for (const field of creditFields) {
          if (out[field] !== undefined && out[field] !== null && String(out[field]).length > 0) {
            return out[field] as number | string;
          }
        }
      }
    }
    return null;
  }

  // ====== 私有工具方法 ======

  private isUnsupportedParamError(msg: string): boolean {
    return (
      msg.includes('不支持的请求参数') ||
      msg.includes('unsupported parameter') ||
      msg.includes('unknown parameter') ||
      msg.includes('unexpected field') ||
      msg.includes('invalid parameter')
    );
  }

  private isBusinessError(data: Record<string, unknown>): {
    isError: boolean;
    message: string;
  } {
    if (typeof data.code === 'number' || typeof data.code === 'string') {
      const code = Number(data.code);
      if (code !== 0 && code !== 200) {
        const msg = typeof data.message === 'string' ? data.message : '灵境视频API返回错误';
        return { isError: true, message: msg };
      }
    }
    if (typeof data.error === 'object' && data.error !== null) {
      const err = data.error as Record<string, unknown>;
      const msg = typeof err.message === 'string' ? err.message : String(err);
      return { isError: true, message: msg };
    }
    if (typeof data.error === 'string' && data.error.length > 0) {
      return { isError: true, message: data.error };
    }
    return { isError: false, message: '' };
  }

  private stripRefFields(body: Record<string, unknown>): Record<string, unknown> {
    const stripped = { ...body };
    const refKeys = [
      'reference_images', 'reference_videos',
      'referenceImages', 'referenceVideos',
      'image', 'images',
      'first_frame_image', 'first_frame_images',
      'ref_image', 'ref_images',
      'image_url', 'image_urls',
      'input_image', 'input_images',
    ];
    for (const key of refKeys) {
      delete stripped[key];
    }
    return stripped;
  }

  private hasAnyRefField(body: Record<string, unknown>): boolean {
    const refKeys = [
      'reference_images', 'reference_videos',
      'referenceImages', 'referenceVideos',
      'image', 'images',
      'first_frame_image', 'first_frame_images',
      'ref_image', 'ref_images',
      'image_url', 'image_urls',
      'input_image', 'input_images',
    ];
    return refKeys.some((key: string) => key in body);
  }

  private async submitVideoWithFallback(
    url: string,
    body: Record<string, unknown>,
    headers: Record<string, string>,
    httpService: HttpService,
    logger: Logger,
    isPlatformEndpoint: boolean,
  ): Promise<{ data: Record<string, unknown> }> {
    const firstResponse = await firstValueFrom(
      httpService.post<Record<string, unknown>>(url, body, {
        headers,
        timeout: 180000,
      }),
    );
    const firstData = firstResponse.data;
    const bizErr = this.isBusinessError(firstData);

    if (!bizErr.isError) {
      return { data: firstData };
    }

    const unsupported = this.isUnsupportedParamError(bizErr.message);
    const hasRef = this.hasAnyRefField(body);

    if (unsupported && hasRef && !isPlatformEndpoint) {
      logger.warn(
        `[视频生成-灵境] 通用入口因不支持的参数降级：移除全部参考素材字段后重试。原始错误: ${bizErr.message}`,
      );
      const fallbackBody = this.stripRefFields(body);
      const retryResponse = await firstValueFrom(
        httpService.post<Record<string, unknown>>(url, fallbackBody, {
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          timeout: 180000,
        }),
      );
      const retryData = retryResponse.data;
      const retryBizErr = this.isBusinessError(retryData);
      if (!retryBizErr.isError) {
        return { data: retryData };
      }
      throw new BadRequestException(retryBizErr.message);
    }

    throw new BadRequestException(bizErr.message);
  }

  private extractErrorMessage(error: unknown): string | undefined {
    const axiosErr = error as { response?: { data?: unknown; status?: number }; message?: string };
    const respData = axiosErr.response?.data;
    if (respData && typeof respData === 'object' && !Array.isArray(respData)) {
      const msg = (respData as Record<string, unknown>).message;
      if (typeof msg === 'string') return msg;
      const err = (respData as Record<string, unknown>).error;
      if (typeof err === 'string') return err;
      if (err && typeof err === 'object' && !Array.isArray(err)) {
        const innerMsg = (err as Record<string, unknown>).message;
        if (typeof innerMsg === 'string') return innerMsg;
      }
    }
    if (axiosErr.message) return axiosErr.message;
    return undefined;
  }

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

  private normalizeModelCode(model: string): string {
    if (!model) return model;
    if (/^\d+$/.test(model)) {
      return `model-${model}`;
    }
    return model;
  }

  private inferVariant(resolution?: string): string {
    if (!resolution) return '480P';
    const lower = resolution.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (lower === '480p') return '480P';
    if (lower === '720p') return '720P';
    if (lower === '1080p') return '1080P';
    return resolution.toUpperCase();
  }
}
