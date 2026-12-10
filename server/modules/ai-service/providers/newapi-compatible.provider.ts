import { BadRequestException, Logger } from '@nestjs/common';
import type { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { randomUUID } from 'crypto';
import { NEWAPI_VIDEO_DURATIONS } from '../ai-common.types';
import type {
  VideoGenParams,
  VideoProviderAdapter,
  VideoProviderConfig,
  VideoStatusResult,
  VideoSubmitResult,
} from './video-provider-adapter';

/**
 * NewAPI / OneAPI 兼容平台适配器（含 WuyeAI 等）
 *
 * 特征：platform 包含 wuye / wuyeai，或 baseUrl 包含 wuyeai
 * - 使用 ratio 而非 aspect_ratio
 * - 视频端点固定为 /videos（不使用配置中的 videoEndpoint）
 * - 只支持离散时长值，向上取整到最近合法值
 * - 参考图/参考视频字段名用驼峰式 referenceImages / referenceVideos
 * - 取消端点可能不支持，额外尝试 /stop 端点
 * - 响应格式：通用 OpenAI 风格，可能被 data / output 包装
 */
export class NewAPICompatibleProviderAdapter implements VideoProviderAdapter {
  matches(config: { platform: string; baseUrl: string }): boolean {
    const platformLower = config.platform.toLowerCase();
    const baseUrlLower = config.baseUrl.toLowerCase();
    return (
      platformLower.includes('wuye') ||
      platformLower.includes('wuyeai') ||
      baseUrlLower.includes('wuyeai')
    );
  }

  getReceiptProviderKey(): string {
    return 'generic';
  }

  async submitVideo(
    params: VideoGenParams,
    config: VideoProviderConfig,
    httpService: HttpService,
    logger: Logger,
  ): Promise<VideoSubmitResult> {
    const videoEndpoint = this.getVideoEndpoint();
    const url = this.buildUrl(config.baseUrl, videoEndpoint);
    const headers = this.buildHeaders(config);

    // 只支持离散时长值，向上取整到最近合法值（指定 provider 时跳过）
    let finalDuration: number = params.duration ?? 30;
    if (!params.skipDurationRounding) {
      finalDuration = this.roundDuration(finalDuration);
    }

    const detectedResolution = params.resolution || this.detectResolution(params.model);

    const body: Record<string, unknown> = {
      model: params.model,
      prompt: params.prompt,
      duration: finalDuration,
      ratio: params.aspectRatio ?? '9:16',
    };

    if (detectedResolution) {
      body.resolution = detectedResolution;
    }

    if (params.referenceImages && params.referenceImages.length > 0) {
      body.referenceImages = params.referenceImages;
    }
    if (params.referenceVideos && params.referenceVideos.length > 0) {
      body.referenceVideos = params.referenceVideos;
    }

    logger.log(
      `[视频生成-NewAPI兼容] 提交请求: url=${url} model=${params.model} duration=${finalDuration} refImages=${params.referenceImages?.length ?? 0} refVideos=${params.referenceVideos?.length ?? 0}`,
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
        `NewAPI兼容平台视频生成响应格式不匹配: ${JSON.stringify(data).slice(0, 200)}`,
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
    const videoEndpoint = this.getVideoEndpoint();
    const url = this.buildUrl(config.baseUrl, `${videoEndpoint}/${taskId}`);
    const headers = this.buildHeaders(config);

    const response = await firstValueFrom(
      httpService.get<Record<string, unknown>>(url, { headers, timeout: 30000 }),
    );

    const data = response.data;

    // 优先尝试内层 data 对象（OneAPI/NewAPI 常见包装）
    let target: Record<string, unknown> = data;
    if (data.data && typeof data.data === 'object' && !Array.isArray(data.data)) {
      target = data.data as Record<string, unknown>;
    }
    // 也可能是 output 包装
    if (Object.keys(target).length === 0 && data.output && typeof data.output === 'object') {
      target = data.output as Record<string, unknown>;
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
    const videoEndpoint = this.getVideoEndpoint();
    const cancelEndpoints = [
      `${videoEndpoint}/${taskId}/cancel`,
      `${videoEndpoint}/${taskId}/stop`,
    ];

    const headers = this.buildHeaders(config);
    const tried = new Set<string>();

    for (const endpointPath of cancelEndpoints) {
      if (tried.has(endpointPath)) continue;
      tried.add(endpointPath);

      const url = this.buildUrl(config.baseUrl, endpointPath);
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
          logger.log(
            `取消端点不支持 (${endpointPath}), NewAPI 中转平台常见, 跳过`,
          );
        } else {
          const errMsg = (error as { message?: string }).message ?? String(error);
          logger.warn(
            `取消生成失败 (${endpointPath}): status=${errStatus} msg=${errMsg}`,
          );
          return false;
        }
      }
    }

    logger.log(
      `NewAPI/OneAPI 兼容平台不支持取消端点, 任务将继续至完成或超时, 不影响主流程`,
    );
    return false;
  }

  extractCost(data: Record<string, unknown>): number | string | null {
    const fields = [
      'cost_points', 'costPoints',
      'credits', 'actual_credits', 'actualCredits',
      'points', 'consumed_points',
      'usage_quota', 'quota_used',
    ];
    const targets: Record<string, unknown>[] = [data];
    if (data.data && typeof data.data === 'object' && !Array.isArray(data.data)) {
      targets.push(data.data as Record<string, unknown>);
    }
    for (const target of targets) {
      for (const field of fields) {
        const val = target[field];
        if (val !== undefined && val !== null && String(val).length > 0) {
          return val as number | string;
        }
      }
    }
    return null;
  }

  // ====== 私有工具方法 ======

  private getVideoEndpoint(): string {
    return '/videos';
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

  private roundDuration(duration: number): number {
    const sorted = [...NEWAPI_VIDEO_DURATIONS].sort((a: number, b: number) => a - b);
    for (const d of sorted) {
      if (duration <= d) {
        return d;
      }
    }
    return sorted[sorted.length - 1];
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
