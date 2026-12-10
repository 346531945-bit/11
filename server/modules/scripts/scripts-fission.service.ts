import {
  Injectable,
  Inject,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@server/selfhosted/platform.module';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { scripts } from '@server/database/schema';
import type {
  FissionScriptResponse,
} from '@shared/api.interface';
import { FissionScriptDto } from './dto/fission-script.dto';
import { ScriptCategoryFitService } from './script-category-fit.service';
import { isHookCompatibleWithCategory } from './scripts-utils';

type ScriptRow = typeof scripts.$inferSelect;

const MAX_VARIANTS_PER_SCRIPT_PER_CATEGORY = 5;

@Injectable()
export class ScriptsFissionService {
  private readonly logger = new Logger(ScriptsFissionService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly scriptCategoryFitService: ScriptCategoryFitService,
  ) {}

  async fission(
    dto: FissionScriptDto,
    userId: string,
  ): Promise<FissionScriptResponse> {
    const {
      scriptIds,
      targetCategory,
      variantsPerScript,
      market = 'vn',
      targetProductCode,
      dryRun = false,
    } = dto;

    if (!scriptIds || scriptIds.length === 0) {
      throw new BadRequestException('scriptIds 不能为空');
    }

    const skippedReasons: FissionScriptResponse['skippedReasons'] = [];
    const draftIds: string[] = [];
    let submitted = 0;

    // 1. 查询母本脚本
    const motherRows: ScriptRow[] = await this.db
      .select()
      .from(scripts)
      .where(inArray(scripts.id, scriptIds));

    const motherMap = new Map<string, ScriptRow>();
    for (const row of motherRows) {
      motherMap.set(row.id, row);
    }

    // 标记找不到的母本
    for (const sid of scriptIds) {
      if (!motherMap.has(sid)) {
        skippedReasons.push({
          scriptId: sid,
          scriptCode: '',
          reason: '母本脚本不存在',
        });
      }
    }

    // 2. 过滤钩子不兼容 + 去重判断
    const validMothers: Array<{
      mother: ScriptRow;
      startVariantNo: number;
      allowedVariants: number;
    }> = [];

    for (const mother of motherRows) {
      // 钩子兼容检查
      if (!isHookCompatibleWithCategory(mother.hookType, targetCategory)) {
        skippedReasons.push({
          scriptId: mother.id,
          scriptCode: mother.code,
          reason: `钩子类型「${mother.hookType}」与目标类目「${targetCategory}」不兼容`,
        });
        continue;
      }

      // 3. 去重判断：查询该母本在该类目下已有变体数
      const existingVariants = await this.db
        .select({ count: sql<number>`count(*)` })
        .from(scripts)
        .where(
          sql`parent_script_id = ${mother.id} and ${scripts.category} = ${targetCategory}`,
        );

      const existingCount = Number(existingVariants[0]?.count ?? 0);
      const maxVariant = existingCount; // variant_no 从 1 开始
      const startVariantNo = maxVariant + 1;
      const remainingSlots =
        MAX_VARIANTS_PER_SCRIPT_PER_CATEGORY - existingCount;

      if (remainingSlots <= 0) {
        skippedReasons.push({
          scriptId: mother.id,
          scriptCode: mother.code,
          reason: `该母本在类目「${targetCategory}」下已达到最大变体数（${MAX_VARIANTS_PER_SCRIPT_PER_CATEGORY}）`,
        });
        continue;
      }

      const allowedVariants = Math.min(variantsPerScript, remainingSlots);
      if (allowedVariants < variantsPerScript) {
        skippedReasons.push({
          scriptId: mother.id,
          scriptCode: mother.code,
          reason: `类目变体数超限，原请求 ${variantsPerScript} 条，实际生成 ${allowedVariants} 条（已存在 ${existingCount} 条）`,
        });
      }

      validMothers.push({ mother, startVariantNo, allowedVariants });
    }

    // 4. 构造裂变草稿
    if (dryRun) {
      // 空跑：只返回统计
      let totalDryRun = 0;
      for (const m of validMothers) {
        totalDryRun += m.allowedVariants;
      }
      return {
        submitted: totalDryRun,
        skipped: skippedReasons.length,
        skippedReasons,
        draftIds: [],
        dryRun: true,
      };
    }

    // 非空跑：依次为每个母本生成草稿并落库
    for (const { mother, startVariantNo, allowedVariants } of validMothers) {
      for (let i = 0; i < allowedVariants; i += 1) {
        const variantNo = startVariantNo + i;
        try {
          const draftId = await this.createFissionDraft({
            mother,
            targetCategory,
            market,
            variantNo,
            targetProductCode,
            userId,
          });
          draftIds.push(draftId);
          submitted += 1;

          // 5. 异步触发 AI 改写（空方法体）
          void this.triggerFissionRewrite(draftId, mother.id, targetProductCode).catch(
            (err: unknown) => {
              this.logger.warn(
                `裂变草稿 ${draftId} 异步 AI 改写触发失败: ${err instanceof Error ? err.message : String(err)}`,
              );
            },
          );

          // 6. categoryFit 回填（异步，不阻塞）
          void this.scriptCategoryFitService.analyzeAndSave(draftId).catch(
            (err: unknown) => {
              this.logger.warn(
                `裂变草稿 ${draftId} 品类分析失败: ${err instanceof Error ? err.message : String(err)}`,
              );
            },
          );
        } catch (err) {
          skippedReasons.push({
            scriptId: mother.id,
            scriptCode: mother.code,
            reason: `变体 ${variantNo} 落库失败: ${err instanceof Error ? err.message : String(err)}`,
          });
        }
      }
    }

    return {
      submitted,
      skipped: skippedReasons.length,
      skippedReasons,
      draftIds,
      dryRun: false,
    };
  }

  /**
   * 创建单条裂变草稿脚本。
   * 生成 SCRIPT-F{三位序号} 格式的 code，从母本深拷贝字段。
   */
  private async createFissionDraft(params: {
    mother: ScriptRow;
    targetCategory: string;
    market: string;
    variantNo: number;
    targetProductCode?: string;
    userId: string;
  }): Promise<string> {
    const { mother, targetCategory, market, variantNo, targetProductCode, userId } = params;

    const code = await this.generateNextFissionCode();

    const title = `${targetCategory} - ${mother.hookType}（裂变变体 ${variantNo}）`;
    const description = `由 ${mother.code} 裂变生成，目标类目 ${targetCategory}`;

    const insertValues: Record<string, unknown> = {
      code,
      source: 'ai_fission',
      category: targetCategory,
      market,
      duration: mother.duration,
      hookType: mother.hookType,
      quality: mother.quality,
      masterStructure: mother.masterStructure
        ? JSON.parse(JSON.stringify(mother.masterStructure))
        : {},
      localization: mother.localization
        ? JSON.parse(JSON.stringify(mother.localization))
        : {},
      beforeAfter: mother.beforeAfter,
      shots: mother.shots ? JSON.parse(JSON.stringify(mother.shots)) : [],
      fullNarration: mother.fullNarration,
      negativePrompts: mother.negativePrompts
        ? JSON.parse(JSON.stringify(mother.negativePrompts))
        : [],
      relatedProductCode: targetProductCode || null,
      referenceVideo: mother.referenceVideo,
      referenceVideoUrl: mother.referenceVideoUrl,
      characterId: mother.characterId ?? null,
      characterName: mother.characterName,
      title,
      description,
      status: 'draft',
      callToAction: mother.callToAction,
      stickerConfig: mother.stickerConfig
        ? JSON.parse(JSON.stringify(mother.stickerConfig))
        : {},
      categoryFit: {},
      publishTitle: '',
      publishCaption: '',
      publishHashtags: [],
      publishGenStatus: 'idle',
      publishGenError: '',
      parentScriptId: mother.id,
      variantNo,
      fissionWarnings: [],
      createdBy: userId,
      updatedBy: userId,
    };

    const baseInsert: Record<string, unknown> = {};
    const extraFields: Record<string, unknown> = {};
    const NEW_FIELD_KEYS = new Set(['parentScriptId', 'variantNo', 'fissionWarnings']);

    for (const [key, value] of Object.entries(insertValues)) {
      if (NEW_FIELD_KEYS.has(key)) {
        extraFields[key] = value;
      } else {
        baseInsert[key] = value;
      }
    }

    const [inserted] = await this.db
      .insert(scripts)
      .values(baseInsert as typeof scripts.$inferInsert)
      .returning({ id: scripts.id });

    const draftId = inserted.id;

    await this.db.execute(sql`
      update ${scripts}
      set
        parent_script_id = ${mother.id}::uuid,
        variant_no = ${variantNo},
        fission_warnings = ${JSON.stringify([])}::jsonb
      where id = ${draftId}::uuid
    `);

    return draftId;
  }

  /**
   * 生成下一个裂变脚本编号：SCRIPT-F{三位序号}。
   * 从 F001 开始递增。
   */
  private async generateNextFissionCode(): Promise<string> {
    const rows: { code: string }[] = await this.db
      .select({ code: scripts.code })
      .from(scripts)
      .where(sql`${scripts.code} ~ '^SCRIPT-F\\d+$'`)
      .orderBy(sql`substring(${scripts.code}, 'SCRIPT-F(\\d+)')::int DESC`)
      .limit(1);

    const lastCode = rows[0]?.code;
    if (!lastCode) return 'SCRIPT-F001';
    const match = lastCode.match(/SCRIPT-F(\d+)/);
    const nextNum = match ? parseInt(match[1], 10) + 1 : 1;
    return `SCRIPT-F${String(nextNum).padStart(3, '0')}`;
  }

  /**
   * 异步触发裂变 AI 改写（空壳方法，后续补全）。
   * 本轮不调用真实 AI，仅打日志占位。
   */
  private async triggerFissionRewrite(
    draftId: string,
    motherId: string,
    targetProductCode?: string,
  ): Promise<void> {
    this.logger.log(
      `[fission-rewrite-placeholder] 草稿 ${draftId}（母本 ${motherId}，产品 ${targetProductCode ?? '未绑定'}）AI 改写待实现`,
    );
  }
}
