import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { apiConfigs } from '@server/database/schema';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import type { AiTaskType, FallbackProviderBinding, ModelCapability } from '@shared/api.interface';
import { OperationLogService } from '../operation-logs/operation-log.service';
import { ErrorsService } from '../errors/errors.service';
import { CostLogsService } from '../cost-stats/cost-logs.service';
import { AiCacheService } from './ai-cache.service';
import { ModelRegistryService } from './model-registry.service';
import type { UnifiedAiResult } from './ai-common.types';

@Injectable()
export class AiFallbackService {
  private readonly logger = new Logger(AiFallbackService.name);

  constructor(
    private readonly aiCacheService: AiCacheService,
    private readonly modelRegistryService: ModelRegistryService,
    private readonly operationLogService: OperationLogService,
    private readonly errorsService: ErrorsService,
    private readonly costLogService: CostLogsService,
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  /**
   * 只给了模型名（没有 providerConfigId）时，按 provider_model → provider_config → api_configs 反查服务商 ID。
   * 业务侧「按模型直接下单」的场景（如视频任务指定 model）走这里补齐，避免候选 providerId 为空导致直接失败。
   */
  private async resolveProviderIdByModel(model: string): Promise<string> {
    if (!model) return '';
    try {
      const rows = await this.db.execute(sql`
        SELECT ac.id AS id
          FROM public.api_configs ac
          JOIN app.provider_model pm ON pm.model_id = ${model}
          JOIN app.provider_config pc ON pc.provider_code = pm.provider_code
         WHERE ac.base_url = pc.base_url
           AND ac.is_enabled = true
         LIMIT 1
      `);
      const hit = (rows as unknown as Array<{ id: string }>)[0];
      return hit?.id ?? '';
    } catch (err) {
      this.logger.warn(
        `按模型反查服务商失败 model=${model}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return '';
    }
  }

  /**
   * 构建优先级候选列表（主服务商 + 备选列表）
   */
  async buildCandidateList(taskType: AiTaskType): Promise<
    { providerId: string; model: string; priority: number }[]
  > {
    const binding = await this.aiCacheService.getBinding(taskType);
    if (!binding.isEnabled) {
      throw new BadRequestException(`任务类型「${taskType}」已被禁用`);
    }

    const candidates: { providerId: string; model: string; priority: number }[] = [];
    if (binding.primaryProviderId && binding.primaryModel) {
      candidates.push({
        providerId: binding.primaryProviderId,
        model: binding.primaryModel,
        priority: 0,
      });
    }
    const fallbacks: FallbackProviderBinding[] = binding.fallbackProviders ?? [];
    fallbacks
      .sort((a, b) => a.priority - b.priority)
      .forEach((fb: FallbackProviderBinding) => {
        candidates.push({
          providerId: fb.providerId,
          model: fb.model,
          priority: fb.priority + 1,
        });
      });

    if (candidates.length === 0) {
      throw new BadRequestException(`任务类型「${taskType}」没有可用的服务商配置`);
    }

    return candidates;
  }

  /**
   * 校验候选服务商是否可用（启用、支持能力、模型在列表中）
   */
  async validateCandidate(
    candidate: { providerId: string; model: string; priority: number },
    capability: ModelCapability,
    taskType: AiTaskType,
  ): Promise<{ valid: boolean; reason?: string; config?: typeof apiConfigs.$inferSelect }> {
    try {
      const config = await this.aiCacheService.getConfigById(candidate.providerId);
      if (!config.isEnabled) {
        return { valid: false, reason: '服务商已禁用' };
      }
      if (!this.aiCacheService.configSupportsCapability(config, capability)) {
        return { valid: false, reason: `服务商不支持能力: ${capability}` };
      }

      const { resolved: resolvedModel, wasResolved, original } =
        this.resolveModelCode(config, candidate.model);

      const models = await this.aiCacheService.getModelsForConfig(config.id);
      const modelInList = models.some(
        (m: string) => m.toLowerCase() === resolvedModel.toLowerCase(),
      );
      if (!modelInList) {
        if (models.length > 0) {
          const display = wasResolved
            ? `（别名 "${original}" → "${resolvedModel}"）`
            : '';
          return {
            valid: false,
            reason: `模型 ${resolvedModel}${display} 不在服务商 ${config.platform} 的模型目录中`,
          };
        }
        this.logger.warn(
          `模型 ${resolvedModel} 不在服务商 ${config.platform} 的模型列表中（目录为空，放行）`,
        );
      }

      const modelTaskCheck = this.modelRegistryService.validateModelForTask(
        resolvedModel,
        taskType,
      );
      if (!modelTaskCheck.valid) {
        return {
          valid: false,
          reason: modelTaskCheck.reason ?? `模型 ${resolvedModel} 不支持当前任务`,
        };
      }

      return { valid: true, config };
    } catch (error) {
      return {
        valid: false,
        reason: error instanceof Error ? error.message : '配置验证失败',
      };
    }
  }

  /**
   * 写回退操作日志
   */
  writeFallbackLog(
    taskType: AiTaskType,
    fromProvider: string,
    fromModel: string,
    toProvider: string,
    toModel: string,
    errorMsg: string,
    isContentSafetySwitch: boolean = false,
  ): void {
    const prefix = isContentSafetySwitch ? '[内容安全拦截-换渠道] ' : '';
    void this.operationLogService.create({
      module: 'AI调用',
      action: '回退切换',
      targetType: taskType,
      targetCode: fromModel,
      targetName: fromModel,
      detail: `${prefix}任务 ${taskType}: 从 ${fromProvider}/${fromModel} 回退到 ${toProvider}/${toModel}，原因: ${errorMsg}`,
      status: 'degraded',
      errorMessage: errorMsg,
    });
  }

  isContentSafetyError(msg: string): boolean {
    const lower = msg.toLowerCase();
    const keywords = [
      'content policy',
      'safety_violation',
      'sexual',
      '违反了我们的内容政策',
      '内容政策',
    ];
    return keywords.some((kw: string) => lower.includes(kw.toLowerCase()));
  }

  isUnsupportedAspectRatioError(msg: string): boolean {
    const lower = msg.toLowerCase();
    const keywords = [
      'unsupported aspect ratio',
      'unsupported size',
      '不支持所选参数或素材组合',
      'size is not supported',
    ];
    return keywords.some((kw: string) => lower.includes(kw.toLowerCase()));
  }

  /**
   * 模型名解析统一收口：displayName/别名 → 真实 model code
   * 规则：customModels 表按 providerConfig 匹配 displayName → 映射回 modelId；
   *      找不到映射或非 custom 模式则原值透传。
   * 禁止把任何 label/displayName/自定义名称写入请求体 model 字段。
   */
  resolveModelCode(
    config: typeof apiConfigs.$inferSelect,
    model: string,
  ): { resolved: string; wasResolved: boolean; original: string } {
    if (!model) return { resolved: model, wasResolved: false, original: model };

    const customModels = (config.customModels ?? []) as Array<{
      modelId: string;
      displayName?: string;
    }>;
    if (customModels.length === 0) {
      return { resolved: model, wasResolved: false, original: model };
    }

    const lower = model.toLowerCase();

    const exactIdMatch = customModels.find(
      (m: { modelId: string; displayName?: string }) =>
        m.modelId.toLowerCase() === lower,
    );
    if (exactIdMatch) {
      return { resolved: exactIdMatch.modelId, wasResolved: false, original: model };
    }

    const displayNameMatch = customModels.find(
      (m: { modelId: string; displayName?: string }) =>
        m.displayName?.toLowerCase() === lower,
    );
    if (displayNameMatch) {
      this.logger.warn(
        `[模型名解析] 发现别名污染："${model}" 是 displayName，已还原为真实 modelId="${displayNameMatch.modelId}"（provider=${config.platform}）`,
      );
      return {
        resolved: displayNameMatch.modelId,
        wasResolved: true,
        original: model,
      };
    }

    return { resolved: model, wasResolved: false, original: model };
  }

  /**
   * 从服务商模型目录中找同前缀的有效 code，用于报错时给用户定位建议
   */
  async suggestModelCodes(
    config: typeof apiConfigs.$inferSelect,
    attemptedModel: string,
    limit: number = 5,
  ): Promise<string[]> {
    try {
      const models = await this.aiCacheService.getModelsForConfig(config.id);
      if (models.length === 0) return [];

      const lower = attemptedModel.toLowerCase();
      const suggestions: string[] = [];

      const prefixMatches = models.filter((m: string) =>
        m.toLowerCase().startsWith(lower.slice(0, 4)),
      );
      suggestions.push(...prefixMatches.slice(0, limit));

      if (suggestions.length < limit) {
        const containsMatches = models.filter(
          (m: string) =>
            m.toLowerCase().includes(lower.slice(0, 3)) &&
            !suggestions.includes(m),
        );
        suggestions.push(...containsMatches.slice(0, limit - suggestions.length));
      }

      return suggestions.slice(0, limit);
    } catch {
      return [];
    }
  }

  /**
   * 通用回退调用框架
   * 按优先级尝试候选服务商，失败自动切换到下一个
   */
  async callWithFallback<T>(
    taskType: AiTaskType,
    caller: (
      config: typeof apiConfigs.$inferSelect,
      model: string,
    ) => Promise<T>,
    stageName: string = 'callWithFallback',
    refContext?: { refType?: string; refId?: string },
    forceProviderConfigId?: string,
    overrideModel?: string,
  ): Promise<UnifiedAiResult<T>> {
    const capability = this.aiCacheService.getCapabilityForTask(taskType);
    const allCandidates = await this.buildCandidateList(taskType);

    // 只有指定 provider 但未指定 model 时，才过滤到单一服务商
    // 同时指定 provider + model 时：保留完整备选链，把指定 (provider, model) 放首位
    const shouldKeepFullChain = Boolean(forceProviderConfigId && overrideModel);
    const candidates = forceProviderConfigId && !shouldKeepFullChain
      ? allCandidates.filter((c) => c.providerId === forceProviderConfigId)
      : allCandidates;

    if (forceProviderConfigId && candidates.length === 0 && !shouldKeepFullChain) {
      return {
        success: false,
        message: `指定的 providerConfigId=${forceProviderConfigId} 未找到可用模型配置`,
        result: null,
        providerConfigId: '',
        model: '',
        pointsCharged: 0,
        recordType: 'estimated',
      };
    }

    // ====== 当次模型覆盖：把 overrideModel 作为首位候选 ======
    // 覆盖模型不替换主模型，也不改变备选链；只是优先尝试一次，失败继续走原绑定顺序
    const overrideInCandidates = overrideModel
      ? candidates.find((c) => c.model === overrideModel)
      : null;

    let orderedCandidates = candidates;
      if (overrideModel && !overrideInCandidates) {
      orderedCandidates = [
        { providerId: forceProviderConfigId || '', model: overrideModel, priority: -1 },
        ...candidates,
      ];
    } else if (overrideModel && overrideInCandidates) {
      // 覆盖模型已在绑定候选里：移到首位
      orderedCandidates = [
        overrideInCandidates,
        ...candidates.filter((c) => c.model !== overrideModel),
      ];
    }

    // ====== 补全 providerId：只给模型名的候选按模型反查服务商 ======
    orderedCandidates = await Promise.all(
      orderedCandidates.map(async (c) =>
        c.providerId ? c : { ...c, providerId: await this.resolveProviderIdByModel(c.model) },
      ),
    );

    // ====== 前置过滤：跳过最近 6 小时内有未解决失败记录的模型 ======
    const skipChecks = await Promise.all(
      orderedCandidates.map((c) => this.errorsService.shouldSkipModel(taskType, c.model, 6)),
    );
    let filteredCandidates = orderedCandidates.filter((_c, i) => !skipChecks[i]);
    if (filteredCandidates.length === 0) {
      // 所有模型都被跳过：保底不跳过，保证至少有一个可试
      this.logger.warn(
        `[错误记忆规避] ${taskType} 的所有 ${candidates.length} 个候选模型都有近期失败记录，全部取消跳过以保证可用性`,
      );
      filteredCandidates = orderedCandidates;
    } else if (filteredCandidates.length < orderedCandidates.length) {
      const skipped = orderedCandidates
        .filter((_c, i) => skipChecks[i])
        .map((c) => c.model)
        .join(', ');
      this.logger.log(
        `[错误记忆规避] ${taskType} 跳过近期失败模型: ${skipped}，剩余 ${filteredCandidates.length} 个候选`,
      );
    }

    let lastError = '';
    let lastProvider = '';
    // 记录每个模型的失败以便最终汇总上报
    const failures: Array<{ providerName: string; model: string; errorMessage: string }> = [];

    for (let i = 0; i < filteredCandidates.length; i++) {
      const candidate = filteredCandidates[i];
      const validation = await this.validateCandidate(candidate, capability, taskType);
      if (!validation.valid || !validation.config) {
        const reason = validation.reason ?? '未知原因';
        this.logger.warn(
          `候选人 ${candidate.providerId}/${candidate.model} 验证失败: ${reason}`,
        );
        failures.push({
          providerName: candidate.providerId || 'unknown',
          model: candidate.model,
          errorMessage: reason,
        });
        if (lastProvider && i < filteredCandidates.length - 1) {
          const next = filteredCandidates[i + 1];
          this.writeFallbackLog(
            taskType,
            lastProvider,
            candidate.model,
            next.providerId,
            next.model,
            reason,
          );
        }
        lastError = reason;
        continue;
      }

      const config = validation.config;
      try {
        const { resolved: resolvedModel, wasResolved, original } =
          this.resolveModelCode(config, candidate.model);

        this.logger.log(
          `[${stageName}] 调用候选 ${i + 1}/${filteredCandidates.length}: ` +
            `provider=${config.platform} model=${resolvedModel}` +
            (wasResolved ? `（原别名=${original}）` : ''),
        );

        const result = await caller(config, resolvedModel);

        return {
          success: true,
          message: '调用成功',
          result,
          providerConfigId: config.id,
          model: resolvedModel,
          pointsCharged: 0,
          recordType: 'estimated',
        };
      } catch (error) {
        const { resolved: resolvedModel, wasResolved, original } =
          this.resolveModelCode(config, candidate.model);
        lastError = this.aiCacheService.getAxiosErrorMsg(error);
        lastProvider = config.platform;
        const contentSafety = this.isContentSafetyError(lastError);
        const unsupportedRatio = this.isUnsupportedAspectRatioError(lastError);

        const suggestions = await this.suggestModelCodes(config, resolvedModel, 5);
        const suggestionText = suggestions.length > 0
          ? `；同前缀候选：${suggestions.join(', ')}`
          : '';
        const aliasNote = wasResolved
          ? `（已由别名 "${original}" 解析为 "${resolvedModel}"）`
          : '';

        const enrichedMsg = `${lastError}${aliasNote}${suggestionText}`;

        this.logger.warn(
          `服务商 ${config.platform} 模型 ${resolvedModel} 调用失败: ${enrichedMsg}` +
            (contentSafety ? ' (内容安全拦截)' : ''),
        );

        // 失败也记录一条费用日志（status='failed'，points=0）
        void this.costLogService.record({
          taskType,
          capability,
          providerId: config.id,
          providerName: config.platform,
          model: resolvedModel,
          refType: refContext?.refType,
          refId: refContext?.refId,
          quantity: 0,
          points: 0,
          status: 'failed',
          errorMessage: lastError,
          recordType: 'estimated',
        }).catch((e) => this.logger.warn('费用日志记录失败', e));

        // 记录每个模型的失败到错误记忆库（fire-and-forget，不阻塞主流程）
        failures.push({
          providerName: config.platform,
          model: resolvedModel,
          errorMessage: enrichedMsg,
        });
        void this.errorsService.recordError({
          taskType,
          providerName: config.platform,
          modelName: resolvedModel,
          stage: stageName,
          errorCode: contentSafety ? 'content_safety' : undefined,
          errorMessage: lastError,
          errorType: 'ai_call_failure',
        });

        if (i < filteredCandidates.length - 1) {
          const next = filteredCandidates[i + 1];
          this.writeFallbackLog(
            taskType,
            config.platform,
            resolvedModel,
            next.providerId,
            next.model,
            lastError,
            contentSafety,
          );
          // 内容安全 / 比例不支持：跳过同一 provider 的后续候选，直接跳到下一个服务商
          if (contentSafety || unsupportedRatio) {
            const currentProviderId = candidate.providerId;
            const reason = contentSafety ? '内容安全拦截' : '比例不支持';
            while (
              i + 1 < filteredCandidates.length &&
              filteredCandidates[i + 1].providerId === currentProviderId
            ) {
              i += 1;
              this.logger.debug(
                `${reason}，跳过同一服务商 ${filteredCandidates[i].providerId} 的模型 ${filteredCandidates[i].model}`,
              );
            }
          }
        }
      }
    }

    const allFailed = [...failures];
    const detail = allFailed
      .map((f, idx) => `${idx + 1}. ${f.providerName}/${f.model}: ${f.errorMessage}`)
      .join('; ');

    throw new BadRequestException(
      `所有备选服务商均调用失败 (${taskType}): ${lastError}（共 ${allFailed.length} 个候选失败：${detail}）`,
    );
  }
}
