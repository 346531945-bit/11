import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import { desc, eq, count, and, sql } from 'drizzle-orm';
import {
  consistencyChecks,
  scripts,
  products,
  characters,
} from '@server/database/schema';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import { OperationLogService } from '../operation-logs/operation-log.service';
import type {
  ConsistencyCheckResult,
  ConsistencyCheckShotResult,
  ConsistencyCheckItem,
  ConsistencyCheckStatus,
  ConsistencyCheckListResponse,
  ScriptShot,
  Script,
  Product,
  Character,
  CharacterProfile,
  CharacterUploadedImages,
} from '@shared/api.interface';
import type { ChatMessage, ChatContentPart } from '../ai-service/dto/ai-generation.dto';

type ScriptRow = typeof scripts.$inferSelect;
type ProductRow = typeof products.$inferSelect;
type CharacterRow = typeof characters.$inferSelect;
type CheckRow = typeof consistencyChecks.$inferSelect;

interface VisionCheckResult {
  characterConsistency: {
    score: number;
    status: 'pass' | 'warning' | 'fail';
    issues: string[];
  };
  productConsistency: {
    score: number;
    status: 'pass' | 'warning' | 'fail';
    issues: string[];
  };
  scriptAlignment: {
    score: number;
    status: 'pass' | 'warning' | 'fail';
    issues: string[];
  };
  imageQuality: {
    score: number;
    status: 'pass' | 'warning' | 'fail';
    issues: string[];
  };
  suggestions: string[];
}

const MAX_CHECK_SHOTS = 10;
const FIRST_N_SHOTS = 3;
const LAST_N_SHOTS = 1;
const MIDDLE_RANDOM_SHOTS = 6;

@Injectable()
export class ConsistencyCheckService {
  private readonly logger = new Logger(ConsistencyCheckService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly unifiedAiService: UnifiedAiService,
    private readonly operationLogService: OperationLogService,
    private readonly permissionService: PermissionService,
  ) {}

  private async isAdmin(): Promise<boolean> {
    const permData = await this.permissionService.getUserPermissions({});
    if (!permData || !permData.roles || permData.roles.length === 0) return false;
    return permData.roles.includes('admin');
  }

  // ====== 删除 ======

  async remove(id: string, userId: string): Promise<{ success: true }> {
    const isAdmin = await this.isAdmin();
    const whereConditions = [eq(consistencyChecks.id, id)];
    if (!isAdmin) {
      whereConditions.push(sql`(${consistencyChecks.createdBy}).user_id = ${userId}`);
    }
    const rows = await this.db
      .select({
        id: consistencyChecks.id,
        scriptId: consistencyChecks.scriptId,
      })
      .from(consistencyChecks)
      .where(and(...whereConditions))
      .limit(1);

    if (rows.length === 0) {
      const exists = await this.db
        .select({ id: consistencyChecks.id })
        .from(consistencyChecks)
        .where(eq(consistencyChecks.id, id))
        .limit(1);
      if (exists.length === 0) throw new NotFoundException('一致性检查记录不存在');
      throw new ForbiddenException('无权删除该一致性检查记录');
    }

    const deleted = await this.db
      .delete(consistencyChecks)
      .where(eq(consistencyChecks.id, id))
      .returning({ id: consistencyChecks.id, scriptId: consistencyChecks.scriptId });

    if (deleted.length === 0) {
      throw new NotFoundException('一致性检查记录不存在');
    }

    void this.operationLogService.create({
      module: '一致性检查',
      action: '删除',
      targetType: '一致性检查记录',
      targetCode: deleted[0].scriptId ?? deleted[0].id,
      detail: '删除一致性检查记录',
      status: 'success',
      operatorId: userId,
    });

    return { success: true };
  }

  // ====== 公开方法：执行一致性检查 ======

  async runConsistencyCheck(
    scriptId: string,
    userId: string,
    characterId?: string,
    checkLevel: 'image' | 'video' = 'image',
  ): Promise<ConsistencyCheckResult> {
    // 1. 读取脚本
    const script = await this.getScript(scriptId);
    if (!script.relatedProductCode) {
      throw new BadRequestException('脚本未关联产品，无法进行一致性检查');
    }

    // 2. 读取产品
    const product = await this.getProductByCode(script.relatedProductCode);
    if (!product) {
      throw new BadRequestException('关联产品不存在，无法进行一致性检查');
    }

    // 3. 读取人物（如果指定或脚本已关联）
    const effectiveCharacterId = characterId ?? script.characterId;
    let character: Character | null = null;
    if (effectiveCharacterId) {
      try {
        character = await this.getCharacter(effectiveCharacterId);
      } catch (err) {
        this.logger.warn(
          `人物不存在，跳过人物一致性检查: ${effectiveCharacterId}`,
        );
      }
    }

    // 4. 准备参考图片
    const productImages = this.extractProductImages(product.refImages);
    const characterImages = character
      ? this.extractCharacterImages(character)
      : [];

    // 5. 选择要检查的分镜
    const shotsToCheck = checkLevel === 'video'
      ? this.selectVideoShotsToCheck(script.shots)
      : this.selectShotsToCheck(script.shots);
    if (shotsToCheck.length === 0) {
      throw new BadRequestException(
        checkLevel === 'video'
          ? '没有可检查的分镜视频'
          : '没有可检查的分镜图片',
      );
    }

    // 6. 创建检查记录（pending）
    const insertRows = await this.db
      .insert(consistencyChecks)
      .values({
        scriptId: script.id,
        productCode: product.code,
        characterId: effectiveCharacterId ?? null,
        status: 'running',
        model: '',
        errorMessage: '',
        detail: {},
        createdBy: userId,
        updatedBy: userId,
      })
      .returning();
    const checkId = insertRows[0].id;

    let finalModel = '';

    try {
      // 7. 逐镜检查
      const shotResults: ConsistencyCheckShotResult[] = [];
      let scriptText = this.buildScriptContext(script);

      // 追加人物画像文字描述（仅自动建档人物：source === 'ai_generated'）
      // 手选人物以参考图为准，不再重复注入文字画像，与要素矩阵一致
      if (character && character.source === 'ai_generated' && character.characterProfile) {
        const profile = character.characterProfile as Record<string, unknown>;
        const profileParts: string[] = [];
        if (typeof profile.age === 'string' && profile.age) profileParts.push(profile.age);
        if (typeof profile.gender === 'string' && profile.gender) profileParts.push(profile.gender);
        if (typeof profile.ethnicity === 'string' && profile.ethnicity) profileParts.push(profile.ethnicity);
        if (typeof profile.height === 'string' && profile.height) profileParts.push(profile.height);
        if (typeof profile.bodyType === 'string' && profile.bodyType) profileParts.push(profile.bodyType);
        if (typeof profile.hairStyle === 'string' && profile.hairStyle) profileParts.push(profile.hairStyle);
        if (typeof profile.hairColor === 'string' && profile.hairColor) profileParts.push(profile.hairColor);
        if (typeof profile.occupation === 'string' && profile.occupation) profileParts.push(profile.occupation);
        if (typeof profile.outfit === 'string' && profile.outfit) profileParts.push(profile.outfit);
        if (typeof profile.vibe === 'string' && profile.vibe) profileParts.push(profile.vibe);
        if (Array.isArray(profile.features) && profile.features.length > 0) {
          profileParts.push(profile.features.join(', '));
        }
        if (profileParts.length > 0) {
          scriptText += `\n\n【人物画像描述】\n${profileParts.join('，')}。\n人物一致性评分时需对照此描述检查。`;
        } else if (character.description) {
          scriptText += `\n\n【人物画像描述】\n${character.description}。\n人物一致性评分时需对照此描述检查。`;
        }
      }

      for (const { shot, shotIndex } of shotsToCheck) {
        if (checkLevel === 'video') {
          if (!shot.videoUrl) {
            shotResults.push({
              shotIndex,
              shotNo: shot.shotNo,
              overallScore: 0,
              characterScore: 0,
              productScore: 0,
              sceneScore: 0,
              needsRegeneration: true,
              items: [],
              source: 'video',
              issues: [
                {
                  severity: 'warning',
                  description: '未生成视频，跳过检查',
                  suggestion: '请先生成分镜视频后再进行视频一致性检查',
                  source: 'video',
                },
              ],
            });
            continue;
          }

          try {
            const result = await this.checkVideoShot(shot, shotIndex, {
              productImages,
              characterImages,
              scriptText,
              checkId,
            });
            shotResults.push(result);
          } catch (err) {
            this.logger.error(
              `分镜视频 ${shot.shotNo} 检查失败: ${err instanceof Error ? err.message : String(err)}`,
            );
            shotResults.push({
              shotIndex,
              shotNo: shot.shotNo,
              overallScore: 0,
              characterScore: 0,
              productScore: 0,
              sceneScore: 0,
              needsRegeneration: true,
              items: [],
              source: 'video',
              issues: [
                {
                  severity: 'error',
                  description: `检查失败: ${err instanceof Error ? err.message : '未知错误'}`,
                  suggestion: '请稍后重试或联系技术支持',
                  source: 'video',
                },
              ],
            });
          }
        } else {
          if (!shot.imageUrl) {
            shotResults.push({
              shotIndex,
              shotNo: shot.shotNo,
              overallScore: 0,
              characterScore: 0,
              productScore: 0,
              sceneScore: 0,
              needsRegeneration: true,
              items: [],
              source: 'image',
              issues: [
                {
                  severity: 'warning',
                  description: '未生成图片，跳过检查',
                  suggestion: '请先生成分镜图片后再进行一致性检查',
                  source: 'image',
                },
              ],
            });
            continue;
          }

          try {
            const result = await this.checkShot(shot, shotIndex, {
              productImages,
              characterImages,
              scriptText,
              checkId,
            });
            shotResults.push(result);
          } catch (err) {
            this.logger.error(
              `分镜 ${shot.shotNo} 检查失败: ${err instanceof Error ? err.message : String(err)}`,
            );
            shotResults.push({
              shotIndex,
              shotNo: shot.shotNo,
              overallScore: 0,
              characterScore: 0,
              productScore: 0,
              sceneScore: 0,
              needsRegeneration: true,
              items: [],
              source: 'image',
              issues: [
                {
                  severity: 'error',
                  description: `检查失败: ${err instanceof Error ? err.message : '未知错误'}`,
                  suggestion: '请稍后重试或联系技术支持',
                  source: 'image',
                },
              ],
            });
          }
        }
      }

      // 8. 获取实际使用的模型名（从最近一次调用推断）
      finalModel = await this.getModelForTask(checkLevel);

      // 9. 汇总结果
      const summary = this.summarizeResults(shotResults, checkLevel);

      // 10. 更新检查记录
      const updatedRows = await this.db
        .update(consistencyChecks)
        .set({
          overallScore: summary.overallScore,
          characterConsistencyScore: summary.characterConsistencyScore,
          productConsistencyScore: summary.productConsistencyScore,
          scriptAlignmentScore: summary.scriptAlignmentScore,
          imageQualityScore: summary.imageQualityScore,
          status: 'succeeded',
          model: finalModel,
          detail: {
            shotResults,
            overallIssues: summary.overallIssues,
            canSubmit: summary.canSubmit,
            warningsToConfirm: summary.warningsToConfirm,
            checkLevel,
            videoConsistencyScore: summary.videoConsistencyScore,
          } as Record<string, unknown>,
          updatedBy: userId,
        })
        .where(eq(consistencyChecks.id, checkId))
        .returning();

      void this.operationLogService.create({
        module: '一致性检查',
        action: '运行自查',
        targetType: '脚本',
        targetCode: script.code,
        targetName: `脚本 ${script.code}`,
        detail: `检查层级：${checkLevel === 'video' ? '视频' : '图片'}，总分：${summary.overallScore}，人物分：${summary.characterConsistencyScore}，产品分：${summary.productConsistencyScore}，脚本对版分：${summary.scriptAlignmentScore}，模型：${finalModel || '-'}，镜头数：${shotsToCheck.length}`,
        status: 'success',
        operatorId: userId,
      });

      return this.toResult(updatedRows[0], shotResults, summary, checkLevel);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      await this.db
        .update(consistencyChecks)
        .set({
          status: 'failed',
          errorMessage,
          model: finalModel,
          updatedBy: userId,
        })
        .where(eq(consistencyChecks.id, checkId));

      void this.operationLogService.create({
        module: '一致性检查',
        action: '运行自查',
        targetType: '脚本',
        targetCode: script.code,
        targetName: `脚本 ${script.code}`,
        detail: `总分：-，人物分：-，产品分：-，脚本对版分：-，模型：${finalModel || '-'}，镜头数：${shotsToCheck.length}；失败原因：${errorMessage}`,
        status: 'failed',
        errorMessage,
        operatorId: userId,
      });

      throw err;
    }
  }

  // ====== 公开方法：获取检查记录列表 ======

  async listChecks(
    page: number,
    pageSize: number,
  ): Promise<ConsistencyCheckListResponse> {
    const safePage = Math.max(1, page);
    const safePageSize = Math.min(100, Math.max(1, pageSize));
    const offset = (safePage - 1) * safePageSize;

    const [countResult, rows] = await Promise.all([
      this.db
        .select({ count: count() })
        .from(consistencyChecks),
      this.db
        .select({
          id: consistencyChecks.id,
          scriptId: consistencyChecks.scriptId,
          productCode: consistencyChecks.productCode,
          characterId: consistencyChecks.characterId,
          overallScore: consistencyChecks.overallScore,
          status: consistencyChecks.status,
          model: consistencyChecks.model,
          createdAt: consistencyChecks.createdAt,
        })
        .from(consistencyChecks)
        .orderBy(desc(consistencyChecks.createdAt))
        .limit(safePageSize)
        .offset(offset),
    ]);

    const items = rows.map((row) => ({
      id: row.id,
      scriptId: row.scriptId,
      productCode: row.productCode,
      characterId: row.characterId ?? undefined,
      overallScore: row.overallScore,
      status: row.status as ConsistencyCheckStatus,
      model: row.model,
      createdAt: row.createdAt.toISOString(),
    }));

    return {
      items,
      total: countResult[0]?.count ?? 0,
      page: safePage,
      pageSize: safePageSize,
    };
  }

  // ====== 公开方法：获取最新检查结果 ======

  async getLatestCheck(scriptId: string): Promise<ConsistencyCheckResult | null> {
    const rows: CheckRow[] = await this.db
      .select()
      .from(consistencyChecks)
      .where(eq(consistencyChecks.scriptId, scriptId))
      .orderBy(desc(consistencyChecks.createdAt))
      .limit(1);

    if (rows.length === 0) return null;
    return this.rowToResult(rows[0]);
  }

  // ====== 公开方法：获取指定检查详情 ======

  async getCheckById(id: string): Promise<ConsistencyCheckResult> {
    const rows: CheckRow[] = await this.db
      .select()
      .from(consistencyChecks)
      .where(eq(consistencyChecks.id, id))
      .limit(1);

    if (rows.length === 0) {
      throw new NotFoundException('检查记录不存在');
    }
    return this.rowToResult(rows[0]);
  }

  // ====== 单镜检查 ======

  private async checkShot(
    shot: ScriptShot,
    shotIndex: number,
    refs: {
      productImages: string[];
      characterImages: string[];
      scriptText: string;
      checkId: string;
    },
  ): Promise<ConsistencyCheckShotResult> {
    const { productImages, characterImages, scriptText, checkId } = refs;

    // 预处理所有图片 URL，确保外部 AI 视觉模型可访问
    const processedProductImages: string[] = await Promise.all(
      productImages.map((url: string) =>
        this.unifiedAiService.prepareImageUrl(url),
      ),
    );
    const processedCharacterImages: string[] = await Promise.all(
      characterImages.map((url: string) =>
        this.unifiedAiService.prepareImageUrl(url),
      ),
    );
    const processedShotImageUrl: string =
      await this.unifiedAiService.prepareImageUrl(shot.imageUrl);

    // 构建消息：产品参考图 + 人物参考图 + 分镜图 + 检查提示
    const contentParts: ChatContentPart[] = [];

    // 系统提示文本
    contentParts.push({
      type: 'text',
      text: this.buildCheckPrompt(shot, scriptText, {
        hasCharacter: characterImages.length > 0,
        hasProduct: productImages.length > 0,
      }),
    });

    // 产品参考图
    for (const url of processedProductImages) {
      contentParts.push({
        type: 'image_url',
        image_url: { url, detail: 'low' },
      });
    }

    // 人物参考图
    for (const url of processedCharacterImages) {
      contentParts.push({
        type: 'image_url',
        image_url: { url, detail: 'low' },
      });
    }

    // 待检查的分镜图（放在最后，高分辨率）
    contentParts.push({
      type: 'image_url',
      image_url: { url: processedShotImageUrl, detail: 'high' },
    });

    const messages: ChatMessage[] = [
      {
        role: 'system',
        content:
          '你是一名专业的短视频广告内容质量审核专家，负责检查分镜图片与产品、人物、脚本的一致性以及图片本身的质量。请严格按照要求输出 JSON 格式的检查结果。',
      },
      {
        role: 'user',
        content: contentParts,
      },
    ];

    const result = await this.unifiedAiService.callChat(
      'vision_consistency_image',
      messages,
      { temperature: 0.2, refType: 'consistency_check', refId: checkId },
    );

    if (!result.success || !result.result) {
      throw new BadRequestException(result.message || 'AI 调用失败');
    }

    const parsed = this.parseCheckResult(result.result.text);
    return this.visionResultToShotResult(shot, shotIndex, parsed, 'image');
  }

  // ====== 视频单镜检查 ======

  private async checkVideoShot(
    shot: ScriptShot,
    shotIndex: number,
    refs: {
      productImages: string[];
      characterImages: string[];
      scriptText: string;
      checkId: string;
    },
  ): Promise<ConsistencyCheckShotResult> {
    const { productImages, characterImages, scriptText, checkId } = refs;

    // 预处理所有图片 URL，确保外部 AI 视觉模型可访问
    const processedProductImages: string[] = await Promise.all(
      productImages.map((url: string) =>
        this.unifiedAiService.prepareImageUrl(url),
      ),
    );
    const processedCharacterImages: string[] = await Promise.all(
      characterImages.map((url: string) =>
        this.unifiedAiService.prepareImageUrl(url),
      ),
    );
    const processedVideoUrl: string =
      await this.unifiedAiService.prepareImageUrl(shot.videoUrl!);

    // 构建消息：产品参考图 + 人物参考图 + 视频 URL（作为视觉输入） + 检查提示
    const contentParts: ChatContentPart[] = [];

    // 系统提示文本
    contentParts.push({
      type: 'text',
      text: this.buildVideoCheckPrompt(shot, scriptText, {
        hasCharacter: characterImages.length > 0,
        hasProduct: productImages.length > 0,
      }),
    });

    // 产品参考图
    for (const url of processedProductImages) {
      contentParts.push({
        type: 'image_url',
        image_url: { url, detail: 'low' },
      });
    }

    // 人物参考图
    for (const url of processedCharacterImages) {
      contentParts.push({
        type: 'image_url',
        image_url: { url, detail: 'low' },
      });
    }

    // 待检查的视频（放在最后，高分辨率）
    // 注：多数视觉模型支持将视频 URL 作为 image_url 输入，会自动抽帧处理；
    // 若模型不支持视频输入，将降级为对视频首帧/封面的静态检查。
    contentParts.push({
      type: 'image_url',
      image_url: { url: processedVideoUrl, detail: 'high' },
    });

    const messages: ChatMessage[] = [
      {
        role: 'system',
        content:
          '你是一名专业的短视频广告内容质量审核专家，负责检查分镜视频与产品、人物、脚本的一致性以及视频本身的画面稳定性。请严格按照要求输出 JSON 格式的检查结果。',
      },
      {
        role: 'user',
        content: contentParts,
      },
    ];

    const result = await this.unifiedAiService.callChat(
      'vision_consistency_video',
      messages,
      { temperature: 0.2, refType: 'consistency_check', refId: checkId },
    );

    if (!result.success || !result.result) {
      throw new BadRequestException(result.message || 'AI 调用失败');
    }

    const parsed = this.parseCheckResult(result.result.text);
    return this.visionResultToShotResult(shot, shotIndex, parsed, 'video');
  }

  // ====== 辅助方法 ======

  private buildVideoCheckPrompt(
    shot: ScriptShot,
    scriptText: string,
    flags: { hasCharacter: boolean; hasProduct: boolean },
  ): string {
    const lines: string[] = [
      '请仔细检查最后一段「待审核分镜视频」，从以下四个维度进行评分和分析。前面的图片是产品参考图和人物参考图（如果有的话）。',
      '',
      '【分镜信息】',
      `- 镜号: ${shot.shotNo}`,
      `- 景别: ${shot.shotType || '未指定'}`,
      `- 画面描述: ${shot.description || '无'}`,
      `- 台词/口播: ${shot.dialogueChinese || shot.dialogueOriginal || '无'}`,
      `- 字幕: ${shot.subtitle || '无'}`,
      '',
      '【脚本整体内容】',
      scriptText,
      '',
      '【检查维度】',
    ];

    if (flags.hasCharacter) {
      lines.push(
        '1. characterConsistency（人物一致性）：检查视频中的人物形象与参考人物图是否一致，包括面部特征、发型、体型、穿着风格等，注意视频动态帧中人物是否有变形或跳变。同时对照脚本中的【人物画像描述】检查人物年龄、性别、国籍、职业、服装、气质等是否符合设定。',
      );
    } else {
      lines.push(
        '1. characterConsistency（人物一致性）：本脚本无人物参考，该项默认通过，score 设为 100，status 设为 pass。',
      );
    }

    if (flags.hasProduct) {
      lines.push(
        '2. productConsistency（产品版型一致性）：检查视频中的产品外观与参考产品图是否一致，包括形状、颜色、结构、比例、细节特征等，注意视频动态帧中产品是否有变形或漂移。',
      );
    } else {
      lines.push(
        '2. productConsistency（产品版型一致性）：无产品参考图，该项默认通过，score 设为 100，status 设为 pass。',
      );
    }

    lines.push(
      '3. scriptAlignment（脚本对版）：检查视频的动态内容是否与脚本描述、台词和景别要求相符，场景是否合理，动作是否符合逻辑，人物/产品的出场顺序是否正确。同时检查画面风格是否与【市场本地化】中的场景风格要求匹配，语言风格是否符合目标市场。',
      '4. imageQuality（画面稳定性）：检查视频的画面质量，包括清晰度、色彩、是否有明显的 AI 生成缺陷（如肢体畸形、手指异常、文字乱码、物体变形），以及是否存在画面跳变、闪烁、形变、帧间不连贯等视频特有问题。',
      '   image quality criteria:',
      '   - watermarkDetection: Check for any AI-generated watermarks, platform watermarks, logos, or text watermarks in the video frames. Score 0 if any watermark found.',
      '   - textRatioCheck: Check if text occupies too much of the frame. If text covers more than 30% of the image, it\'s excessive. Score based on text density: 10% or less = good, 10-30% = warning, >30% = fail.',
      '',
      '【评分标准】',
      '- score: 0-100 的整数',
      '- status: pass（80分及以上）、warning（60-79分）、fail（60分以下）',
      '- issues: 具体问题描述数组，每条简明扼要',
      '',
      '【输出要求】',
      '请严格输出 JSON 格式，不要有任何额外的文字说明、Markdown 格式或代码块标记。JSON 结构如下：',
      JSON.stringify({
        characterConsistency: {
          score: 85,
          status: 'pass',
          issues: ['问题描述1'],
        },
        productConsistency: {
          score: 72,
          status: 'warning',
          issues: ['问题描述1'],
        },
        scriptAlignment: {
          score: 90,
          status: 'pass',
          issues: [],
        },
        imageQuality: {
          score: 55,
          status: 'fail',
          issues: ['问题描述1'],
        },
        suggestions: ['修改建议1', '修改建议2'],
      }),
    );

    return lines.join('\n');
  }

  private buildCheckPrompt(
    shot: ScriptShot,
    scriptText: string,
    flags: { hasCharacter: boolean; hasProduct: boolean },
  ): string {
    const lines: string[] = [
      '请仔细检查最后一张「待审核分镜图片」，从以下四个维度进行评分和分析。前面的图片是产品参考图和人物参考图（如果有的话）。',
      '',
      '【分镜信息】',
      `- 镜号: ${shot.shotNo}`,
      `- 景别: ${shot.shotType || '未指定'}`,
      `- 画面描述: ${shot.description || '无'}`,
      `- 台词/口播: ${shot.dialogueChinese || shot.dialogueOriginal || '无'}`,
      `- 字幕: ${shot.subtitle || '无'}`,
      '',
      '【脚本整体内容】',
      scriptText,
      '',
      '【检查维度】',
    ];

    if (flags.hasCharacter) {
      lines.push(
        '1. characterConsistency（人物一致性）：检查分镜图中的人物形象与参考人物图是否一致，包括面部特征、发型、体型、穿着风格等。同时对照脚本中的【人物画像描述】检查人物年龄、性别、国籍、职业、服装、气质等是否符合设定。',
      );
    } else {
      lines.push(
        '1. characterConsistency（人物一致性）：本脚本无人物参考，该项默认通过，score 设为 100，status 设为 pass。',
      );
    }

    if (flags.hasProduct) {
      lines.push(
        '2. productConsistency（产品版型一致性）：检查分镜图中的产品外观与参考产品图是否一致，包括形状、颜色、结构、比例、细节特征等。',
      );
    } else {
      lines.push(
        '2. productConsistency（产品版型一致性）：无产品参考图，该项默认通过，score 设为 100，status 设为 pass。',
      );
    }

    lines.push(
      '3. scriptAlignment（分镜与脚本对版）：检查分镜图的画面内容是否与脚本描述、台词和景别要求相符，场景是否合理，动作是否符合逻辑。同时检查画面风格是否与【市场本地化】中的场景风格要求匹配，语言风格是否符合目标市场。',
      '4. imageQuality（图片质量）：检查图片的清晰度、色彩、构图、是否有明显的 AI 生成缺陷（如肢体畸形、手指异常、文字乱码、物体变形等）。',
      '   image quality criteria:',
      '   - watermarkDetection: Check for any AI-generated watermarks, platform watermarks, logos, or text watermarks in the image. Score 0 if any watermark found.',
      '   - textRatioCheck: Check if text occupies too much of the frame. If text covers more than 30% of the image, it\'s excessive. Score based on text density: 10% or less = good, 10-30% = warning, >30% = fail.',
      '',
      '【评分标准】',
      '- score: 0-100 的整数',
      '- status: pass（80分及以上）、warning（60-79分）、fail（60分以下）',
      '- issues: 具体问题描述数组，每条简明扼要',
      '',
      '【输出要求】',
      '请严格输出 JSON 格式，不要有任何额外的文字说明、Markdown 格式或代码块标记。JSON 结构如下：',
      JSON.stringify({
        characterConsistency: {
          score: 85,
          status: 'pass',
          issues: ['问题描述1'],
        },
        productConsistency: {
          score: 72,
          status: 'warning',
          issues: ['问题描述1'],
        },
        scriptAlignment: {
          score: 90,
          status: 'pass',
          issues: [],
        },
        imageQuality: {
          score: 55,
          status: 'fail',
          issues: ['问题描述1'],
        },
        suggestions: ['修改建议1', '修改建议2'],
      }),
    );

    return lines.join('\n');
  }

  private parseCheckResult(text: string): VisionCheckResult {
    const json = this.unifiedAiService.extractJson(text);
    return this.validateCheckResult(json);
  }

  private validateCheckResult(
    obj: Record<string, unknown>,
  ): VisionCheckResult {
    const validateItem = (
      key: string,
    ): { score: number; status: 'pass' | 'warning' | 'fail'; issues: string[] } => {
      const item = obj[key] as Record<string, unknown> | undefined;
      if (!item || typeof item !== 'object') {
        return { score: 0, status: 'fail', issues: ['解析失败'] };
      }
      const score = typeof item.score === 'number' ? Math.round(item.score) : 0;
      const rawStatus = String(item.status ?? 'fail');
      const status: 'pass' | 'warning' | 'fail' =
        rawStatus === 'pass' || rawStatus === 'warning' || rawStatus === 'fail'
          ? rawStatus
          : 'fail';
      const issues = Array.isArray(item.issues)
        ? item.issues.filter((i: unknown) => typeof i === 'string').slice(0, 10)
        : [];
      return { score, status, issues };
    };

    const suggestions = Array.isArray(obj.suggestions)
      ? obj.suggestions.filter((s: unknown) => typeof s === 'string').slice(0, 10)
      : [];

    return {
      characterConsistency: validateItem('characterConsistency'),
      productConsistency: validateItem('productConsistency'),
      scriptAlignment: validateItem('scriptAlignment'),
      imageQuality: validateItem('imageQuality'),
      suggestions,
    };
  }

  private visionResultToShotResult(
    shot: ScriptShot,
    shotIndex: number,
    vision: VisionCheckResult,
    source: 'image' | 'video',
  ): ConsistencyCheckShotResult {
    const qualityLabel = source === 'video' ? '画面稳定性' : '图片质量';
    const qualityPassSuggestion = source === 'video'
      ? '保持当前画面稳定性'
      : '保持当前质量';
    const qualityFailSuggestion = source === 'video'
      ? '优化视频生成参数，减少画面跳变/闪烁/形变'
      : '优化图片生成质量，修复缺陷';
    const qualityOkDesc = source === 'video'
      ? '画面稳定无明显跳变'
      : '图片质量良好';

    const items: ConsistencyCheckItem[] = [
      {
        name: '人物一致性',
        category: 'character',
        status: vision.characterConsistency.status,
        score: vision.characterConsistency.score,
        confidence: vision.characterConsistency.score,
        description: vision.characterConsistency.issues.join('；') || '人物形象一致',
        suggestion:
          vision.characterConsistency.status === 'pass'
            ? '保持当前人物设定'
            : '调整人物形象以匹配参考图',
        source,
      },
      {
        name: '产品版型一致性',
        category: 'product',
        status: vision.productConsistency.status,
        score: vision.productConsistency.score,
        confidence: vision.productConsistency.score,
        description: vision.productConsistency.issues.join('；') || '产品外观一致',
        suggestion:
          vision.productConsistency.status === 'pass'
            ? '保持当前产品展示'
            : '调整产品外观以匹配参考图',
        source,
      },
      {
        name: '脚本对版',
        category: 'alignment',
        status: vision.scriptAlignment.status,
        score: vision.scriptAlignment.score,
        confidence: vision.scriptAlignment.score,
        description: vision.scriptAlignment.issues.join('；') || '与脚本描述一致',
        suggestion:
          vision.scriptAlignment.status === 'pass'
            ? '继续保持脚本对版'
            : '调整画面以匹配脚本要求',
        source,
      },
      {
        name: qualityLabel,
        category: 'quality',
        status: vision.imageQuality.status,
        score: vision.imageQuality.score,
        confidence: vision.imageQuality.score,
        description: vision.imageQuality.issues.join('；') || qualityOkDesc,
        suggestion:
          vision.imageQuality.status === 'pass'
            ? qualityPassSuggestion
            : qualityFailSuggestion,
        source,
      },
    ];

    const issues: ConsistencyCheckShotResult['issues'] = [];
    for (const item of items) {
      if (item.status === 'fail') {
        for (const issueText of this.extractIssueTexts(vision, item.category)) {
          issues.push({
            severity: 'error',
            description: issueText,
            suggestion: item.suggestion,
            source,
          });
        }
      } else if (item.status === 'warning') {
        for (const issueText of this.extractIssueTexts(vision, item.category)) {
          issues.push({
            severity: 'warning',
            description: issueText,
            suggestion: item.suggestion,
            source,
          });
        }
      }
    }

    const characterScore = vision.characterConsistency.score;
    const productScore = vision.productConsistency.score;
    const sceneScore = vision.scriptAlignment.score;
    const scores = items.map((item: ConsistencyCheckItem) => item.score);
    const overallScore = Math.round(
      scores.reduce((a: number, b: number) => a + b, 0) / scores.length,
    );

    const result: ConsistencyCheckShotResult = {
      shotIndex,
      shotNo: shot.shotNo,
      overallScore,
      characterScore,
      productScore,
      sceneScore,
      needsRegeneration: overallScore < 60,
      items,
      issues,
      source,
    };
    if (source === 'video') {
      result.videoScore = overallScore;
    }
    return result;
  }

  private extractIssueTexts(
    vision: VisionCheckResult,
    category: ConsistencyCheckItem['category'],
  ): string[] {
    switch (category) {
      case 'character':
        return vision.characterConsistency.issues;
      case 'product':
        return vision.productConsistency.issues;
      case 'alignment':
        return vision.scriptAlignment.issues;
      case 'quality':
        return vision.imageQuality.issues.map((issue: string) =>
          this.normalizeQualityIssue(issue),
        );
      default:
        return [];
    }
  }

  /**
   * 将图片/画面质量维度的 AI 问题描述规范化为统一中文文案。
   * 重点覆盖 watermarkDetection 和 textRatioCheck 两项新增检查。
   */
  private normalizeQualityIssue(issue: string): string {
    const lower = issue.toLowerCase();
    // 水印检测：匹配 watermark / logo / 水印 / 角标 等关键词
    if (
      lower.includes('watermark') ||
      lower.includes('water mark') ||
      /水印|角标|平台logo|ai水印|ai生成水印|生成水印/.test(issue)
    ) {
      return '检测到水印或logo';
    }
    // 文字占比检测：匹配 text ratio / 文字占比 / 文字过多 / 文字过大 等关键词
    if (
      lower.includes('text ratio') ||
      lower.includes('too much text') ||
      lower.includes('excessive text') ||
      /文字占比|文字过多|文字过大|画面文字|文字量过大/.test(issue)
    ) {
      return '画面文字占比过高';
    }
    return issue;
  }

  private summarizeResults(
    shotResults: ConsistencyCheckShotResult[],
    checkLevel: 'image' | 'video',
  ): {
    overallScore: number;
    characterConsistencyScore: number;
    productConsistencyScore: number;
    scriptAlignmentScore: number;
    imageQualityScore: number;
    overallIssues: ConsistencyCheckResult['overallIssues'];
    canSubmit: boolean;
    warningsToConfirm: string[];
    videoConsistencyScore?: number;
  } {
    const validResults = shotResults.filter(
      (r: ConsistencyCheckShotResult) => r.items.length > 0,
    );

    if (validResults.length === 0) {
      return {
        overallScore: 0,
        characterConsistencyScore: 0,
        productConsistencyScore: 0,
        scriptAlignmentScore: 0,
        imageQualityScore: 0,
        overallIssues: shotResults.flatMap(
          (r: ConsistencyCheckShotResult) => r.issues,
        ),
        canSubmit: false,
        warningsToConfirm: [],
      };
    }

    const avgByCategory = (
      category: ConsistencyCheckItem['category'],
    ): number => {
      const scores: number[] = [];
      for (const r of validResults) {
        const item = r.items.find(
          (i: ConsistencyCheckItem) => i.category === category,
        );
        if (item) scores.push(item.score);
      }
      if (scores.length === 0) return 0;
      return Math.round(scores.reduce((a: number, b: number) => a + b, 0) / scores.length);
    };

    const characterConsistencyScore = avgByCategory('character');
    const productConsistencyScore = avgByCategory('product');
    const scriptAlignmentScore = avgByCategory('alignment');
    const imageQualityScore = avgByCategory('quality');

    const overallScore = Math.round(
      (characterConsistencyScore +
        productConsistencyScore +
        scriptAlignmentScore +
        imageQualityScore) /
        4,
    );

    // 收集所有 issue
    const allErrors: ConsistencyCheckResult['overallIssues'] = [];
    const allWarnings: ConsistencyCheckResult['overallIssues'] = [];

    for (const r of shotResults) {
      for (const issue of r.issues) {
        if (issue.severity === 'error') {
          allErrors.push({ ...issue, description: `[${r.shotNo}] ${issue.description}` });
        } else {
          allWarnings.push({ ...issue, description: `[${r.shotNo}] ${issue.description}` });
        }
      }
    }

    // overallIssues = 所有 fail + 前 5 条 warning
    const overallIssues = [...allErrors, ...allWarnings.slice(0, 5)];

    const canSubmit = allErrors.length === 0;

    const warningsToConfirm = allWarnings.map(
      (w: { description: string }) => w.description,
    );

    let videoConsistencyScore: number | undefined = undefined;
    if (checkLevel === 'video') {
      const videoScores: number[] = [];
      for (const r of validResults) {
        if (r.videoScore !== undefined && r.videoScore !== null) {
          videoScores.push(r.videoScore);
        }
      }
      if (videoScores.length > 0) {
        videoConsistencyScore = Math.round(
          videoScores.reduce((a: number, b: number) => a + b, 0) / videoScores.length,
        );
      }
    }

    return {
      overallScore,
      characterConsistencyScore,
      productConsistencyScore,
      scriptAlignmentScore,
      imageQualityScore,
      overallIssues,
      canSubmit,
      warningsToConfirm,
      videoConsistencyScore,
    };
  }

  private selectShotsToCheck(
    shots: ScriptShot[],
  ): Array<{ shot: ScriptShot; shotIndex: number }> {
    const shotsWithImage = shots
      .map((shot: ScriptShot, index: number) => ({ shot, shotIndex: index }))
      .filter((item) => item.shot.imageUrl);

    if (shotsWithImage.length <= 6) {
      // 6 镜及以下全部检查，保证小脚本全覆盖
      return shotsWithImage;
    }

    // 超过 6 镜：前 3 镜 + 尾 1 镜 + 中间随机最多 6 镜
    // 确保首尾关键镜头必查，中间随机抽样降低成本
    const firstN = shotsWithImage.slice(0, FIRST_N_SHOTS);
    const lastN = shotsWithImage.slice(-LAST_N_SHOTS);

    const firstIndices = new Set(firstN.map((a) => a.shotIndex));
    const lastIndices = new Set(lastN.map((a) => a.shotIndex));
    const middle = shotsWithImage.filter(
      (item) => !firstIndices.has(item.shotIndex) && !lastIndices.has(item.shotIndex),
    );

    const shuffled = [...middle].sort(() => Math.random() - 0.5);
    const randomPicks = shuffled.slice(0, MIDDLE_RANDOM_SHOTS);

    // 按原始顺序排序，保持 shotResults 与检查顺序一致
    const selected = [...firstN, ...randomPicks, ...lastN]
      .sort((a, b) => a.shotIndex - b.shotIndex);

    return selected;
  }

  private selectVideoShotsToCheck(
    shots: ScriptShot[],
  ): Array<{ shot: ScriptShot; shotIndex: number }> {
    const shotsWithVideo = shots
      .map((shot: ScriptShot, index: number) => ({ shot, shotIndex: index }))
      .filter((item) => item.shot.videoUrl);

    if (shotsWithVideo.length === 0) {
      // 没有视频时也返回所有分镜，便于逐镜输出 "未生成视频" warning
      return shots
        .map((shot: ScriptShot, index: number) => ({ shot, shotIndex: index }))
        .slice(0, MAX_CHECK_SHOTS);
    }

    if (shotsWithVideo.length <= 6) {
      return shotsWithVideo;
    }

    const firstN = shotsWithVideo.slice(0, FIRST_N_SHOTS);
    const lastN = shotsWithVideo.slice(-LAST_N_SHOTS);

    const firstIndices = new Set(firstN.map((a) => a.shotIndex));
    const lastIndices = new Set(lastN.map((a) => a.shotIndex));
    const middle = shotsWithVideo.filter(
      (item) => !firstIndices.has(item.shotIndex) && !lastIndices.has(item.shotIndex),
    );

    const shuffled = [...middle].sort(() => Math.random() - 0.5);
    const randomPicks = shuffled.slice(0, MIDDLE_RANDOM_SHOTS);

    const selected = [...firstN, ...randomPicks, ...lastN]
      .sort((a, b) => a.shotIndex - b.shotIndex);

    return selected;
  }

  private extractProductImages(refImages: string[]): string[] {
    return refImages.filter((url: string) => url && url.length > 0);
  }

  private extractCharacterImages(character: Character): string[] {
    const seen = new Set<string>();
    const urls: string[] = [];
    const candidates = [
      character.frontImageUrl,
      character.sideImageUrl,
      character.backImageUrl,
      character.threeViewImageUrl,
      character.avatar,
    ];
    for (const u of candidates) {
      const trimmed = String(u ?? '').trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        urls.push(trimmed);
      }
    }
    return urls;
  }

  private buildScriptContext(script: Script): string {
    const lines: string[] = [
      `- 脚本编号: ${script.code}`,
      `- 类目: ${script.category}`,
      `- 市场: ${script.market}`,
      `- 时长: ${script.duration}`,
      `- 钩子类型: ${script.hookType}`,
      `- 质量等级: ${script.quality}`,
      '',
    ];

    // 国家段：本地化信息
    const loc = script.localization;
    if (loc) {
      const locParts: string[] = [];
      if (loc.narrationLanguage) locParts.push(`旁白语言：${loc.narrationLanguage}`);
      if (loc.subtitleLanguage) locParts.push(`字幕语言：${loc.subtitleLanguage}`);
      if (loc.nationality) locParts.push(`人物国籍：${loc.nationality}`);
      if (loc.sceneStyle) locParts.push(`场景风格：${loc.sceneStyle}`);
      if (loc.voiceTimbre) locParts.push(`音色：${loc.voiceTimbre}`);
      if (loc.subtitleStyle) locParts.push(`字幕样式：${loc.subtitleStyle}`);
      if (loc.subtitleAnimation) locParts.push(`字幕动画：${loc.subtitleAnimation}`);
      if (loc.speechRate) locParts.push(`语速：${loc.speechRate}`);
      if (Array.isArray(loc.highlights) && loc.highlights.length > 0) {
        locParts.push(`重点词高亮：${loc.highlights.join('、')}`);
      }
      // 贴纸：localization.stickers 优先，stickerConfig 兜底
      if (Array.isArray(loc.stickers) && loc.stickers.length > 0) {
        const stickerStr = loc.stickers
          .map((s: { type?: string; text?: string; position?: string }) => {
            const parts: string[] = [];
            if (s.type) parts.push(s.type);
            if (s.text) parts.push(`「${s.text}」`);
            if (s.position) parts.push(`位置${s.position}`);
            return parts.join(' ');
          })
          .filter(Boolean);
        if (stickerStr.length > 0) {
          locParts.push(`贴纸：${stickerStr.join('；')}`);
        }
      } else if (script.stickerConfig && typeof script.stickerConfig === 'object') {
        const sc = script.stickerConfig as Record<string, unknown>;
        const scKeys = Object.keys(sc).filter((k: string) => {
          const v = sc[k];
          return v !== undefined && v !== null && v !== '';
        });
        if (scKeys.length > 0) {
          locParts.push(`贴纸类型：${scKeys.join('、')}`);
        }
      }
      if (locParts.length > 0) {
        lines.push('【市场本地化】');
        for (const p of locParts) {
          lines.push(`- ${p}`);
        }
        lines.push('');
      }
    }

    lines.push('【分镜列表】');
    for (const shot of script.shots) {
      lines.push(
        `- ${shot.shotNo} [${shot.shotType}]: ${shot.description} 台词: ${shot.dialogueChinese || shot.dialogueOriginal || '无'}`,
      );
    }
    return lines.join('\n');
  }

  // ====== 数据读取 ======

  private async getScript(idOrCode: string): Promise<Script> {
    let rows: ScriptRow[] = [];
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCode);
    if (isUuid) {
      rows = await this.db
        .select()
        .from(scripts)
        .where(eq(scripts.id, idOrCode))
        .limit(1);
    }
    if (rows.length === 0) {
      rows = await this.db
        .select()
        .from(scripts)
        .where(eq(scripts.code, idOrCode))
        .limit(1);
    }

    if (rows.length === 0) {
      throw new NotFoundException('脚本不存在');
    }

    const row = rows[0];
    return {
      id: row.id,
      code: row.code,
      source: row.source,
      category: row.category,
      market: row.market,
      duration: row.duration,
      hookType: row.hookType,
      quality: row.quality,
      masterStructure: row.masterStructure as Script['masterStructure'],
      localization: row.localization as Script['localization'],
      beforeAfter: row.beforeAfter,
      shots: row.shots as ScriptShot[],
      fullNarration: row.fullNarration,
      negativePrompts: row.negativePrompts as string[],
      relatedProductCode: row.relatedProductCode,
      referenceVideo: row.referenceVideo,
      referenceVideoUrl: row.referenceVideoUrl,
      characterId: row.characterId ?? undefined,
      characterName: row.characterName || undefined,
      title: row.title ?? '',
      description: row.description ?? '',
      status: row.status ?? 'succeeded',
      callToAction: row.callToAction ?? '',
      stickerConfig: (row.stickerConfig ?? {}) as Script['stickerConfig'],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async getProductByCode(code: string): Promise<Product | null> {
    const rows: ProductRow[] = await this.db
      .select()
      .from(products)
      .where(eq(products.code, code))
      .limit(1);

    if (rows.length === 0) return null;

    const row = rows[0];
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      category: row.category,
      sellingPoints: row.sellingPoints as string[],
      targetAudience: row.targetAudience,
      painPoints: row.painPoints,
      uniqueSellingPoint: row.uniqueSellingPoint,
      material: row.material,
      sizeSpec: row.sizeSpec,
      recommendedScene: row.recommendedScene ?? '',
      howToUse: row.howToUse,
      hookType: row.hookType,
      negativeConstraints: row.negativeConstraints,
      refImages: row.refImages as string[],
      styleTags: (row.styleTags ?? []) as string[],
      shortVideoScore: row.shortVideoScore ?? 3,
      visualImpactScore: row.visualImpactScore ?? 3,
      description: row.description ?? '',
      extractStatus: ((row as { extractStatus?: string }).extractStatus ?? 'success') as Product['extractStatus'],
      extractErrorMsg: (row as { extractErrorMsg?: string }).extractErrorMsg ?? '',
      cost: row.cost != null ? Number(row.cost) : 0,
      functionDesc: (row as { functionDesc?: string }).functionDesc ?? '',
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async getCharacter(id: string): Promise<Character> {
    const rows: CharacterRow[] = await this.db
      .select()
      .from(characters)
      .where(eq(characters.id, id))
      .limit(1);

    if (rows.length === 0) {
      throw new NotFoundException('人物不存在');
    }

    const item = rows[0];
    return {
      id: item.id,
      name: item.name,
      description: item.description,
      avatar: item.avatar,
      source: item.source,
      relatedProductCode: item.relatedProductCode,
      relatedScriptCode: item.relatedScriptCode,
      frontImageUrl: item.frontImageUrl,
      sideImageUrl: item.sideImageUrl,
      backImageUrl: item.backImageUrl,
      threeViewImageUrl: item.threeViewImageUrl,
      featureDescription: item.featureDescription,
      generationModel: item.generationModel,
      generationPrompt: item.generationPrompt,
      generationError: item.generationError,
      isRecommended: item.isRecommended,
      market: item.market ?? 'vn',
      styleTags: (item.styleTags ?? []) as string[],
      vibe: item.vibe ?? '',
      uploadSource: ((item as { uploadSource?: string }).uploadSource ?? 'ai_generated') as Character['uploadSource'],
      uploadedImages: ((item as { uploadedImages?: CharacterUploadedImages }).uploadedImages) ?? {},
      characterProfile: (item.characterProfile as CharacterProfile | undefined) ?? {},
      code: (item as { code?: string }).code ?? '',
      modelInfo: (item as { modelInfo?: string }).modelInfo ?? '',
      country: (item as { country?: string }).country ?? item.market ?? 'vn',
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };
  }

  private async getModelForTask(checkLevel: 'image' | 'video'): Promise<string> {
    const taskType = checkLevel === 'video' ? 'vision_consistency_video' : 'vision_consistency_image';
    try {
      const binding = await this.unifiedAiService.getTaskBinding(taskType);
      return binding.primaryModel || 'unknown';
    } catch (err) {
      this.logger.error('获取模型绑定失败', err instanceof Error ? err.stack : String(err));
      return 'unknown';
    }
  }

  // ====== 结果转换 ======

  private toResult(
    row: CheckRow,
    shotResults: ConsistencyCheckShotResult[],
    summary: {
      overallScore: number;
      characterConsistencyScore: number;
      productConsistencyScore: number;
      scriptAlignmentScore: number;
      imageQualityScore: number;
      overallIssues: ConsistencyCheckResult['overallIssues'];
      canSubmit: boolean;
      warningsToConfirm: string[];
      videoConsistencyScore?: number;
    },
    checkLevel: 'image' | 'video' = 'image',
  ): ConsistencyCheckResult {
    return {
      id: row.id,
      scriptId: row.scriptId,
      productCode: row.productCode,
      characterId: row.characterId ?? undefined,
      overallScore: summary.overallScore,
      characterConsistencyScore: summary.characterConsistencyScore,
      productConsistencyScore: summary.productConsistencyScore,
      scriptAlignmentScore: summary.scriptAlignmentScore,
      imageQualityScore: summary.imageQualityScore,
      status: row.status as ConsistencyCheckResult['status'],
      model: row.model,
      errorMessage: row.errorMessage,
      shotResults,
      overallIssues: summary.overallIssues,
      canSubmit: summary.canSubmit,
      warningsToConfirm: summary.warningsToConfirm,
      checkLevel,
      videoConsistencyScore: summary.videoConsistencyScore,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private rowToResult(row: CheckRow): ConsistencyCheckResult {
    const detail = (row.detail ?? {}) as Record<string, unknown>;
    const shotResults =
      (detail.shotResults as ConsistencyCheckShotResult[]) ?? [];
    const overallIssues =
      (detail.overallIssues as ConsistencyCheckResult['overallIssues']) ?? [];
    const canSubmit = (detail.canSubmit as boolean) ?? false;
    const warningsToConfirm =
      (detail.warningsToConfirm as string[]) ?? [];
    const checkLevel =
      (detail.checkLevel as 'image' | 'video') ?? 'image';
    const videoConsistencyScore =
      typeof detail.videoConsistencyScore === 'number'
        ? detail.videoConsistencyScore
        : undefined;

    return {
      id: row.id,
      scriptId: row.scriptId,
      productCode: row.productCode,
      characterId: row.characterId ?? undefined,
      overallScore: row.overallScore,
      characterConsistencyScore: row.characterConsistencyScore,
      productConsistencyScore: row.productConsistencyScore,
      scriptAlignmentScore: row.scriptAlignmentScore,
      imageQualityScore: row.imageQualityScore,
      status: row.status as ConsistencyCheckResult['status'],
      model: row.model,
      errorMessage: row.errorMessage,
      shotResults,
      overallIssues,
      canSubmit,
      warningsToConfirm,
      checkLevel,
      videoConsistencyScore,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
