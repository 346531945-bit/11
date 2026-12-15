import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { randomUUID } from 'crypto';
import { FileService } from '@server/selfhosted/platform.module';
import type { AiTaskType, AuthType } from '@shared/api.interface';
import { AiCacheService } from './ai-cache.service';
import { AiFallbackService } from './ai-fallback.service';
import { VideoEndpointMapService } from './video-endpoint-map.service';
import type { UnifiedAiResult, VideoEndpointProbeResult } from './ai-common.types';
import { NEWAPI_VIDEO_DURATIONS } from './ai-common.types';
import { ZhiyingProviderAdapter } from './providers/zhiying.provider';
import { LJVideoProviderAdapter } from './providers/ljvideo.provider';
import { NewAPICompatibleProviderAdapter } from './providers/newapi-compatible.provider';
import type { VideoProviderAdapter } from './providers/video-provider-adapter';

@Injectable()
export class AiVideoService {
  private readonly logger = new Logger(AiVideoService.name);

  /** 视频服务商适配器列表，按匹配优先级排列 */
  private readonly adapters: VideoProviderAdapter[];

  constructor(
    private readonly httpService: HttpService,
    private readonly fileService: FileService,
    private readonly aiCacheService: AiCacheService,
    private readonly aiFallbackService: AiFallbackService,
    private readonly videoEndpointMap: VideoEndpointMapService,
  ) {
    this.adapters = [
      new ZhiyingProviderAdapter(),
      new LJVideoProviderAdapter(),
      new NewAPICompatibleProviderAdapter(),
    ];
  }

  // ====== 适配器匹配 ======

  /**
   * 根据配置查找匹配的视频服务商适配器
   * 按 adapters 数组顺序匹配，第一个命中即返回
   */
  private findAdapter(config: { platform: string; baseUrl: string }): VideoProviderAdapter {
    const adapter = this.adapters.find((a: VideoProviderAdapter) => a.matches(config));
    if (!adapter) {
      // 未匹配到特定适配器时，默认使用 NewAPI 兼容适配器作为兜底（通用 OpenAI 风格）
      return this.adapters[this.adapters.length - 1];
    }
    return adapter;
  }

  // ====== 视频理解 ======

  async callVideoUnderstanding(
    taskType: AiTaskType,
    frameUrls: string[],
    prompt: string,
    prepareImageUrl: (url: string) => Promise<string>,
    options?: { model?: string; refType?: string; refId?: string },
  ): Promise<UnifiedAiResult<{ text: string }>> {
    // 预处理所有图片 URL，确保外部 AI 模型可访问
    const preparedUrls: string[] = await Promise.all(
      frameUrls.map((u: string) => prepareImageUrl(u)),
    );

    return this.aiFallbackService.callWithFallback(taskType, async (config, model) => {
      const endpoint = config.visionEndpoint || config.chatEndpoint;
      const url = this.aiCacheService.buildUrl(config.baseUrl, endpoint);
      const headers = {
        ...this.aiCacheService.buildAuthHeaders(
          config.authType as AuthType,
          config.apiKey,
          config.authHeaderName,
        ),
        'Content-Type': 'application/json',
      };

      const contentParts: Array<Record<string, unknown>> = [
        { type: 'text', text: prompt },
      ];
      preparedUrls.forEach((frameUrl: string) => {
        contentParts.push({
          type: 'image_url',
          image_url: { url: frameUrl, detail: 'low' },
        });
      });

      const body = {
        model,
        messages: [
          {
            role: 'user',
            content: contentParts,
          },
        ],
        temperature: 0.3,
        max_tokens: 4000,
      };

      this.logger.log(
        `[VideoUnderstanding] 请求: url=${url} model=${model} frames=${frameUrls.length}`,
      );

      const response = await firstValueFrom(
        this.httpService.post<import('./dto/ai-generation.dto').ChatCompletionResponse>(url, body, {
          headers,
          timeout: 300000,
        }),
      );

      this.logger.log(`[VideoUnderstanding] 响应成功, model=${model}`);

      const resultText = response.data.choices[0]?.message?.content;
      if (!resultText) throw new BadRequestException('视频理解结果为空');
      return { text: resultText };
    },
      'callVideoUnderstanding',
      { refType: options?.refType, refId: options?.refId },
      undefined,
      options?.model,
    );
  }

  // ====== 视频生成 ======

  /**
   * 预处理参考图片 URL：将平台内部存储路径转为 base64 data URL
   * - data: 开头直接返回
   * - http/https 开头直接返回
   * - 内部路径（/spark/ 或 /app/ + storage/object/）→ 下载文件后转 base64 内联
   *
   * 说明：平台签名 URL 仅内网/平台网关内可达，外部 AI 服务商无法下载，
   * 因此直接读取文件内容转 base64 内联，从根本上避免外部可达性问题。
   * 失败记 warn，保留原 URL（降级）。
   */
  async prepareReferenceImageUrl(url: string): Promise<string> {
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
      const downloadResponse = await firstValueFrom(
        this.httpService.get<ArrayBuffer>(internalUrl, {
          responseType: 'arraybuffer',
          timeout: 60000,
        }),
      );

      const buffer = Buffer.from(downloadResponse.data);
      const contentType = (downloadResponse.headers['content-type'] as string) || 'image/png';
      const base64 = buffer.toString('base64');
      const result = `data:${contentType};base64,${base64}`;

      const sizeKB = Math.round(buffer.length / 1024);
      this.logger.log(
        `[参考图base64内联] ${url.slice(0, 80)} (${sizeKB}KB)`,
      );
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `[参考图base64内联失败，保留原URL] path=${url.slice(0, 80)}, error=${msg}`,
      );
      return url;
    }
  }

  /**
   * 预处理媒体 URL：将平台内部存储路径签名为公网可访问 URL
   * - data: 开头直接返回
   * - http/https 开头直接返回
   * - 内部路径（/spark/ 或 /app/ + storage/object/）→ 调用 fileService 签名
   * - 签名失败记 warn，保留原 URL（降级）
   *
   * 注意：用于视频/音频等大文件，不转 base64。图片类参考图请用 prepareReferenceImageUrl。
   */
  async prepareMediaUrl(url: string): Promise<string> {
    if (!url) return url;

    // data URL 直接返回
    if (url.startsWith('data:')) {
      return url;
    }

    // 公网 http(s) URL 直接返回
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }

    // 判断是否为平台内部存储路径
    const isInternalPath =
      (url.startsWith('/spark/') || url.startsWith('/app/')) &&
      url.includes('storage/object/');

    if (!isInternalPath) {
      return url;
    }

    const match = url.match(/storage\/object\/([^/]+)\/(.+)$/);
    if (!match) {
      this.logger.warn(`[prepareMediaUrl] 无法解析内部存储路径: ${url.slice(0, 100)}`);
      return url;
    }
    const bucketId: string = match[1];
    const filePath: string = match[2];

    try {
      const signedUrl: string = await this.fileService
        .from(bucketId)
        .createSignedUrl(filePath, 3600);
      return signedUrl;
    } catch (signError) {
      const signErrMsg =
        signError instanceof Error ? signError.message : String(signError);
      this.logger.warn(
        `[prepareMediaUrl] 内部存储签名失败，保留原 URL: ${signErrMsg}, path=${url.slice(0, 80)}`,
      );
      return url;
    }
  }

  /**
   * 批量预处理媒体 URL 列表，过滤空值
   */
  private async prepareMediaUrlList(urls: string[] | undefined): Promise<string[] | undefined> {
    if (!urls || urls.length === 0) return urls;
    const prepared: string[] = await Promise.all(
      urls.map((u: string) => this.prepareMediaUrl(u)),
    );
    return prepared;
  }

  async callVideoGeneration(
    taskType: AiTaskType,
    params: {
      prompt: string;
      model: string;
      duration?: number;
      aspectRatio?: string;
      resolution?: string;
      referenceImages?: string[];
      referenceVideos?: string[];
    },
    providerConfigId?: string,
    options?: { refType?: string; refId?: string },
  ): Promise<UnifiedAiResult<{ taskId: string; status: string }>> {
    const refContext = { refType: options?.refType, refId: options?.refId };

    // P1-1: 预处理参考图/参考视频 URL，确保外部 AI 服务商可访问
    // 参考图（图片）：内部路径转 base64 内联（外部服务商才能真正拿到图片）
    const preparedReferenceImages: string[] | undefined = params.referenceImages
      ? await Promise.all(params.referenceImages.map((u: string) => this.prepareReferenceImageUrl(u)))
      : undefined;
    // 参考视频：内部路径用签名 URL（文件太大不适合 base64）
    const preparedReferenceVideos = await this.prepareMediaUrlList(params.referenceVideos);

    const hasRefImages = preparedReferenceImages && preparedReferenceImages.length > 0;
    const hasRefVideos = preparedReferenceVideos && preparedReferenceVideos.length > 0;
    if (hasRefImages || hasRefVideos) {
      this.logger.log(
        `[视频生成-URL预处理] 参考图 ${preparedReferenceImages?.length ?? 0} 张, ` +
        `参考视频 ${preparedReferenceVideos?.length ?? 0} 个`,
      );
    }

    const result = await this.aiFallbackService.callWithFallback(
      taskType,
      async (config, model) => {
        const adapter = this.findAdapter(config);

        try {
          // 按模型选端点：provider_config.endpoints.video_by_model 命中则用该 path，
          // 否则回落 api_configs.video_endpoint（适配器内部还有 /generations 兜底）
          const modelEndpoint = await this.videoEndpointMap.resolve(
            config.baseUrl,
            model,
            config.videoEndpoint || '/generations',
          );
          const effectiveConfig =
            modelEndpoint === config.videoEndpoint
              ? config
              : { ...config, videoEndpoint: modelEndpoint };
          if (modelEndpoint !== config.videoEndpoint) {
            this.logger.log(`[视频端点] ${config.platform} / ${model} → ${modelEndpoint}`);
          }
          const submitResult = await adapter.submitVideo(
            {
              ...params,
              model,
              referenceImages: preparedReferenceImages,
              referenceVideos: preparedReferenceVideos,
              skipDurationRounding: !!providerConfigId,
            },
            effectiveConfig,
            this.httpService,
            this.logger,
          );

          return {
            taskId: submitResult.taskId,
            status: this.normalizeVideoStatus(submitResult.status),
          };
        } catch (error: unknown) {
          // 通用配额不足检查
          const axiosErr = error as {
            response?: { status?: number; data?: unknown };
            message?: string;
          };
          const respBody = axiosErr.response?.data;
          const errCode =
            respBody && typeof respBody === 'object' && 'code' in respBody
              ? String((respBody as Record<string, unknown>).code ?? '')
              : '';
          if (errCode === 'insufficient_user_quota') {
            throw new BadRequestException('服务商配额不足，请联系管理员充值或更换服务商');
          }
          throw error;
        }
      },
      'callVideoGeneration',
      refContext,
      providerConfigId,
      params.model,
    );

    return result;
  }

  // ====== 查询视频状态 ======

  async getVideoStatus(
    providerTaskId: string,
    providerConfigId: string,
  ): Promise<{
    status: string;
    progress?: number;
    resultUrl?: string;
    thumbnailUrl?: string;
    errorMessage?: string;
    recordType?: 'estimated' | 'actual';
    rawCredits?: string;
    rawAmount?: number;
    currency?: string;
    rawReceipt?: Record<string, unknown>;
  }> {
    const config = await this.aiCacheService.getConfigById(providerConfigId);
    if (!config.isEnabled) {
      throw new BadRequestException('服务商已禁用');
    }

    const adapter = this.findAdapter(config);

    try {
      const statusResult = await adapter.getStatus(
        providerTaskId,
        config,
        this.httpService,
        this.logger,
      );

      const normalizedStatus = this.normalizeVideoStatus(statusResult.status || 'processing');

      // ====== 解析回执中的费用信息 ======
      let recordType: 'estimated' | 'actual' = 'estimated';
      let rawCredits: string | undefined;
      let rawAmount: number | undefined;
      let currency: string | undefined;
      let rawReceipt: Record<string, unknown> | undefined;

      try {
        const foundCredits = adapter.extractCost(statusResult.rawData);
        if (foundCredits !== null && foundCredits !== undefined && String(foundCredits).length > 0) {
          recordType = 'actual';
          rawCredits = String(foundCredits);
          currency = 'POINTS';
          rawReceipt = this.buildVideoReceipt(
            statusResult.rawData,
            adapter.getReceiptProviderKey(),
            foundCredits,
          );
        }
      } catch (parseErr) {
        // 回执解析失败不影响主流程，降级为 estimated
        this.logger.warn(
          `[视频回执解析] 费用字段解析失败，降级为 estimated: ${
            parseErr instanceof Error ? parseErr.message : String(parseErr)
          }`,
        );
        recordType = 'estimated';
        rawCredits = undefined;
        rawReceipt = undefined;
      }

      const result: {
        status: string;
        progress?: number;
        resultUrl?: string;
        thumbnailUrl?: string;
        errorMessage?: string;
        recordType?: 'estimated' | 'actual';
        rawCredits?: string;
        rawAmount?: number;
        currency?: string;
        rawReceipt?: Record<string, unknown>;
      } = { status: normalizedStatus };

      if (statusResult.progress !== undefined) {
        result.progress = statusResult.progress;
      }
      const rawStatus = statusResult.status || '';
      if ((rawStatus === 'succeeded' || rawStatus === 'success' || rawStatus === 'completed' || rawStatus === 'SUCCESS') && statusResult.resultUrl) {
        result.resultUrl = statusResult.resultUrl;
      }
      if (statusResult.thumbnailUrl) {
        result.thumbnailUrl = statusResult.thumbnailUrl;
      }
      if ((rawStatus === 'failed' || rawStatus === 'error' || rawStatus === 'FAILED') && statusResult.errorMessage) {
        result.errorMessage = statusResult.errorMessage;
      }

      result.recordType = recordType;
      if (rawCredits) result.rawCredits = rawCredits;
      if (rawAmount !== undefined) result.rawAmount = rawAmount;
      if (currency) result.currency = currency;
      if (rawReceipt) result.rawReceipt = rawReceipt;

      return result;
    } catch (error) {
      throw new BadRequestException(
        `查询生成状态失败: ${this.aiCacheService.getAxiosErrorMsg(error)}`,
      );
    }
  }

  // ====== 取消视频生成 ======

  async cancelVideoGeneration(
    providerTaskId: string,
    providerConfigId: string,
  ): Promise<boolean> {
    const config = await this.aiCacheService.getConfigById(providerConfigId);
    if (!config.isEnabled) {
      return false;
    }

    const adapter = this.findAdapter(config);
    return adapter.cancel(providerTaskId, config, this.httpService, this.logger);
  }

  // ====== 探测视频端点 ======

  async probeVideoEndpoint(
    configId: string,
    model: string,
    resolution?: string,
  ): Promise<VideoEndpointProbeResult[]> {
    const config = await this.aiCacheService.getConfigById(configId);
    if (!config.isEnabled) {
      throw new BadRequestException('服务商已禁用');
    }

    const results: VideoEndpointProbeResult[] = [];
    const testPrompt = 'a cat walking';
    const adapter = this.findAdapter(config);
    const isNewAPI = adapter instanceof NewAPICompatibleProviderAdapter;

    // NewAPI 兼容平台只支持离散时长，探测用最小合法值 4s 减少测试消耗
    const testDuration = isNewAPI ? 4 : 5;
    const testAspectRatio = '9:16';

    const effectiveEndpoint = isNewAPI
      ? '/videos'
      : await this.videoEndpointMap.resolve(
          config.baseUrl,
          model,
          config.videoEndpoint || '/generations',
        );
    const candidatePaths = [
      effectiveEndpoint,              // 当前生效的端点路径
      '/videos/generations',          // OpenAI 视频 API 风格
      '/videos',                      // 简化路径
      '/video/generations',           // 单数形式
      '/generation',                  // 单数形式
    ];

    const headers = {
      ...this.aiCacheService.buildAuthHeaders(
        config.authType as AuthType,
        config.apiKey,
        config.authHeaderName,
      ),
      'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID(),
    };

    const aspectRatioKeyForProbe = isNewAPI ? 'ratio' : 'aspect_ratio';

    const body: Record<string, unknown> = {
      model,
      prompt: testPrompt,
      duration: testDuration,
      [aspectRatioKeyForProbe]: testAspectRatio,
      resolution: resolution || '720p',
    };

    const tried = new Set<string>();
    for (const path of candidatePaths) {
      if (tried.has(path)) continue;
      tried.add(path);

      const url = this.aiCacheService.buildUrl(config.baseUrl, path);
      this.logger.log(
        `[视频端点探测] 尝试: ${url} model=${model}`,
      );

      try {
        const response = await firstValueFrom(
          this.httpService.post<Record<string, unknown>>(url, body, {
            headers,
            timeout: 30000,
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

        const result: VideoEndpointProbeResult = {
          endpoint: path,
          status: taskId ? 'success' : 'failed',
          statusCode: response.status,
          responseBody: JSON.stringify(data).slice(0, 500),
        };

        if (taskId) {
          result.taskId = taskId;
          this.logger.log(
            `[视频端点探测] 成功: ${path} taskId=${taskId} status=${status}`,
          );

          // 成功后立即尝试取消任务，避免产生费用
          try {
            const cancelUrl = this.aiCacheService.buildUrl(
              config.baseUrl,
              `${path}/${taskId}/cancel`,
            );
            await firstValueFrom(
              this.httpService.post(cancelUrl, {}, { headers, timeout: 15000 }),
            );
            result.canceled = true;
            this.logger.log(`[视频端点探测] 已取消测试任务: ${taskId}`);
          } catch (cancelErr) {
            this.logger.warn(
              `[视频端点探测] 取消测试任务失败: ${this.aiCacheService.getAxiosErrorMsg(cancelErr)}`,
            );
            result.canceled = false;
          }

          results.push(result);
          // 找到可用端点就停止
          break;
        } else {
          result.error = '无法从响应中提取任务 ID';
          results.push(result);
        }
      } catch (error) {
        const errStatus = (error as { response?: { status?: number } }).response?.status;
        const errMsg = this.aiCacheService.getAxiosErrorMsg(error);
        let respBody = '';
        const errData = (error as { response?: { data?: unknown } }).response?.data;
        if (errData) {
          respBody = typeof errData === 'string'
            ? errData.slice(0, 500)
            : JSON.stringify(errData).slice(0, 500);
        }

        results.push({
          endpoint: path,
          status: 'failed',
          statusCode: errStatus,
          responseBody: respBody || undefined,
          error: errMsg,
        });

        this.logger.warn(
          `[视频端点探测] 失败: ${path} status=${errStatus} msg=${errMsg}`,
        );

        // 如果是 401/403（鉴权错误），不用继续试其他端点
        if (errStatus === 401 || errStatus === 403) {
          break;
        }
      }
    }

    return results;
  }

  // ====== 工具方法（保留在主服务层的共享能力）======

  /**
   * 判断配置是否属于 NewAPI/OneAPI 兼容的中转平台
   * 保留给外部调用（probe 等场景仍使用 instanceof 判断为主）
   */
  isNewAPICompatible(config: { platform: string; baseUrl: string }): boolean {
    return this.findAdapter(config) instanceof NewAPICompatibleProviderAdapter;
  }

  isLJVideo(config: { platform: string; baseUrl: string }): boolean {
    return this.findAdapter(config) instanceof LJVideoProviderAdapter;
  }

  /**
   * 判断配置是否属于智颖AI服务商
   */
  isZhiyingProvider(config: { platform: string; baseUrl: string }): boolean {
    return this.findAdapter(config) instanceof ZhiyingProviderAdapter;
  }

  /**
   * 获取视频生成端点路径
   * NewAPI/OneAPI 兼容平台使用 /videos 而非配置中的 /generations
   */
  getVideoEndpoint(config: { platform: string; baseUrl: string; videoEndpoint?: string }): string {
    const adapter = this.findAdapter(config);
    if (adapter instanceof NewAPICompatibleProviderAdapter) {
      return '/videos';
    }
    return config.videoEndpoint || '/generations';
  }

  roundNewAPIDuration(duration: number): number {
    const sorted = [...NEWAPI_VIDEO_DURATIONS].sort(
      (a: number, b: number) => a - b,
    );
    for (const d of sorted) {
      if (duration <= d) {
        return d;
      }
    }
    return sorted[sorted.length - 1];
  }

  detectResolution(model: string): string | undefined {
    const lower = model.toLowerCase();
    if (lower.includes('1080p')) return '1080p';
    if (lower.includes('768p')) return '768p';
    if (lower.includes('720p')) return '720p';
    if (lower.includes('480p')) return '480p';
    return undefined;
  }

  /**
   * 标准化视频生成状态值，统一到 VideoTaskStatus 语义
   */
  normalizeVideoStatus(status: string): string {
    const s = status.toLowerCase().trim();
    const statusMap: Record<string, string> = {
      processing: 'processing',
      running: 'processing',
      in_progress: 'processing',
      'in-progress': 'processing',
      generating: 'processing',
      working: 'processing',
      queued: 'queued',
      pending: 'queued',
      waiting: 'queued',
      in_queue: 'queued',
      succeeded: 'succeeded',
      success: 'succeeded',
      completed: 'succeeded',
      done: 'succeeded',
      finished: 'succeeded',
      ready: 'succeeded',
      failed: 'failed',
      error: 'failed',
      fail: 'failed',
      canceled: 'canceled',
      cancelled: 'canceled',
      cancel: 'canceled',
      aborted: 'canceled',
      review: 'review',
      reviewing: 'review',
      pending_review: 'review',
    };
    return statusMap[s] ?? status;
  }

  // ====== 私有工具方法 ======

  /**
   * 构建精简版视频回执快照（只保存关键字段，避免过大）
   */
  private buildVideoReceipt(
    data: Record<string, unknown>,
    provider: string,
    credits: number | string,
  ): Record<string, unknown> {
    const receipt: Record<string, unknown> = {
      provider,
      credits: String(credits),
    };
    // 从原始响应中提取关键字段
    const keyFields = ['status', 'cost', 'credits', 'cost_points', 'actualCredits', 'points'];
    const targets: { obj: Record<string, unknown>; prefix: string }[] = [
      { obj: data, prefix: '' },
    ];
    if (data.data && typeof data.data === 'object' && !Array.isArray(data.data)) {
      targets.push({ obj: data.data as Record<string, unknown>, prefix: 'data.' });
    }
    for (const { obj, prefix } of targets) {
      for (const field of keyFields) {
        if (obj[field] !== undefined) {
          const key = prefix ? `${prefix}${field}` : field;
          receipt[key] = obj[field];
        }
      }
    }
    // 截断防止过大
    const str = JSON.stringify(receipt);
    if (str.length > 4000) {
      return { provider, credits: String(credits), note: 'receipt truncated' };
    }
    return receipt;
  }
}
