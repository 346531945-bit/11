/* eslint-disable @darraghor/nestjs-typed/injectable-should-be-provided */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@server/selfhosted/platform.module';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import { eq, desc, count, inArray, and, sql, type SQL } from 'drizzle-orm';
import {
  hookTests,
  hookTestSteps,
  hookVariants,
  products,
  scripts,
} from '@server/database/schema';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import { AiRouterService } from '../ai-service/ai-router.service';
import { OperationLogService } from '../operation-logs/operation-log.service';
import { VideoTasksService } from '../video-tasks/video-tasks.service';
import { MediaTransferService } from '@server/common/utils/media-transfer.service';
import type {
  HookTest,
  HookTestDetail,
  HookTestStep,
  HookVariant,
  CreateHookTestRequest,
  HookTestListQuery,
  ListResponse,
  HookTestStatus,
  HookTestStage,
  ScriptShot,
  MasterStructure,
  Localization,
  HookTestReferenceImage,
  HookTestRefCategory,
  AddHookTestRefImageRequest,
  UpdateHookTestRefImageRequest,
} from '@shared/api.interface';
import { MAX_HOOK_TEST_REF_IMAGES } from '@shared/api.interface';
import { MARKET_LANGUAGES, MARKET_NATIONALITIES, resolveMarket, DEFAULT_MARKET, type Market } from '@shared/api.interface';
import { extractPostgresErrorCode, PG_UNIQUE_VIOLATION } from '@server/common/utils/postgres-error';
import { extractUserIdFromProfile } from '@server/common/utils/user-profile';
import { parseSellingPoints } from '@server/common/schemas/jsonb-schemas';
import { HOOK_TESTS } from '@server/common/constants';
import { TaskSchedulerService } from '@server/common/scheduler/task-scheduler.service';
import type { ChatMessage, ChatContentPart } from '../ai-service/dto/ai-generation.dto';

type HookTestRow = typeof hookTests.$inferSelect;
type HookTestStepRow = typeof hookTestSteps.$inferSelect;
type HookVariantRow = typeof hookVariants.$inferSelect;
type ProductRow = typeof products.$inferSelect;

interface BrainstormHook {
  hookText: string;
  visualDescription: string;
  dialogue: string;
  attraction: string;
  riskPoint: string;
}

interface ScoredHook extends BrainstormHook {
  score: number;
  reasoning: string;
}

@Injectable()
export class HookTestsService implements OnModuleInit {
  private readonly logger = new Logger(HookTestsService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly unifiedAiService: UnifiedAiService,
    private readonly aiRouterService: AiRouterService,
    private readonly operationLogService: OperationLogService,
    private readonly videoTasksService: VideoTasksService,
    private readonly permissionService: PermissionService,
    private readonly mediaTransferService: MediaTransferService,
    private readonly taskScheduler: TaskSchedulerService,
  ) {}

  private async isAdmin(): Promise<boolean> {
    const permData = await this.permissionService.getUserPermissions({});
    if (!permData || !permData.roles || permData.roles.length === 0) return false;
    return permData.roles.includes('admin');
  }

  onModuleInit(): void {
    setTimeout(() => {
      void this.recoverRunningTests().catch((err: unknown) => {
        this.logger.error(
          '启动恢复任务列表查询失败',
          err instanceof Error ? err.stack : String(err),
        );
      });
    }, 8000);

    // 注册超时扫描任务
    this.taskScheduler.registerTask(
      'hook-tests-timeout-scan',
      HOOK_TESTS.TIMEOUT_SCAN_INTERVAL_MS,
      () => this.timeoutScan(),
    );
    this.logger.log(
      `[hook-tests 超时扫描] 已注册到调度器，间隔 ${HOOK_TESTS.TIMEOUT_SCAN_INTERVAL_MS / 1000 / 60} 分钟`,
    );
  }

  private async recoverRunningTests(): Promise<void> {
    const runningTests = await this.db
      .select({ id: hookTests.id, currentRound: hookTests.currentRound })
      .from(hookTests)
      .where(eq(hookTests.status, 'running'));

    for (const t of runningTests) {
      this.logger.log(`启动恢复：重试运行中的测试任务 ${t.id}`);
      void this.recoverRunningTest(t.id).catch((err: unknown) => {
        this.logger.error(
          `恢复任务失败 testId=${t.id}`,
          err instanceof Error ? err.stack : String(err),
        );
      });
    }
  }

  private async recoverRunningTest(testId: string): Promise<void> {
    const test = await this.getById(testId);
    if (!test || test.status !== 'running') return;

    const steps = await this.db
      .select()
      .from(hookTestSteps)
      .where(eq(hookTestSteps.hookTestId, testId))
      .orderBy(hookTestSteps.stepNo);

    const lastFailedStep = [...steps].reverse().find(
      (s) => s.status === 'failed',
    );
    const lastRunningStep = [...steps].reverse().find(
      (s) => s.status === 'running',
    );

    let restartStage: HookTestStage = 'understand';
    let restartStepNo = 0;

    if (lastFailedStep) {
      restartStage = lastFailedStep.stage as HookTestStage;
      restartStepNo = lastFailedStep.stepNo - 1;
    } else if (lastRunningStep) {
      restartStage = lastRunningStep.stage as HookTestStage;
      restartStepNo = lastRunningStep.stepNo - 1;
    } else if (steps.length > 0) {
      const lastStep = steps[steps.length - 1];
      restartStage = lastStep.stage as HookTestStage;
      restartStepNo = lastStep.stepNo;
    }

    await this.runAgentFromStage(testId, test.createdBy, restartStage, restartStepNo);
  }

  // ====== 超时扫描 ======

  /**
   * 扫描超时任务并自动处置：
   * - queued/running/revising 超过 TIMEOUT_HOURS 未更新 → failed
   * - awaiting_video_confirm 超过 AWAITING_CONFIRM_TIMEOUT_HOURS → cancelled（用户未确认）
   * 单次最多处理 HOOK_TESTS.TIMEOUT_SCAN_LIMIT 条
   */
  private async timeoutScan(): Promise<void> {
    try {
      const runningThreshold = new Date(
        Date.now() - HOOK_TESTS.TIMEOUT_HOURS * 60 * 60 * 1000,
      );
      const awaitingThreshold = new Date(
        Date.now() - HOOK_TESTS.AWAITING_CONFIRM_TIMEOUT_HOURS * 60 * 60 * 1000,
      );

      const rows = await this.db
        .select({
          id: hookTests.id,
          status: hookTests.status,
          errorMessage: hookTests.errorMessage,
        })
        .from(hookTests)
        .where(sql`(
            ${hookTests.status} IN ('queued', 'running', 'revising')
            AND ${hookTests.updatedAt} < ${runningThreshold.toISOString()}
          ) OR (
            ${hookTests.status} = 'awaiting_video_confirm'
            AND ${hookTests.updatedAt} < ${awaitingThreshold.toISOString()}
          )`)
        .limit(HOOK_TESTS.TIMEOUT_SCAN_LIMIT);

      if (rows.length === 0) return;

      let failedCount = 0;
      let cancelledCount = 0;
      for (const row of rows) {
        try {
          if (row.status === 'awaiting_video_confirm') {
            const updated = await this.db
              .update(hookTests)
              .set({
                status: 'cancelled',
                errorMessage:
                  (row.errorMessage ? row.errorMessage + '\n' : '') +
                  '用户未确认超时，任务自动取消（可重新创建）',
              })
              .where(sql`${hookTests.id} = ${row.id}
                AND ${hookTests.status} = 'awaiting_video_confirm'`)
              .returning({ id: hookTests.id });

            if (updated.length > 0) {
              cancelledCount += 1;
              this.logger.warn(
                `[超时扫描] hook_test 任务 ${row.id} 状态 awaiting_video_confirm → cancelled`,
              );
            }
          } else {
            const updated = await this.db
              .update(hookTests)
              .set({
                status: 'failed',
                errorMessage:
                  (row.errorMessage ? row.errorMessage + '\n' : '') +
                  '任务超时自动终止（可重新提交）',
              })
              .where(sql`${hookTests.id} = ${row.id}
                AND ${hookTests.status} IN ('queued', 'running', 'revising')`)
              .returning({ id: hookTests.id });

            if (updated.length > 0) {
              failedCount += 1;
              this.logger.warn(
                `[超时扫描] hook_test 任务 ${row.id} 状态 ${row.status} → failed`,
              );
            }
          }
        } catch (rowErr: unknown) {
          this.logger.warn(
            `[超时扫描] 更新 hook_test 失败 id=${row.id}`,
            rowErr instanceof Error ? rowErr.message : String(rowErr),
          );
        }
      }

      if (failedCount > 0 || cancelledCount > 0) {
        this.logger.log(
          `[超时扫描] 本次处理 ${rows.length} 条，标记失败 ${failedCount} 条，取消 ${cancelledCount} 条`,
        );
      }
    } catch (error: unknown) {
      this.logger.error(
        '[超时扫描] hook_test 超时扫描执行失败',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // ====== 创建任务 ======

  async create(
    dto: CreateHookTestRequest,
    userId: string,
  ): Promise<{ id: string; status: HookTestStatus }> {
    const product = await this.getProductByCode(dto.productCode);
    if (!product) {
      throw new BadRequestException(`产品不存在: ${dto.productCode}`);
    }

    const rows = await this.db
      .insert(hookTests)
      .values({
        productCode: dto.productCode,
        productName: product.name,
        market: dto.market,
        hookType: dto.hookType,
        variantsCount: dto.variantsCount ?? 3,
        clipDuration: dto.clipDuration ? `${dto.clipDuration}s` : '3s',
        autoGenerateImage: dto.autoGenerateImage ?? true,
        autoGenerateVideo: dto.autoGenerateVideo ?? false,
        status: 'running',
        errorMessage: '',
        createdBy: userId,
        updatedBy: userId,
      })
      .returning({ id: hookTests.id, status: hookTests.status });

    const testId = rows[0]?.id;
    if (!testId) {
      throw new BadRequestException('创建测试任务失败');
    }

    void this.operationLogService.create({
      module: '开头脚本测试',
      action: '创建任务',
      targetType: 'hook_test',
      targetCode: testId,
      targetName: product.name,
      detail: `开头类型: ${dto.hookType}, 变体数: ${dto.variantsCount ?? 3}`,
      status: 'success',
      operatorId: userId,
    });

    // Fire-and-forget Agent 工作流
    void this.runAgent(testId, userId).catch((err: unknown) => {
      this.logger.error(
        `Agent 工作流异常 (testId=${testId})`,
        err instanceof Error ? err.stack : String(err),
      );
    });

    return {
      id: testId,
      status: rows[0].status as HookTestStatus,
    };
  }

  // ====== 删除 ======

  async remove(id: string, userId: string): Promise<{ success: true }> {
    const isAdmin = await this.isAdmin();
    const whereConditions = [eq(hookTests.id, id)];
    if (!isAdmin) {
      whereConditions.push(sql`(${hookTests.createdBy}).user_id = ${userId}`);
    }
    const rows = await this.db
      .select({
        id: hookTests.id,
        productName: hookTests.productName,
        hookType: hookTests.hookType,
        status: hookTests.status,
      })
      .from(hookTests)
      .where(and(...whereConditions))
      .limit(1);

    if (rows.length === 0) {
      const exists = await this.db
        .select({ id: hookTests.id })
        .from(hookTests)
        .where(eq(hookTests.id, id))
        .limit(1);
      if (exists.length === 0) throw new NotFoundException('Hook 测试任务不存在');
      throw new ForbiddenException('无权删除该 Hook 测试任务');
    }

    const record = rows[0];
    const runningStatuses = [
      'queued',
      'running',
      'awaiting_video_confirm',
      'video_generating',
      'reviewing',
      'revising',
    ];
    if (runningStatuses.includes(record.status)) {
      throw new ConflictException('任务进行中，无法删除');
    }

    const deleted = await this.db
      .delete(hookTests)
      .where(eq(hookTests.id, id))
      .returning({ id: hookTests.id });

    if (deleted.length === 0) {
      throw new NotFoundException('Hook 测试任务不存在');
    }

    void this.operationLogService.create({
      module: '开头脚本测试',
      action: '删除',
      targetType: 'Hook测试任务',
      targetCode: record.id,
      targetName: `${record.productName}+${record.hookType}`,
      detail: '删除开头脚本测试任务',
      status: 'success',
      operatorId: userId,
    });

    return { success: true };
  }

  // ====== 列表 ======

  async list(
    query: HookTestListQuery,
    userId: string,
  ): Promise<ListResponse<HookTest>> {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 20, 100);

    // createdBy 为 varchar(JSON 字符串)，原 `(col).user_id` 写法在 varchar 上非法导致 500；
    // 改为按 JSON 提取，非 JSON 时退回整串比较。
    const conditions = [
      sql`coalesce(nullif((${hookTests.createdBy})::jsonb ->> 'user_id', ''), ${hookTests.createdBy}) = ${userId}`,
    ];
    if (query.status) conditions.push(eq(hookTests.status, query.status));
    if (query.productCode) {
      conditions.push(eq(hookTests.productCode, query.productCode));
    }
    const where = and(...conditions);

    const [rows, totalResult] = await Promise.all([
      this.db
        .select()
        .from(hookTests)
        .where(where)
        .orderBy(desc(hookTests.createdAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db
        .select({ count: count() })
        .from(hookTests)
        .where(where),
    ]);

    return {
      items: rows.map((r) => this.toHookTest(r)),
      total: Number(totalResult[0]?.count ?? 0),
    };
  }

  // ====== 详情 ======

  async getDetail(id: string, userId: string): Promise<HookTestDetail> {
    const testRow = await this.getById(id);
    if (!testRow) {
      throw new NotFoundException('测试任务不存在');
    }
    const createdByUserId = extractUserIdFromProfile(testRow.createdBy);
    if (createdByUserId !== userId) {
      throw new ForbiddenException('无权访问该测试任务');
    }

    const [stepRows, variantRows] = await Promise.all([
      this.db
        .select()
        .from(hookTestSteps)
        .where(eq(hookTestSteps.hookTestId, id))
        .orderBy(hookTestSteps.stepNo),
      this.db
        .select()
        .from(hookVariants)
        .where(eq(hookVariants.hookTestId, id))
        .orderBy(hookVariants.rank),
    ]);

    return {
      ...this.toHookTest(testRow),
      steps: stepRows.map((r) => this.toHookTestStep(r)),
      variants: variantRows.map((r) => this.toHookVariant(r)),
    };
  }

  // ====== 人工确认视频 ======

  async confirmVideo(
    id: string,
    variantIds: string[],
    userId: string,
  ): Promise<{ success: boolean }> {
    const test = await this.getById(id);
    if (!test) {
      throw new NotFoundException('测试任务不存在');
    }
    const createdByUserId = extractUserIdFromProfile(test.createdBy);
    if (createdByUserId !== userId) {
      throw new ForbiddenException('无权操作该测试任务');
    }

    const variants = await this.db
      .select()
      .from(hookVariants)
      .where(
        and(
          eq(hookVariants.hookTestId, id),
          inArray(hookVariants.id, variantIds),
        ),
      );

    if (variants.length === 0) {
      throw new BadRequestException('未找到匹配的变体');
    }

    // 防重复提交：已经是 video_generating 状态或已有 videoTaskId 则直接返回
    if (test.status === 'video_generating') {
      return { success: true };
    }
    const hasGeneratingVariant = variants.some(
      (v: HookVariantRow) => v.videoTaskId && v.videoTaskId.trim().length > 0,
    );
    if (hasGeneratingVariant) {
      return { success: true };
    }

    // 更新主任务状态
    await this.db
      .update(hookTests)
      .set({ status: 'video_generating', updatedBy: userId })
      .where(eq(hookTests.id, id));

    // 对每个变体异步触发视频生成
    for (const variant of variants) {
      void this.triggerVideoGeneration(id, variant.id, userId).catch(
        (err: unknown) => {
          this.logger.error(
            `触发视频生成失败 variantId=${variant.id}`,
            err instanceof Error ? err.stack : String(err),
          );
        },
      );
    }

    return { success: true };
  }

  // ====== 重试某一步 ======

  async retryStep(
    id: string,
    stepId: string,
    userId: string,
  ): Promise<{ success: boolean }> {
    const test = await this.getById(id);
    if (!test) {
      throw new NotFoundException('测试任务不存在');
    }
    const createdByUserId = extractUserIdFromProfile(test.createdBy);
    if (createdByUserId !== userId) {
      throw new ForbiddenException('无权操作该测试任务');
    }

    const step = await this.db
      .select()
      .from(hookTestSteps)
      .where(
        and(eq(hookTestSteps.id, stepId), eq(hookTestSteps.hookTestId, id)),
      )
      .limit(1);

    if (step.length === 0) {
      throw new NotFoundException('步骤不存在');
    }

    // 重置任务状态为 running，从该步重新执行
    await this.db
      .update(hookTests)
      .set({ status: 'running', updatedBy: userId })
      .where(eq(hookTests.id, id));

    // 异步重跑（从失败步的 stage 开始，stepNo 从失败步的前一位继续）
    const stage = step[0].stage as HookTestStage;
    void this.runAgentFromStage(id, userId, stage, step[0].stepNo - 1).catch(
      (err: unknown) => {
        this.logger.error(
          `重试运行失败 testId=${id} stepId=${stepId}`,
          err instanceof Error ? err.stack : String(err),
        );
      },
    );

    return { success: true };
  }

  // ====== 保存为脚本 ======

  async saveAsScript(
    id: string,
    variantId: string,
    scriptCode: string,
    scriptName: string,
    userId: string,
  ): Promise<{ scriptId: string }> {
    const test = await this.getById(id);
    if (!test) {
      throw new NotFoundException('测试任务不存在');
    }
    const createdByUserId = extractUserIdFromProfile(test.createdBy);
    if (createdByUserId !== userId) {
      throw new ForbiddenException('无权操作该测试任务');
    }

    const variantRows = await this.db
      .select()
      .from(hookVariants)
      .where(
        and(eq(hookVariants.id, variantId), eq(hookVariants.hookTestId, id)),
      )
      .limit(1);

    if (variantRows.length === 0) {
      throw new NotFoundException('变体不存在');
    }
    const variant = variantRows[0];

    const product = await this.getProductByCode(test.productCode);

    const shot: ScriptShot = {
      shotNo: '1',
      duration: `${test.clipDuration}s`,
      shotType: 'hook',
      shotAngle: '特写+中景',
      transition: '硬切',
      description: variant.visualDescription,
      dialogueOriginal: variant.dialogue,
      dialogueChinese: variant.dialogue,
      subtitle: variant.hookText,
      imageUrl: variant.imageUrl,
      imageModel: variant.imageModel,
    };

    const masterStructure: MasterStructure = {
      hookType: test.hookType,
      overallStructure: '痛点开场→产品展示→效果对比→行动号召',
      shotCount: '1+',
      lensLanguage: '特写+中景',
      transitionStyle: '硬切',
      bgmStyle: '节奏感强',
    };

    const localization: Localization = {
      narrationLanguage: MARKET_LANGUAGES[test.market as Market] ?? MARKET_LANGUAGES[DEFAULT_MARKET],
      subtitleLanguage: MARKET_LANGUAGES[test.market as Market] ?? MARKET_LANGUAGES[DEFAULT_MARKET],
      nationality: MARKET_NATIONALITIES[test.market as Market] ?? MARKET_NATIONALITIES[DEFAULT_MARKET],
      characterSetting: '真实用户视角',
      sceneStyle: '生活化场景',
      voiceTimbre: '自然亲切',
      subtitleStyle: '白底黑字',
      speechRate: '正常',
      highlights: [],
    };

    let rows: { id: string }[];
    try {
      rows = await this.db
        .insert(scripts)
        .values({
          code: scriptCode,
          source: 'ai',
          category: product?.category ?? 'uncategorized',
          market: test.market,
          duration: `${test.clipDuration}s`,
          hookType: test.hookType,
          quality: '普通',
          // MasterStructure → jsonb 列写入：drizzle jsonb 接受 Record<string, unknown>，
          // interface 结构兼容但 TS 类型不互通
          masterStructure: masterStructure as unknown as Record<string, unknown>,
          // Localization → jsonb 列写入：同上
          localization: localization as unknown as Record<string, unknown>,
          beforeAfter: '',
          // ScriptShot[] → jsonb 列写入：结构兼容 TS 类型不互通
          shots: [shot] as unknown as Record<string, unknown>[],
          fullNarration: variant.dialogue,
          negativePrompts: [] as string[],
          relatedProductCode: test.productCode,
          referenceVideo: '',
          referenceVideoUrl: '',
          characterName: '',
          title: variant.hookText || '',
          description: `${test.hookType}开头脚本：${variant.hookText || ''}`,
          callToAction: '',
          stickerConfig: {},
          publishTitle: '',
          publishCaption: '',
          publishGenError: '',
          createdBy: userId,
          updatedBy: userId,
        })
        .returning({ id: scripts.id });
    } catch (error) {
      if (extractPostgresErrorCode(error) === PG_UNIQUE_VIOLATION) {
        throw new ConflictException('脚本编号已存在');
      }
      throw error;
    }

    const newScriptId = rows[0]?.id;
    if (!newScriptId) {
      throw new BadRequestException('保存脚本失败');
    }

    void this.operationLogService.create({
      module: '开头脚本测试',
      action: '保存为脚本',
      targetType: 'script',
      targetCode: scriptCode,
      targetName: scriptName,
      detail: `从开头测试 ${id} 变体 ${variantId} 保存为脚本`,
      status: 'success',
      operatorId: userId,
    });

    return { scriptId: newScriptId };
  }

  // ====== Agent 主流程 ======

  private async runAgent(testId: string, userId: string): Promise<void> {
    await this.runAgentFromStage(testId, userId, 'understand', 0);
  }

  private async runAgentFromStage(
    testId: string,
    userId: string,
    startStage: HookTestStage,
    startStepNo: number,
  ): Promise<void> {
    let stepNo = startStepNo;
    const maxRounds = 3;

    try {
      // 读取产品数据（始终需要）
      const test = await this.getById(testId);
      if (!test) {
        throw new NotFoundException(`测试任务不存在: ${testId}`);
      }

      const product = await this.getProductByCode(test.productCode);
      if (!product) {
        throw new NotFoundException(`产品不存在: ${test.productCode}`);
      }

      // 1. understand 阶段
      if (this.isStageBeforeOrEqual(startStage, 'understand')) {
        stepNo += 1;
        const result = await this.stepUnderstand(
          testId,
          stepNo,
          product,
          test,
          userId,
        );
        if (!result.success) {
          await this.failTest(testId, result.errorMessage, userId);
          return;
        }
      }

      // 2. brainwriting 阶段
      let brainstormedHooks: BrainstormHook[] = [];
      if (this.isStageBeforeOrEqual(startStage, 'brainwriting')) {
        stepNo += 1;
        const result = await this.stepBrainwriting(
          testId,
          stepNo,
          product,
          test,
          userId,
        );
        if (!result.success || !result.hooks) {
          await this.failTest(testId, result.errorMessage, userId);
          return;
        }
        brainstormedHooks = result.hooks;
      }

      // 如果是从后面阶段恢复，从数据库读取已有的变体
      if (this.isStageAfter(startStage, 'brainwriting')) {
        const existingVariants = await this.db
          .select()
          .from(hookVariants)
          .where(eq(hookVariants.hookTestId, testId))
          .orderBy(hookVariants.rank);
        brainstormedHooks = existingVariants.map((v) => ({
          hookText: v.hookText,
          visualDescription: v.visualDescription,
          dialogue: v.dialogue,
          attraction: v.reasoning,
          riskPoint: v.issues,
        }));
      }

      // 3. scoring 阶段
      let scoredHooks: ScoredHook[] = [];
      if (this.isStageBeforeOrEqual(startStage, 'scoring')) {
        stepNo += 1;
        const result = await this.stepScoring(
          testId,
          stepNo,
          brainstormedHooks,
          test,
          userId,
        );
        if (!result.success || !result.scored) {
          await this.failTest(testId, result.errorMessage, userId);
          return;
        }
        scoredHooks = result.scored;

        // 写入 hook_variants 表
        await this.db.insert(hookVariants).values(
          scoredHooks.map((h, idx) => ({
            hookTestId: testId,
            rank: idx + 1,
            hookText: h.hookText,
            visualDescription: h.visualDescription,
            dialogue: h.dialogue,
            score: h.score,
            reasoning: h.reasoning,
            imageUrl: '',
            imageModel: '',
            videoUrl: '',
            issues: h.riskPoint,
            createdBy: userId,
            updatedBy: userId,
          })),
        );
      }

      // 如果从 scoring 之后恢复，从 DB 读 variants
      if (this.isStageAfter(startStage, 'scoring')) {
        const existingVariants = await this.db
          .select()
          .from(hookVariants)
          .where(eq(hookVariants.hookTestId, testId))
          .orderBy(hookVariants.rank);
        scoredHooks = existingVariants.map((v) => ({
          hookText: v.hookText,
          visualDescription: v.visualDescription,
          dialogue: v.dialogue,
          attraction: v.reasoning,
          riskPoint: v.issues,
          score: v.score,
          reasoning: v.reasoning,
        }));
      }

      // 4. image_generation 阶段（对 top 2-3 个高分开头）
      if (this.isStageBeforeOrEqual(startStage, 'image_generation')) {
        if (test.autoGenerateImage) {
          stepNo += 1;
          const topCount = Math.min(3, scoredHooks.length);
          const topHooks = scoredHooks.slice(0, topCount);
          const result = await this.stepImageGeneration(
            testId,
            stepNo,
            topHooks,
            product,
            userId,
          );
          if (!result.success) {
            const refImages = product.refImages as string[];
            const fallbackImage = refImages?.[0] || refImages?.[3] || '';
            const allVariants = await this.db
              .select()
              .from(hookVariants)
              .where(eq(hookVariants.hookTestId, testId))
              .orderBy(hookVariants.rank)
              .limit(topCount);
            for (const v of allVariants) {
              await this.db
                .update(hookVariants)
                .set({
                  imageUrl: fallbackImage,
                  imageModel: 'product_main_image (fallback)',
                  issues: `图片生成失败：${result.errorMessage}，已使用产品主图作为兜底展示`,
                  updatedBy: userId,
                })
                .where(eq(hookVariants.id, v.id));
            }
          } else {
            for (let i = 0; i < topHooks.length; i++) {
              const imgResult = result.images?.[i];
              if (imgResult) {
                const allVariants = await this.db
                  .select()
                  .from(hookVariants)
                  .where(eq(hookVariants.hookTestId, testId))
                  .orderBy(hookVariants.rank)
                  .limit(topCount);
                if (allVariants[i]) {
                  // P0 外链转存：AI 返回的是外部 URL 时先转存到平台永久存储
                  let finalImageUrl: string = imgResult.url;
                  if (this.mediaTransferService.isExternalUrl(finalImageUrl)) {
                    const transferResult = await this.mediaTransferService.transferExternalImage(
                      finalImageUrl,
                      `hook_${testId}_variant${i + 1}`,
                    );
                    if (transferResult?.downloadUrl) {
                      finalImageUrl = transferResult.downloadUrl;
                    } else {
                      this.logger.warn(
                        `[Hook变体图外链转存失败，保留原URL] testId=${testId} variant=${i + 1}`,
                      );
                    }
                  }
                  await this.db
                    .update(hookVariants)
                    .set({
                      imageUrl: finalImageUrl,
                      imageModel: imgResult.model,
                      updatedBy: userId,
                    })
                    .where(eq(hookVariants.id, allVariants[i].id));
                }
              }
            }
          }
        }
      }

      // 5. image_review 阶段（视觉一致性检查）
      if (this.isStageBeforeOrEqual(startStage, 'image_review')) {
        if (test.autoGenerateImage) {
          stepNo += 1;
          const topVariants = await this.db
            .select()
            .from(hookVariants)
            .where(eq(hookVariants.hookTestId, testId))
            .orderBy(hookVariants.rank)
            .limit(3);

          if (topVariants.length > 0 && topVariants[0].imageUrl) {
            const hasFallback = topVariants.some((v) => v.imageModel?.includes('fallback'));
            if (hasFallback) {
              stepNo += 1;
              const stepId = await this.createStep(testId, stepNo, 'image_review', userId);
              await this.updateStepSuccess(
                stepId,
                '',
                'skipped',
                '',
                '图片使用产品主图兜底，跳过一致性检查',
                0,
                userId,
              );
            } else {
              const result = await this.stepImageReview(
                testId,
                stepNo,
                topVariants.map((v) => ({
                  id: v.id,
                  imageUrl: v.imageUrl,
                  visualDescription: v.visualDescription,
                })),
                product,
                userId,
              );
              if (!result.success) {
                const stepRow = await this.db
                  .select()
                  .from(hookTestSteps)
                  .where(and(
                    eq(hookTestSteps.hookTestId, testId),
                    eq(hookTestSteps.stage, 'image_review'),
                  ))
                  .orderBy(hookTestSteps.stepNo)
                  .limit(1);
                if (stepRow[0]) {
                  await this.db
                    .update(hookTestSteps)
                    .set({ errorMessage: result.errorMessage, updatedBy: userId })
                    .where(eq(hookTestSteps.id, stepRow[0].id));
                }
              }

              if (result.issuesByVariant) {
                for (const [variantId, issues] of Object.entries(result.issuesByVariant)) {
                  await this.db
                    .update(hookVariants)
                    .set({ issues, updatedBy: userId })
                    .where(eq(hookVariants.id, variantId));
                }
              }
            }
          }
        }
      }

      // 6. refine 阶段（如有问题，修正后重试图片，最多 1 次）
      if (startStage === 'refine') {
        stepNo += 1;
        const result = await this.stepRefine(
          testId,
          stepNo,
          product,
          userId,
          maxRounds,
        );
        if (!result.success) {
          await this.failTest(testId, result.errorMessage, userId);
          return;
        }
      }

      // 完成状态判断
      const finalStatus: HookTestStatus = test.autoGenerateVideo
        ? 'succeeded'
        : 'awaiting_video_confirm';

      await this.db
        .update(hookTests)
        .set({ status: finalStatus, updatedBy: userId })
        .where(eq(hookTests.id, testId));

      void this.operationLogService.create({
        module: '开头脚本测试',
        action: 'Agent完成',
        targetType: 'hook_test',
        targetCode: testId,
        targetName: test.productName,
        detail: `Agent 工作流完成，状态: ${finalStatus}`,
        status: 'success',
        operatorId: userId,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `Agent 工作流异常 testId=${testId}`,
        err instanceof Error ? err.stack : String(err),
      );
      await this.failTest(testId, message, userId);
    }
  }

  // ====== 各阶段实现 ======

  private async stepUnderstand(
    testId: string,
    stepNo: number,
    product: ProductRow,
    test: HookTestRow,
    userId: string,
  ): Promise<{ success: boolean; errorMessage?: string }> {
    const stepId = await this.createStep(testId, stepNo, 'understand', userId);
    const startTime = Date.now();

    const prompt = this.buildUnderstandPrompt(product, test);
    const messages: ChatMessage[] = [
      { role: 'system', content: '你是一名专业的跨境电商短视频脚本策划师，擅长设计吸引人的开头3秒钩子。' },
      { role: 'user', content: prompt },
    ];

    try {
      const result = await this.unifiedAiService.callChat('text_hook_understand', messages, {
        temperature: 0.7,
        refType: 'hook_test',
        refId: testId,
      });

      const latency = Date.now() - startTime;
      await this.updateStepSuccess(
        stepId,
        result.providerConfigId ?? '',
        result.model ?? '',
        prompt,
        result.result?.text ?? '',
        latency,
        userId,
      );

      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const latency = Date.now() - startTime;
      await this.updateStepFailed(stepId, prompt, message, latency, userId);
      return { success: false, errorMessage: message };
    }
  }

  private async stepBrainwriting(
    testId: string,
    stepNo: number,
    product: ProductRow,
    test: HookTestRow,
    userId: string,
  ): Promise<{ success: boolean; hooks?: BrainstormHook[]; errorMessage?: string }> {
    const stepId = await this.createStep(testId, stepNo, 'brainwriting', userId);
    const startTime = Date.now();

    const prompt = this.buildBrainwritingPrompt(product, test);
    const messages: ChatMessage[] = [
      { role: 'system', content: '你是一名专业的跨境电商短视频脚本策划师，擅长设计吸引人的开头3秒钩子。请严格按照 JSON 格式返回结果。' },
      { role: 'user', content: prompt },
    ];

    try {
      const result = await this.unifiedAiService.callChat('text_hook_brainwriting', messages, {
        temperature: 0.85,
        refType: 'hook_test',
        refId: testId,
      });

      const responseText = result.result?.text ?? '';
      const hooks = this.parseHookJson<BrainstormHook[]>(responseText, 'hooks');

      if (!hooks || hooks.length === 0) {
        const message = '解析开头脚本失败，AI 返回格式不正确';
        const latency = Date.now() - startTime;
        await this.updateStepFailed(stepId, prompt, message, latency, userId);
        return { success: false, errorMessage: message };
      }

      const latency = Date.now() - startTime;
      await this.updateStepSuccess(
        stepId,
        result.providerConfigId ?? '',
        result.model ?? '',
        prompt,
        responseText,
        latency,
        userId,
      );

      return { success: true, hooks };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const latency = Date.now() - startTime;
      await this.updateStepFailed(stepId, prompt, message, latency, userId);
      return { success: false, errorMessage: message };
    }
  }

  private async stepScoring(
    testId: string,
    stepNo: number,
    hooks: BrainstormHook[],
    test: HookTestRow,
    userId: string,
  ): Promise<{ success: boolean; scored?: ScoredHook[]; errorMessage?: string }> {
    const stepId = await this.createStep(testId, stepNo, 'scoring', userId);
    const startTime = Date.now();

    const prompt = this.buildScoringPrompt(hooks);
    const messages: ChatMessage[] = [
      { role: 'system', content: '你是一名资深的短视频运营专家，擅长评估短视频开头的吸引力和转化潜力。请严格按照 JSON 格式返回评分结果。' },
      { role: 'user', content: prompt },
    ];

    try {
      const result = await this.unifiedAiService.callChat('text_hook_scoring', messages, {
        temperature: 0.3,
        refType: 'hook_test',
        refId: testId,
      });

      const responseText = result.result?.text ?? '';
      const scored = this.parseHookJson<ScoredHook[]>(responseText, 'scoredHooks');

      if (!scored || scored.length === 0) {
        const message = '解析评分结果失败，AI 返回格式不正确';
        const latency = Date.now() - startTime;
        await this.updateStepFailed(stepId, prompt, message, latency, userId);
        return { success: false, errorMessage: message };
      }

      // 按分数降序排序
      scored.sort((a, b) => b.score - a.score);

      const latency = Date.now() - startTime;
      const avgScore = Math.round(
        scored.reduce((sum: number, h: ScoredHook) => sum + h.score, 0) / scored.length,
      );

      await this.updateStepSuccess(
        stepId,
        result.providerConfigId ?? '',
        result.model ?? '',
        prompt,
        responseText,
        latency,
        userId,
        avgScore,
      );

      // 更新 finalScores
      await this.db
        .update(hookTests)
        .set({
          finalScores: Object.fromEntries(
            scored.map((h: ScoredHook, i: number) => [`variant_${i + 1}`, h.score]),
          ) as Record<string, unknown>,
        })
        .where(eq(hookTests.id, testId));

      return { success: true, scored };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const latency = Date.now() - startTime;
      await this.updateStepFailed(stepId, prompt, message, latency, userId);
      return { success: false, errorMessage: message };
    }
  }

  private async stepImageGeneration(
    testId: string,
    stepNo: number,
    topHooks: ScoredHook[],
    product: ProductRow,
    userId: string,
  ): Promise<{
    success: boolean;
    images?: Array<{ url: string; model: string }>;
    errorMessage?: string;
  }> {
    const stepId = await this.createStep(testId, stepNo, 'image_generation', userId);
    const startTime = Date.now();

    const refImages = product.refImages as string[];
    const refImageList = this.getRefImageUrls(refImages);

    try {
      const imageResults: Array<{ url: string; model: string }> = [];

      for (const hook of topHooks) {
        const imagePrompt = this.buildImagePrompt(hook, product, refImageList);
        const result = await this.unifiedAiService.callImageGeneration(
          'image_hook_test',
          imagePrompt,
          {
            size: '1024x1792',
            n: 1,
            productCode: product.code,
            refType: 'hook_test',
            refId: testId,
            referenceImages: refImageList.length > 0 ? refImageList : undefined,
          },
        );

        if (result.result?.url) {
          imageResults.push({
            url: result.result.url,
            model: result.model ?? '',
          });
        }
      }

      if (imageResults.length === 0) {
        const message = '图片生成失败，所有变体均未生成图片';
        const latency = Date.now() - startTime;
        await this.updateStepFailed(stepId, '', message, latency, userId);
        return { success: false, errorMessage: message };
      }

      const latency = Date.now() - startTime;
      const providerInfo = imageResults[0].model;
      await this.updateStepSuccess(
        stepId,
        '',
        providerInfo,
        '',
        `成功生成 ${imageResults.length} 张图片`,
        latency,
        userId,
      );

      return { success: true, images: imageResults };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const latency = Date.now() - startTime;
      await this.updateStepFailed(stepId, '', message, latency, userId);
      return { success: false, errorMessage: message };
    }
  }

  private async stepImageReview(
    testId: string,
    stepNo: number,
    variants: Array<{ id: string; imageUrl: string; visualDescription: string }>,
    product: ProductRow,
    userId: string,
  ): Promise<{
    success: boolean;
    issuesByVariant?: Record<string, string>;
    errorMessage?: string;
  }> {
    const stepId = await this.createStep(testId, stepNo, 'image_review', userId);
    const startTime = Date.now();

    const refImages = product.refImages as string[];
    const refImageList = this.getRefImageUrls(refImages);

    try {
      const issuesByVariant: Record<string, string> = {};

      for (const variant of variants) {
        const prompt = this.buildImageReviewPrompt(variant.visualDescription, product.name);

        // 使用 vision 能力（product_extract 任务类型走 vision）
        const rawImageUrls = [variant.imageUrl, ...refImageList].filter(Boolean);
        // 预处理所有图片 URL，确保外部 AI 视觉模型可访问
        const imageUrls = await Promise.all(
          rawImageUrls.map((url: string) =>
            this.unifiedAiService.prepareImageUrl(url),
          ),
        );
        const content: ChatContentPart[] = [
          { type: 'text', text: prompt },
        ];
        for (const url of imageUrls) {
          content.push({
            type: 'image_url',
            image_url: { url, detail: 'low' },
          });
        }

        const messages: ChatMessage[] = [
          {
            role: 'user',
            content,
          },
        ];

        const result = await this.unifiedAiService.callChat(
          'vision_hook_image_review',
          messages,
          { temperature: 0.3, refType: 'hook_test', refId: testId },
        );

        const reviewText = result.result?.text ?? '';
        issuesByVariant[variant.id] = reviewText;
      }

      const latency = Date.now() - startTime;
      await this.updateStepSuccess(
        stepId,
        '',
        'vision-model',
        '',
        JSON.stringify(issuesByVariant),
        latency,
        userId,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const latency = Date.now() - startTime;
      await this.updateStepFailed(stepId, '', message, latency, userId);
      return { success: false, errorMessage: message };
    }
  }

  private async stepRefine(
    _testId: string,
    _stepNo: number,
    _product: ProductRow,
    _userId: string,
    _maxRounds: number,
  ): Promise<{ success: boolean; errorMessage?: string }> {
    // Refine 阶段：根据 image_review 结果决定是否需要重新生成图片
    // 本次实现默认为通过（冒烟测试场景），后续可扩展为根据问题严重程度决定重试
    return { success: true };
  }

  // ====== 视频生成 ======

  private async triggerVideoGeneration(
    testId: string,
    variantId: string,
    userId: string,
  ): Promise<void> {
    const [variantRows, testRows] = await Promise.all([
      this.db
        .select()
        .from(hookVariants)
        .where(eq(hookVariants.id, variantId))
        .limit(1),
      this.db
        .select()
        .from(hookTests)
        .where(eq(hookTests.id, testId))
        .limit(1),
    ]);

    if (variantRows.length === 0 || testRows.length === 0) return;
    const variant = variantRows[0];
    const test = testRows[0];

    try {
      // 通过 VideoTasksService 走标准创建流程，确保本地 video_tasks 表有记录
      // 状态刷新、重试、取消等复用 VideoTasksService 的标准逻辑
      const product = await this.getProductByCode(test.productCode);
      if (!product) {
        throw new BadRequestException(`产品不存在: ${test.productCode}`);
      }

      const route = this.aiRouterService.getTaskRoute('hook_test_video_generation');
      const model = route.defaultModel;

      const durationNum = Number(test.clipDuration);
      if (Number.isNaN(durationNum) || !Number.isInteger(durationNum) || durationNum < 0 || durationNum > 30) {
        throw new BadRequestException('时长需为 0-30 之间的整数');
      }

      const videoTask = await this.videoTasksService.create(
        {
          productId: product.id,
          source: 'hook_test',
          aiTaskType: 'hook_test_video_generation',
          model,
          duration: `${durationNum}s`,
          resolution: '720p',
          aspectRatio: '9:16',
          prompt: variant.visualDescription,
          referenceImages: variant.imageUrl ? [variant.imageUrl] : [],
          market: resolveMarket(test.market),
        },
        userId,
      );

      // 把本地 video_task.id 存到 hook_variants.videoTaskId
      await this.db
        .update(hookVariants)
        .set({ videoTaskId: videoTask.id, updatedBy: userId })
        .where(eq(hookVariants.id, variantId));

      void this.operationLogService.create({
        module: '开头脚本测试',
        action: '生成视频',
        targetType: 'hook_variant',
        targetCode: variantId,
        targetName: `排名 ${variant.rank}`,
        detail: `创建视频任务: ${videoTask.taskNo}`,
        status: 'success',
        operatorId: userId,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `视频生成提交失败 variantId=${variantId}`,
        message,
      );
    }
  }

  // ====== Prompt 构建 ======

  private buildUnderstandPrompt(
    product: ProductRow,
    test: HookTestRow,
  ): string {
    const sellingPoints = parseSellingPoints(product.sellingPoints);
    const refImages = product.refImages as string[];

    return `请分析以下产品信息，明确短视频开头脚本的测试目标和约束条件：

【产品信息】
- 产品名称: ${product.name}
- 产品编码: ${product.code}
- 类目: ${product.category}
- 目标市场: ${test.market}
- 目标人群: ${product.targetAudience}
- 材质: ${product.material}
- 尺码规格: ${product.sizeSpec}
- 核心卖点:
${sellingPoints.map((p: string) => `  - ${p}`).join('\n')}
- 用户痛点: ${product.painPoints}
- 独特卖点: ${product.uniqueSellingPoint}
- 负面约束: ${product.negativeConstraints}

【测试要求】
- 开头类型: ${test.hookType}
- 变体数量: ${test.variantsCount}
- 视频时长: ${test.clipDuration}

请输出：
1. 测试目标（一句话概括）
2. 目标受众画像
3. 核心传播信息点
4. 语言风格要求（根据市场调整）
5. 必须遵守的合规约束

请用清晰的分点格式回答。`;
  }

  private buildBrainwritingPrompt(
    product: ProductRow,
    test: HookTestRow,
  ): string {
    const sellingPoints = parseSellingPoints(product.sellingPoints);
    const marketLang = MARKET_LANGUAGES[resolveMarket(test.market)];

    return `请为以下产品设计 ${test.variantsCount} 个不同的 ${test.hookType} 类型短视频开头（前3秒钩子）。

【产品信息】
- 产品名称: ${product.name}
- 产品编码: ${product.code}
- 类目: ${product.category}
- 目标市场: ${test.market}
- 目标人群: ${product.targetAudience}
- 核心卖点: ${sellingPoints.join('、')}
- 用户痛点: ${product.painPoints}
- 独特卖点: ${product.uniqueSellingPoint}
- 材质: ${product.material}
- 尺码规格: ${product.sizeSpec}
- 负面约束: ${product.negativeConstraints}

【要求】
每个开头包含以下字段：
- hookText: 开头前3秒的字幕/口播文案（${marketLang}，不超过30字）
- visualDescription: 画面描述（详细描述场景、人物、动作、产品展示方式）
- dialogue: 完整的口播台词（${marketLang}）
- attraction: 吸引人的点（为什么这个开头能留住人）
- riskPoint: 潜在风险或可能的问题（合规、可拍性等）

请以严格的 JSON 格式返回，结构如下：
\`\`\`json
{
  "hooks": [
    {
      "hookText": "...",
      "visualDescription": "...",
      "dialogue": "...",
      "attraction": "...",
      "riskPoint": "..."
    }
  ]
}
\`\`\``;
  }

  private buildScoringPrompt(hooks: BrainstormHook[]): string {
    const hooksJson = JSON.stringify(hooks, null, 2);

    return `请对以下 ${hooks.length} 个短视频开头方案进行评分和排序。

评分维度（满分100分）：
1. 留人能力 (30分)：前3秒能否有效抓住注意力，让人继续观看
2. 产品相关 (25分)：开头是否紧密关联产品，植入自然不生硬
3. 语言自然度 (20分)：台词是否自然流畅，符合目标市场表达习惯
4. 合规安全 (15分)：是否存在虚假宣传、违规承诺、版权风险
5. 可拍摄性 (10分)：画面描述是否清晰可行，实际拍摄难度如何

【待评分方案】
${hooksJson}

请输出每个方案的总分和排序理由，按分数从高到低排列。以严格的 JSON 格式返回：
\`\`\`json
{
  "scoredHooks": [
    {
      "hookText": "...",
      "visualDescription": "...",
      "dialogue": "...",
      "score": 85,
      "reasoning": "..."
    }
  ]
}
\`\`\``;
  }

  private buildImagePrompt(
    hook: ScoredHook,
    product: ProductRow,
    refImages: string[],
  ): string {
    const refDesc = refImages.length > 0
      ? `（产品参考图已提供，请严格按照参考图的产品外观、颜色、款式生成，不允许改款）`
      : '';

    const safeScene = this.buildSafeImageScene(hook, product);

    return `生成一张短视频开头画面。

【画面主题】
${safeScene}

【产品信息】
产品名称: ${product.name}
材质: ${product.material}
${refDesc}

【风格要求】
- 真实感摄影风格
- 电影级光影
- 无文字、无字幕、无水印

请确保产品外观准确、人物自然、场景真实可信。`;
  }

  private buildSafeImageScene(hook: ScoredHook, product: ProductRow): string {
    const hookText = hook.hookText || '';
    if (hookText.includes('卷边') || hookText.includes('下滑')) {
      return `一位穿着通勤装的年轻女性坐在咖啡馆里，自信从容地整理衣物，腰头平整贴合，展示${product.name}穿着后的稳固不滑落效果。画面温暖明亮，人物自然大方，体现产品的防卷边设计优势。`;
    }
    if (hookText.includes('肚腩') || hookText.includes('赘肉') || hookText.includes('勒出')) {
      return `一位女性站在试衣镜前，穿着紧身裙，身姿挺拔自信，腰腹线条流畅平整，展示${product.name}穿着后的收腹塑形效果。画面明亮柔和，人物大方自然，体现产品的高腰收腹设计优势。`;
    }
    if (hookText.includes('臀线') || hookText.includes('扁平') || hookText.includes('屁股')) {
      return `一位年轻女性侧身站在试衣镜前，穿着包臀裙，腰臀曲线流畅自然，体态优美自信，展示${product.name}穿着后的提臀塑形效果。画面明亮柔和，人物大方自然，体现产品的提臀设计优势。`;
    }
    if (hookText.includes('价格') || hookText.includes('优惠') || hookText.includes('划算')) {
      return `一款${product.name}产品展示图，产品细节清晰，旁边有精致的礼品包装元素，传达性价比和优惠感。画面明亮干净，产品主体突出。`;
    }
    if (hookText.includes('疑问') || hookText.includes('为什么') || hookText.includes('怎么')) {
      return `一位女性好奇地看着${product.name}产品，表情充满探索欲，产品细节清晰展示。画面明亮温暖，人物自然，体现产品的独特卖点。`;
    }
    return `${product.name}产品场景展示图，产品细节清晰，人物穿着自然，画面明亮温暖，体现产品的核心优势。`;
  }

  private buildImageReviewPrompt(visualDesc: string, productName: string): string {
    return `请检查以下生成的图片与产品的一致性。

第一张图是 AI 生成的开头画面，后续图片是产品参考图。

请从以下维度评估：
1. 产品一致性：生成图中的产品外观、颜色、形状是否与参考图一致
2. 人物一致性：如果有人物，比例、肢体是否正常
3. 画面质量：整体光影、细节表现
4. 场景合理性：场景是否符合描述：${visualDesc}

产品名称: ${productName}

请逐项说明问题，如无问题则说明"通过"。`;
  }

  // ====== 步骤记录辅助 ======

  private async createStep(
    testId: string,
    stepNo: number,
    stage: HookTestStage,
    userId: string,
  ): Promise<string> {
    const rows = await this.db
      .insert(hookTestSteps)
      .values({
        hookTestId: testId,
        stepNo,
        stage,
        modelProvider: '',
        modelName: '',
        prompt: '',
        response: '',
        status: 'running',
        latencyMs: 0,
        errorMessage: '',
        createdBy: userId,
        updatedBy: userId,
      })
      .returning({ id: hookTestSteps.id });

    return rows[0]?.id ?? '';
  }

  private async updateStepSuccess(
    stepId: string,
    provider: string,
    modelName: string,
    prompt: string,
    response: string,
    latencyMs: number,
    userId: string,
    score?: number,
  ): Promise<void> {
    await this.db
      .update(hookTestSteps)
      .set({
        modelProvider: provider,
        modelName,
        prompt,
        response,
        status: 'succeeded',
        latencyMs,
        errorMessage: '',
        score,
        updatedBy: userId,
      })
      .where(eq(hookTestSteps.id, stepId));
  }

  private async updateStepFailed(
    stepId: string,
    prompt: string,
    errorMessage: string,
    latencyMs: number,
    userId: string,
  ): Promise<void> {
    await this.db
      .update(hookTestSteps)
      .set({
        prompt,
        response: '',
        status: 'failed',
        latencyMs,
        errorMessage,
        updatedBy: userId,
      })
      .where(eq(hookTestSteps.id, stepId));
  }

  // ====== 工具方法 ======

  private async getById(id: string): Promise<HookTestRow | null> {
    const rows = await this.db
      .select()
      .from(hookTests)
      .where(eq(hookTests.id, id))
      .limit(1);
    return rows[0] ?? null;
  }

  private async getProductByCode(code: string): Promise<ProductRow | null> {
    const rows = await this.db
      .select()
      .from(products)
      .where(eq(products.code, code))
      .limit(1);
    return rows[0] ?? null;
  }

  private async failTest(
    testId: string,
    errorMessage: string,
    userId: string,
  ): Promise<void> {
    try {
      await this.db
        .update(hookTests)
        .set({ status: 'failed', errorMessage, updatedBy: userId })
        .where(eq(hookTests.id, testId));

      void this.operationLogService.create({
        module: '开头脚本测试',
        action: 'Agent失败',
        targetType: 'hook_test',
        targetCode: testId,
        targetName: '',
        detail: errorMessage,
        status: 'failed',
        errorMessage,
        operatorId: userId,
      });
    } catch (err) {
      this.logger.error(
        '更新失败状态出错',
        err instanceof Error ? err.stack : String(err),
      );
    }
  }

  private parseHookJson<T>(text: string, key: string): T | null {
    try {
      // 尝试直接解析
      const parsed = JSON.parse(text);
      if (parsed[key]) return parsed[key] as T;
      // 顶层就是数组
      if (Array.isArray(parsed)) return parsed as T;
      return null;
    } catch (err) {
      this.logger.debug('parseHookJson 直接解析失败', err instanceof Error ? err.message : String(err));
      // 尝试用正则提取 json 块
      const match = text.match(/```json\s*([\s\S]*?)\s*```/i);
      if (match) {
        try {
          const parsed = JSON.parse(match[1].trim());
          if (parsed[key]) return parsed[key] as T;
          if (Array.isArray(parsed)) return parsed as T;
          return null;
        } catch (err2) {
          this.logger.debug('parseHookJson 代码块解析失败', err2 instanceof Error ? err2.message : String(err2));
          // 继续尝试
        }
      }
      // 尝试提取第一个 { 到最后一个 }
      const firstBrace = text.indexOf('{');
      const lastBrace = text.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        try {
          const parsed = JSON.parse(text.slice(firstBrace, lastBrace + 1));
          if (parsed[key]) return parsed[key] as T;
          return null;
        } catch (err3) {
          this.logger.warn('parseHookJson 所有提取方式均失败', err3 instanceof Error ? err3.stack : String(err3));
          return null;
        }
      }
      return null;
    }
  }

  private jsonbToStringArray(value: unknown): string[] {
    if (!value) return [];
    if (Array.isArray(value)) return value as string[];
    return [];
  }

  private parseRefImages(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.filter((u: unknown) => typeof u === 'string') as string[];
  }

  private getRefImageUrls(ref: string[]): string[] {
    return ref.slice(0, 4).filter((u: string) => Boolean(u));
  }

  private isStageBeforeOrEqual(current: HookTestStage, target: HookTestStage): boolean {
    const order: HookTestStage[] = [
      'understand',
      'brainwriting',
      'scoring',
      'image_generation',
      'image_review',
      'video_generation',
      'refine',
    ];
    const currentIdx = order.indexOf(current);
    const targetIdx = order.indexOf(target);
    return currentIdx <= targetIdx;
  }

  private isStageAfter(current: HookTestStage, target: HookTestStage): boolean {
    return !this.isStageBeforeOrEqual(current, target);
  }

  private toHookTest(row: HookTestRow): HookTest {
    return {
      id: row.id,
      productCode: row.productCode,
      productName: row.productName,
      market: row.market,
      hookType: row.hookType,
      variantsCount: row.variantsCount,
      clipDuration: row.clipDuration,
      autoGenerateImage: row.autoGenerateImage,
      autoGenerateVideo: row.autoGenerateVideo,
      status: row.status as HookTestStatus,
      currentRound: row.currentRound,
      maxRounds: row.maxRounds,
      finalScores: (row.finalScores as Record<string, number>) ?? {},
      errorMessage: row.errorMessage,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toHookTestStep(row: HookTestStepRow): HookTestStep {
    return {
      id: row.id,
      hookTestId: row.hookTestId,
      stepNo: row.stepNo,
      stage: row.stage as HookTestStage,
      modelProvider: row.modelProvider,
      modelName: row.modelName,
      prompt: row.prompt,
      response: row.response,
      score: row.score ?? undefined,
      status: row.status as HookTestStep['status'],
      latencyMs: row.latencyMs,
      errorMessage: row.errorMessage,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private toHookVariant(row: HookVariantRow): HookVariant {
    return {
      id: row.id,
      hookTestId: row.hookTestId,
      rank: row.rank,
      hookText: row.hookText,
      visualDescription: row.visualDescription,
      dialogue: row.dialogue,
      score: row.score,
      reasoning: row.reasoning,
      imageUrl: row.imageUrl,
      imageModel: row.imageModel,
      videoTaskId: row.videoTaskId ?? undefined,
      videoUrl: row.videoUrl,
      issues: row.issues,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  // ===== 参考图管理 =====

  async listReferenceImages(
    hookTestId: string,
    userId: string,
  ): Promise<HookTestReferenceImage[]> {
    await this.ensureAccess(hookTestId, userId);
    const rows = await this.db.execute(sql`
      SELECT id, hook_test_id, category, image_url, thumbnail_url,
             file_path, bucket_id, display_order, label, note,
             source, source_ref, source_type, source_ref_id,
             _created_at, _updated_at
      FROM hook_test_reference_images
      WHERE hook_test_id = ${hookTestId}::uuid
      ORDER BY display_order ASC, _created_at ASC
    `);
    return (rows as unknown as Record<string, unknown>[]).map((r) => this.toRefImage(r));
  }

  async addReferenceImage(
    hookTestId: string,
    dto: AddHookTestRefImageRequest,
    userId: string,
  ): Promise<HookTestReferenceImage> {
    await this.ensureAccess(hookTestId, userId);
    const countRow = await this.db.execute(sql`
      SELECT COUNT(*)::int AS cnt
      FROM hook_test_reference_images
      WHERE hook_test_id = ${hookTestId}::uuid
    `);
    const currentCount = Number((countRow as unknown as Record<string, unknown>[])[0]?.cnt ?? 0);
    if (currentCount >= MAX_HOOK_TEST_REF_IMAGES) {
      throw new BadRequestException(`参考图最多 ${MAX_HOOK_TEST_REF_IMAGES} 张，已达上限`);
    }
    const maxOrderRow = await this.db.execute(sql`
      SELECT COALESCE(MAX(display_order), -1) AS max_order
      FROM hook_test_reference_images
      WHERE hook_test_id = ${hookTestId}::uuid
    `);
    const nextOrder = Number((maxOrderRow as unknown as Record<string, unknown>[])[0]?.max_order ?? -1) + 1;
    const source = dto.source || 'manual';
    const inserted = await this.db.execute(sql`
      INSERT INTO hook_test_reference_images
        (hook_test_id, category, image_url, thumbnail_url, file_path, bucket_id,
         display_order, label, note, source, source_ref, source_type, source_ref_id,
         _created_by, _updated_by)
      VALUES (
        ${hookTestId}::uuid,
        ${dto.category},
        ${dto.imageUrl},
        ${dto.imageUrl},
        ${dto.filePath ?? null},
        ${dto.bucketId ?? null},
        ${nextOrder},
        ${dto.label ?? null},
        ${dto.note ?? null},
        ${source},
        ${dto.sourceRef ?? null},
        ${dto.sourceType ?? 'upload'},
        ${dto.sourceRefId ?? null},
        ${sql`ROW(${userId})::user_profile`},
        ${sql`ROW(${userId})::user_profile`}
      )
      RETURNING id, hook_test_id, category, image_url, thumbnail_url,
                file_path, bucket_id, display_order, label, note,
                source, source_ref, source_type, source_ref_id,
                _created_at, _updated_at
    `);
    const rows = inserted as unknown as Record<string, unknown>[];
    if (!rows.length) throw new BadRequestException('添加参考图失败');
    return this.toRefImage(rows[0]);
  }

  async addReferenceImagesBatch(
    hookTestId: string,
    items: AddHookTestRefImageRequest[],
    userId: string,
  ): Promise<HookTestReferenceImage[]> {
    if (!items.length) return [];
    await this.ensureAccess(hookTestId, userId);
    const countRow = await this.db.execute(sql`
      SELECT COUNT(*)::int AS cnt
      FROM hook_test_reference_images
      WHERE hook_test_id = ${hookTestId}::uuid
    `);
    const currentCount = Number((countRow as unknown as Record<string, unknown>[])[0]?.cnt ?? 0);
    const allowed = MAX_HOOK_TEST_REF_IMAGES - currentCount;
    if (allowed <= 0) {
      throw new BadRequestException(`参考图最多 ${MAX_HOOK_TEST_REF_IMAGES} 张，已达上限`);
    }
    const limitedItems = items.slice(0, allowed);
    if (limitedItems.length < items.length) {
      this.logger.warn(`参考图超出上限，仅添加前 ${limitedItems.length} 张，跳过 ${items.length - limitedItems.length} 张`);
    }
    const maxOrderRow = await this.db.execute(sql`
      SELECT COALESCE(MAX(display_order), -1) AS max_order
      FROM hook_test_reference_images
      WHERE hook_test_id = ${hookTestId}::uuid
    `);
    let order = Number((maxOrderRow as unknown as Record<string, unknown>[])[0]?.max_order ?? -1) + 1;
    const results: HookTestReferenceImage[] = [];
    for (const item of items) {
      const inserted = await this.db.execute(sql`
        INSERT INTO hook_test_reference_images
          (hook_test_id, category, image_url, thumbnail_url, file_path, bucket_id,
           display_order, label, note, source, source_ref, source_type, source_ref_id,
           _created_by, _updated_by)
        VALUES (
          ${hookTestId}::uuid,
          ${item.category},
          ${item.imageUrl},
          ${item.imageUrl},
          ${item.filePath ?? null},
          ${item.bucketId ?? null},
          ${order},
          ${item.label ?? null},
          ${item.note ?? null},
          ${item.source || 'manual'},
          ${item.sourceRef ?? null},
          ${item.sourceType ?? 'upload'},
          ${item.sourceRefId ?? null},
          ${sql`ROW(${userId})::user_profile`},
          ${sql`ROW(${userId})::user_profile`}
        )
        RETURNING id, hook_test_id, category, image_url, thumbnail_url,
                  file_path, bucket_id, display_order, label, note,
                  source, source_ref, source_type, source_ref_id,
                  _created_at, _updated_at
      `);
      const rows = inserted as unknown as Record<string, unknown>[];
      if (rows.length) results.push(this.toRefImage(rows[0]));
      order += 1;
    }
    return results;
  }

  async updateReferenceImage(
    hookTestId: string,
    imageId: string,
    dto: UpdateHookTestRefImageRequest,
    userId: string,
  ): Promise<HookTestReferenceImage> {
    await this.ensureAccess(hookTestId, userId);
    const sets: SQL[] = [];
    if (dto.label !== undefined) sets.push(sql`label = ${dto.label}`);
    if (dto.note !== undefined) sets.push(sql`note = ${dto.note}`);
    if (dto.category !== undefined) sets.push(sql`category = ${dto.category}`);
    if (dto.displayOrder !== undefined) sets.push(sql`display_order = ${dto.displayOrder}`);
    if (!sets.length) throw new BadRequestException('未提供可更新字段');
    sets.push(sql`_updated_by = ${sql`ROW(${userId})::user_profile`}`);
    sets.push(sql`_updated_at = CURRENT_TIMESTAMP`);
    const updated = await this.db.execute(sql`
      UPDATE hook_test_reference_images
       SET ${sql.join(sets, sql`, `)}
       WHERE id = ${imageId}::uuid AND hook_test_id = ${hookTestId}::uuid
       RETURNING id, hook_test_id, category, image_url, thumbnail_url,
                 file_path, bucket_id, display_order, label, note,
                 source, source_ref, source_type, source_ref_id,
                 _created_at, _updated_at
    `);
    const rows = updated as unknown as Record<string, unknown>[];
    if (!rows.length) throw new NotFoundException('参考图不存在');
    return this.toRefImage(rows[0]);
  }

  async removeReferenceImage(
    hookTestId: string,
    imageId: string,
    userId: string,
  ): Promise<{ success: true }> {
    await this.ensureAccess(hookTestId, userId);
    const deleted = await this.db.execute(sql`
      DELETE FROM hook_test_reference_images
      WHERE id = ${imageId}::uuid AND hook_test_id = ${hookTestId}::uuid
      RETURNING id
    `);
    if ((deleted as unknown as Record<string, unknown>[]).length === 0) {
      throw new NotFoundException('参考图不存在');
    }
    return { success: true };
  }

  async reorderReferenceImages(
    hookTestId: string,
    orderedIds: string[],
    userId: string,
  ): Promise<{ success: true }> {
    await this.ensureAccess(hookTestId, userId);
    for (let i = 0; i < orderedIds.length; i += 1) {
      await this.db.execute(sql`
        UPDATE hook_test_reference_images
        SET display_order = ${i},
            _updated_by = ${sql`ROW(${userId})::user_profile`},
            _updated_at = CURRENT_TIMESTAMP
        WHERE id = ${orderedIds[i]}::uuid AND hook_test_id = ${hookTestId}::uuid
      `);
    }
    return { success: true };
  }

  private async ensureAccess(hookTestId: string, userId: string): Promise<void> {
    const isAdmin = await this.isAdmin();
    if (isAdmin) return;
    const rows = await this.db
      .select({ id: hookTests.id })
      .from(hookTests)
      .where(
        and(
          eq(hookTests.id, hookTestId),
          sql`(${hookTests.createdBy}).user_id = ${userId}`,
        ),
      )
      .limit(1);
    if (rows.length === 0) {
      const exists = await this.db
        .select({ id: hookTests.id })
        .from(hookTests)
        .where(eq(hookTests.id, hookTestId))
        .limit(1);
      if (exists.length === 0) throw new NotFoundException('Hook 测试任务不存在');
      throw new ForbiddenException('无权操作该 Hook 测试任务');
    }
  }

  private toRefImage(row: Record<string, unknown>): HookTestReferenceImage {
    return {
      id: String(row.id),
      hookTestId: String(row.hook_test_id),
      category: row.category as HookTestRefCategory,
      imageUrl: String(row.image_url),
      thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : undefined,
      filePath: row.file_path ? String(row.file_path) : undefined,
      bucketId: row.bucket_id ? String(row.bucket_id) : undefined,
      displayOrder: Number(row.display_order),
      label: row.label ? String(row.label) : undefined,
      note: row.note ? String(row.note) : undefined,
      source: String(row.source),
      sourceRef: row.source_ref ? String(row.source_ref) : undefined,
      sourceType: (row.source_type as HookTestReferenceImage['sourceType']) ?? 'upload',
      sourceRefId: row.source_ref_id ? String(row.source_ref_id) : undefined,
      createdAt: (row._created_at as Date).toISOString(),
      updatedAt: (row._updated_at as Date).toISOString(),
    };
  }
}
