import { Injectable, Logger, OnModuleInit, BadRequestException } from '@nestjs/common';
import { AI_TASK_CAPABILITY_MAP, type AiTaskType, type ModelCapability } from '@shared/api.interface';
import { UnifiedAiService } from './unified-ai.service';
import type { TaskRoute } from './dto/ai-generation.dto';

/**
 * LEGACY: 保留同步接口兼容旧代码调用
 * 运行时实际从 UnifiedAiService（数据库 task_bindings 表）读取绑定配置
 * 内部维护内存缓存，模块初始化时预加载，更新时通过 refreshBindings 刷新
 */
@Injectable()
export class AiRouterService implements OnModuleInit {
  private readonly logger = new Logger(AiRouterService.name);
  private bindingCache = new Map<AiTaskType, TaskRoute>();
  private providerLabelCache = new Map<AiTaskType, string>();
  private initialized = false;

  constructor(private readonly unifiedAiService: UnifiedAiService) {}

  async onModuleInit(): Promise<void> {
    await this.refreshBindings();
    this.initialized = true;
    this.logger.log('AiRouterService 初始化完成（运行时从 DB 读取绑定）');
  }

  /**
   * 刷新绑定缓存（任务绑定变更时调用）
   */
  async refreshBindings(): Promise<void> {
    try {
      const bindings = await this.unifiedAiService.listAllBindings();
      this.bindingCache.clear();
      this.providerLabelCache.clear();
      for (const binding of bindings) {
        const fallbackModels = binding.fallbackProviders
          .sort((a, b) => a.priority - b.priority)
          .map((fb) => fb.model);
        this.bindingCache.set(binding.taskType, {
          provider: 'provider_a', // legacy 字段，实际由 UnifiedAiService 动态选择
          defaultModel: binding.primaryModel,
          fallbackModels,
          method: this.getLegacyMethod(binding.taskType),
        });
        if (binding.primaryProviderName) {
          this.providerLabelCache.set(binding.taskType, binding.primaryProviderName);
        }
      }
      this.logger.debug(`任务绑定缓存已刷新，共 ${bindings.length} 条`);
    } catch (error) {
      this.logger.error(
        `刷新任务绑定缓存失败: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }
  }

  /**
   * 获取任务路由信息（同步接口，兼容旧代码）
   * 从缓存读取；缓存未命中时抛异常，要求先在后台配置任务绑定
   */
  getTaskRoute(taskType: AiTaskType): TaskRoute {
    const cached = this.bindingCache.get(taskType);
    if (cached) {
      return cached;
    }
    throw new BadRequestException(
      `任务类型 ${taskType} 未配置服务商绑定，请在后台-API配置-任务绑定中设置`,
    );
  }

  getModelsByTask(taskType: AiTaskType): string[] {
    const route = this.getTaskRoute(taskType);
    return [route.defaultModel, ...route.fallbackModels];
  }

  getProviderLabel(taskType: AiTaskType): string {
    const cached = this.providerLabelCache.get(taskType);
    if (cached) return cached;
    const route = this.getTaskRoute(taskType);
    return route.provider === 'provider_a' ? '智颖AI' : '智增增';
  }

  private getLegacyMethod(taskType: AiTaskType): string {
    const capability: ModelCapability = AI_TASK_CAPABILITY_MAP[taskType] ?? 'text';
    const methodByCapability: Record<ModelCapability, string> = {
      text: 'generateText',
      vision: 'visualUnderstand',
      video_understanding: 'videoUnderstand',
      image_generation: 'generateImage',
      video_generation: 'createVideoGeneration',
      video_editing: 'createVideoGeneration',
      asr: 'transcribeAudio',
      tts: 'synthesizeSpeech',
      code: 'generateText',
      translation: 'generateText',
      embedding: 'generateText',
      reranker: 'generateText',
      realtime_voice: 'generateText',
      deep_research: 'generateText',
      agent: 'generateText',
    };
    return methodByCapability[capability] ?? 'generateText';
  }

}
