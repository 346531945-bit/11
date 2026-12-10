import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
  FileService,
} from '@server/selfhosted/platform.module';
import { errors } from '@server/database/schema';
import {
  AI_TASK_CAPABILITY_MAP,
  type AiTaskType,
  type AsrResult,
  type CustomModel,
  type ModelCapability,
  type TaskBinding,
  type TestConnectionResponse,
} from '@shared/api.interface';
import { OperationLogService } from '../operation-logs/operation-log.service';
import { ErrorsService } from '../errors/errors.service';
import { AiCacheService } from './ai-cache.service';
import { AiFallbackService } from './ai-fallback.service';
import { AiTextService } from './ai-text.service';
import { AiImageService } from './ai-image.service';
import { AiAudioService } from './ai-audio.service';
import { AiVideoService } from './ai-video.service';
import { AiDiagnosticsService } from './ai-diagnostics.service';
import type {
  UnifiedAiResult,
  VideoEndpointProbeResult,
} from './ai-common.types';
import type { ChatMessage } from './dto/ai-generation.dto';

@Injectable()
export class UnifiedAiService {
  private readonly logger = new Logger(UnifiedAiService.name);

  private errorMemoryCache: {
    rules: Array<{
      code: string;
      description: string;
      type: string;
      scope: string;
      relatedProduct: string;
    }>;
    timestamp: number;
  } | null = null;
  private aiErrorMemoryCache: {
    errors: Array<{
      modelName: string;
      description: string;
      taskType: string;
      providerName: string;
    }>;
    timestamp: number;
  } | null = null;
  private readonly ERROR_MEMORY_CACHE_TTL = 5 * 60 * 1000;
  private readonly AI_ERROR_MEMORY_CACHE_TTL = 5 * 60 * 1000;

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly httpService: HttpService,
    private readonly fileService: FileService,
    private readonly operationLogService: OperationLogService,
    private readonly errorsService: ErrorsService,
    private readonly aiCacheService: AiCacheService,
    private readonly aiFallbackService: AiFallbackService,
    private readonly aiTextService: AiTextService,
    private readonly aiImageService: AiImageService,
    private readonly aiAudioService: AiAudioService,
    private readonly aiVideoService: AiVideoService,
    private readonly aiDiagnosticsService: AiDiagnosticsService,
  ) {}

  // ====== 错误记忆注入 ======

  private async loadErrorMemoryRules(): Promise<
    Array<{
      code: string;
      description: string;
      type: string;
      scope: string;
      relatedProduct: string;
    }>
  > {
    const now = Date.now();
    if (this.errorMemoryCache && now - this.errorMemoryCache.timestamp < this.ERROR_MEMORY_CACHE_TTL) {
      return this.errorMemoryCache.rules;
    }
    const rows = await this.db
      .select({
        code: errors.code,
        description: errors.description,
        type: errors.type,
        scope: errors.scope,
        relatedProduct: errors.relatedProduct,
      })
      .from(errors);
    const rules = rows.map((r) => ({
      code: r.code,
      description: r.description,
      type: r.type,
      scope: r.scope,
      relatedProduct: r.relatedProduct,
    }));
    this.errorMemoryCache = { rules, timestamp: now };
    return rules;
  }

  invalidateErrorMemoryCache(): void {
    this.errorMemoryCache = null;
  }

  private matchErrorRules(
    allRules: Array<{
      code: string;
      description: string;
      type: string;
      scope: string;
      relatedProduct: string;
    }>,
    taskType: AiTaskType,
    productCode?: string,
  ): Array<{ code: string; description: string; type: string }> {
    const applicableTypes = this.getErrorTypesForTask(taskType);
    return allRules.filter((r) => {
      if (!applicableTypes.includes(r.type)) return false;
      if (r.scope === 'global') return true;
      if (r.scope === 'product' && productCode && r.relatedProduct === productCode) return true;
      return false;
    });
  }

  private getErrorTypesForTask(taskType: AiTaskType): string[] {
    switch (taskType) {
      case 'image_generation':
      case 'consistency_check':
        return ['product_structure', 'character_deformity', 'scene_mismatch', 'action_unreasonable'];
      case 'script_generation':
        return ['scene_mismatch', 'action_unreasonable'];
      case 'video_generation':
      case 'video_editing':
        return ['product_structure', 'character_deformity', 'scene_mismatch', 'action_unreasonable'];
      default:
        return [];
    }
  }

  async injectErrorMemoryToPrompt(
    taskType: AiTaskType,
    prompt: string,
    options?: { productCode?: string },
  ): Promise<{ prompt: string; injectedRules: string[] }> {
    const allRules = await this.loadErrorMemoryRules();
    const matched = this.matchErrorRules(allRules, taskType, options?.productCode);

    // 加载最近 24 小时 AI 调用失败记忆
    let aiFailures: Array<{ modelName: string; description: string; providerName: string }> = [];
    try {
      const unresolved = await this.errorsService.getUnresolvedErrors({ taskType, lookbackHours: 24 });
      aiFailures = unresolved
        .filter((e) => e.modelName && e.description)
        .map((e) => ({
          modelName: e.modelName!,
          description: e.description!,
          providerName: e.providerName ?? 'unknown',
        }));
    } catch (err: unknown) {
      // 失败记忆加载失败不影响主流程
      this.logger.warn(
        `加载 AI 错误记忆失败: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    if (matched.length === 0 && aiFailures.length === 0) {
      return { prompt, injectedRules: [] };
    }

    const injectedRules: string[] = matched.map((r) => r.code);
    const capability = AI_TASK_CAPABILITY_MAP[taskType] ?? 'text';
    let enhancedPrompt = prompt;

    // 1) 人工规则约束
    if (matched.length > 0) {
      const constraintText = matched.map((r) => `- [${r.code}] ${r.description}`).join('\n');
      if (capability === 'image_generation' || capability === 'video_generation') {
        enhancedPrompt = `${enhancedPrompt}\n\nNegative constraints (must avoid):\n${constraintText}`;
      } else {
        enhancedPrompt = `${enhancedPrompt}\n\n注意事项（请遵守以下约束）：\n${constraintText}`;
      }
    }

    // 2) 最近同类任务 AI 调用失败记忆（只提示模型注意，不要求它修复其他模型的错）
    if (aiFailures.length > 0) {
      const failureText = aiFailures
        .map((f, i) => `${i + 1}. [模型: ${f.modelName}] - ${f.description}`)
        .join('\n');
      enhancedPrompt = `${enhancedPrompt}\n\n最近同类任务出现过以下错误，请避免同类问题：\n${failureText}`;
      this.logger.log(
        `[错误记忆注入-ai-failures] ${taskType} 注入 ${aiFailures.length} 条近期失败记录`,
      );
    }

    return { prompt: enhancedPrompt, injectedRules };
  }

  // ====== 缓存管理（代理到 AiCacheService）======

  invalidateConfigCache(): void {
    this.aiCacheService.invalidateConfigCache();
  }

  invalidateBindingsCache(): void {
    this.aiCacheService.invalidateBindingsCache();
  }

  invalidateModelsCache(configId?: string): void {
    this.aiCacheService.invalidateModelsCache(configId);
  }

  // ====== 公开方法：文本 / 对话 ======

  async callChat(
    taskType: AiTaskType,
    messages: ChatMessage[],
    options?: { temperature?: number; model?: string; productCode?: string; refType?: string; refId?: string; providerConfigId?: string },
  ): Promise<UnifiedAiResult<{ text: string }>> {
    // ====== 注入错误记忆库避坑规则 ======
    let enhancedMessages = messages;
    try {
      // 从最后一条 user 消息提取 prompt 文本，注入规则后再放回去
      const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === 'user');
      if (lastUserIdx !== -1) {
        const realIdx = messages.length - 1 - lastUserIdx;
        const lastUserMsg = messages[realIdx];
        const originalContent = typeof lastUserMsg.content === 'string'
          ? lastUserMsg.content
          : '';
        if (originalContent) {
          const { prompt: enhancedPrompt, injectedRules } = await this.injectErrorMemoryToPrompt(
            taskType,
            originalContent,
            { productCode: options?.productCode },
          );
          if (injectedRules.length > 0) {
            this.logger.log(
              `[错误记忆注入] ${taskType} callChat 注入 ${injectedRules.length} 条规则`,
            );
            enhancedMessages = messages.map((m, idx) => {
              if (idx === realIdx) {
                return { ...m, content: enhancedPrompt };
              }
              return m;
            });
          }
        }
      }
    } catch (err) {
      // 注入失败不影响主流程
      this.logger.warn(
        `[错误记忆注入] callChat 注入失败，跳过: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    return this.aiTextService.callChat(taskType, enhancedMessages, {
      temperature: options?.temperature,
      model: options?.model,
      refType: options?.refType,
      refId: options?.refId,
      providerConfigId: options?.providerConfigId,
    });
  }

  // ====== 公开方法：图片生成 ======

  async callImageGeneration(
    taskType: AiTaskType,
    prompt: string,
    options?: { size?: string; aspectRatio?: string; n?: number; model?: string; productCode?: string; refType?: string; refId?: string; providerConfigId?: string; referenceImages?: string[] },
  ): Promise<UnifiedAiResult<{ url: string }>> {
    const { prompt: enhancedPrompt, injectedRules } = await this.injectErrorMemoryToPrompt(
      taskType,
      prompt,
      { productCode: options?.productCode },
    );
    if (injectedRules.length > 0) {
      this.logger.log(`[错误记忆注入] ${taskType} 注入 ${injectedRules.length} 条规则: ${injectedRules.join(', ')}`);
    }
    return this.aiImageService.callImageGeneration(taskType, enhancedPrompt, {
      size: options?.size,
      aspectRatio: options?.aspectRatio,
      n: options?.n,
      model: options?.model,
      refType: options?.refType,
      refId: options?.refId,
      providerConfigId: options?.providerConfigId,
      referenceImages: options?.referenceImages,
    });
  }

  // ====== 公开方法：视频理解 ======

  async callVideoUnderstanding(
    taskType: AiTaskType,
    frameUrls: string[],
    prompt: string,
    options?: { model?: string; refType?: string; refId?: string },
  ): Promise<UnifiedAiResult<{ text: string }>> {
    return this.aiVideoService.callVideoUnderstanding(
      taskType,
      frameUrls,
      prompt,
      (url: string) => this.prepareImageUrl(url),
      options,
    );
  }

  // ====== 公开方法：音频转写（ASR）======

  async callAsr(
    taskType: AiTaskType,
    audioBuffer: Buffer,
    audioFormat: 'mp3' | 'wav' | 'm4a',
    options?: {
      language?: string;
      responseFormat?: 'json' | 'verbose_json' | 'text';
      temperature?: number;
      model?: string;
      refType?: string;
      refId?: string;
    },
  ): Promise<UnifiedAiResult<AsrResult>> {
    return this.aiAudioService.callAsr(taskType, audioBuffer, audioFormat, options);
  }

  // ====== 公开方法：语音合成（TTS）======

  async callTts(
    taskType: AiTaskType,
    text: string,
    options?: {
      language?: string;
      voice?: string;
      format?: string;
      model?: string;
      market?: string;
      speed?: number;
      refType?: string;
      refId?: string;
    },
  ): Promise<
    UnifiedAiResult<{
      audioUrl: string;
      duration: number;
      model: string;
      providerId: string;
      format: string;
      textLength: number;
    }>
  > {
    return this.aiAudioService.callTts(taskType, text, options);
  }

  // ====== 公开方法：视频生成 ======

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
    return this.aiVideoService.callVideoGeneration(taskType, params, providerConfigId, options);
  }

  // ====== 公开方法：查询视频状态 ======

  async getVideoStatus(
    taskType: AiTaskType,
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
    return this.aiVideoService.getVideoStatus(providerTaskId, providerConfigId);
  }

  // ====== 公开方法：取消视频生成 ======

  async cancelVideoGeneration(
    providerTaskId: string,
    providerConfigId: string,
  ): Promise<boolean> {
    return this.aiVideoService.cancelVideoGeneration(providerTaskId, providerConfigId);
  }

  // ====== 公开方法：探测视频生成端点 ======

  async probeVideoEndpoint(
    configId: string,
    model: string,
    resolution?: string,
  ): Promise<VideoEndpointProbeResult[]> {
    return this.aiVideoService.probeVideoEndpoint(configId, model, resolution);
  }

  // ====== 公开方法：测试 TTS 调用 ======

  async testTts(
    configId: string,
    model: string,
    text?: string,
    voice?: string,
  ): Promise<{
    success: boolean;
    message: string;
    duration?: number;
    fileSize?: number;
    format?: string;
    endpoint?: string;
    model?: string;
  }> {
    return this.aiDiagnosticsService.testTts(configId, model, text, voice);
  }

  // ====== 公开方法：测试连接 ======

  async testConnection(
    configId: string,
    capability: ModelCapability = 'text',
  ): Promise<TestConnectionResponse> {
    return this.aiDiagnosticsService.testConnection(configId, capability);
  }

  // ====== 公开方法：查询余额 ======

  async getBalance(
    configId: string,
  ): Promise<{
    success: boolean;
    message: string;
    balance?: string;
    details?: Record<string, string | number>;
    raw?: unknown;
  }> {
    return this.aiDiagnosticsService.getBalance(configId);
  }

  // ====== 公开方法：列出模型 ======

  async listModelsByConfig(configId: string): Promise<string[]> {
    return this.aiCacheService.listModelsByConfig(configId);
  }

  async listModelsWithCapability(configId: string): Promise<CustomModel[]> {
    return this.aiCacheService.listModelsWithCapability(configId);
  }

  // ====== 公开方法：获取绑定信息 ======

  async getTaskBinding(taskType: AiTaskType): Promise<TaskBinding> {
    return this.aiCacheService.getBinding(taskType);
  }

  async listAllBindings(): Promise<TaskBinding[]> {
    return this.aiCacheService.listAllBindings();
  }

  // ====== 图片 URL 预处理 ======

  /**
   * 将内网存储图片 URL 转换为外部 AI 模型可访问的形式
   * 优先级：公网签名 URL > base64 data URL
   * 已为公网 URL 或 base64 data URL 的直接返回
   * 预处理失败时返回原始 URL + 记录 warn 日志，不抛异常
   */
  async prepareImageUrl(
    url: string,
    options?: { maxWidth?: number; maxSizeKB?: number },
  ): Promise<string> {
    const startTime = Date.now();
    const maxSizeKB = options?.maxSizeKB ?? 2000;

    // 1. 已经是 base64 data URL，直接返回
    if (url.startsWith('data:')) {
      return url;
    }

    // 2. 已经是公网 http(s) URL，直接返回
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }

    // 3. 判断是否为内网存储路径
    const isInternalPath =
      (url.startsWith('/spark/') || url.startsWith('/app/')) &&
      url.includes('storage/object/');

    if (!isInternalPath) {
      return url;
    }

    // 4. 解析内网路径，提取 bucketId 和 filePath
    const match = url.match(/storage\/object\/([^/]+)\/(.+)$/);
    if (!match) {
      this.logger.warn(`无法解析内网图片路径: ${url.slice(0, 100)}`);
      return url;
    }
    const bucketId: string = match[1];
    const filePath: string = match[2];
    const fileName: string = filePath.split('/').pop() ?? filePath;

    // 5. 内部存储路径直接转 base64 data URL
    // 说明：平台签名 URL 仅内网/平台网关内可达，外部 AI 服务商无法下载，
    // 因此直接读取文件内容转 base64 内联，从根本上避免外部可达性问题。
    try {
      const serverPort = process.env.SERVER_PORT || '3000';
      const internalUrl = `http://localhost:${serverPort}${url}`;
      this.logger.debug(`内部路径转 base64: ${internalUrl.slice(0, 100)}`);

      const downloadResponse = await firstValueFrom(
        this.httpService.get<ArrayBuffer>(internalUrl, {
          responseType: 'arraybuffer',
          timeout: 60000,
        }),
      );
      const buffer: Buffer = Buffer.from(downloadResponse.data);
      const fileSizeKB: number = Math.round(buffer.length / 1024);

      if (fileSizeKB > maxSizeKB) {
        this.logger.warn(
          `图片 ${fileName} 大小 ${fileSizeKB}KB 超过 ${maxSizeKB}KB，可能导致请求失败`,
        );
      }

      const mimeType: string = this.inferMimeType(fileName);
      const base64Str: string = buffer.toString('base64');
      const dataUrl: string = `data:${mimeType};base64,${base64Str}`;
      const elapsedMs = Date.now() - startTime;

      void this.operationLogService.create({
        module: 'AI调用',
        action: '图片预处理',
        targetType: '图片URL',
        targetCode: url.slice(0, 50),
        targetName: fileName,
        detail: JSON.stringify({
          原始类型: '内网路径',
          处理方式: 'base64',
          bucketId,
          filePath,
          文件大小KB: fileSizeKB,
          耗时Ms: elapsedMs,
        }),
        status: 'success',
      });

      return dataUrl;
    } catch (downloadError) {
      const errMsg =
        downloadError instanceof Error
          ? downloadError.message
          : String(downloadError);
      this.logger.warn(`图片预处理失败，返回原始URL: ${errMsg}`);

      const elapsedMs = Date.now() - startTime;
      void this.operationLogService.create({
        module: 'AI调用',
        action: '图片预处理',
        targetType: '图片URL',
        targetCode: url.slice(0, 50),
        targetName: fileName,
        detail: JSON.stringify({
          原始类型: '内网路径',
          处理方式: '失败_返回原始URL',
          bucketId,
          filePath,
          失败原因: errMsg,
          耗时Ms: elapsedMs,
        }),
        status: 'failed',
        errorMessage: errMsg,
      });

      return url;
    }
  }

  private inferMimeType(fileName: string): string {
    const ext: string = fileName.split('.').pop()?.toLowerCase() ?? '';
    const mimeMap: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      gif: 'image/gif',
      webp: 'image/webp',
      bmp: 'image/bmp',
      svg: 'image/svg+xml',
    };
    return mimeMap[ext] ?? 'image/png';
  }

  // ====== 工具方法：JSON 解析 ======

  extractJson(text: string): Record<string, unknown> {
    const trimmed = text
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    try {
      return JSON.parse(trimmed) as Record<string, unknown>;
    } catch (error) {
      this.logger.error(`JSON解析失败: ${trimmed.slice(0, 200)}`);
      throw new BadRequestException('AI返回的JSON格式无效');
    }
  }
}
