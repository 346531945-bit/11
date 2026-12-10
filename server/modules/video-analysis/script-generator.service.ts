import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { extractJsonFromText } from '@server/common/utils/json-extract.util';
import { normalizeLocalization } from '@server/common/normalize/jsonb-normalize';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import {
  MARKET_LANGUAGES,
  MARKET_TTS_LANGUAGES,
  MARKET_NATIONALITIES,
  DEFAULT_MARKET,
  resolveMarket,
  type AiTaskType,
  type GenerateScriptResponse,
  type Localization,
  type MasterStructure,
  type Product,
  type ScriptShot,
  type VideoAnalysisStructure,
} from '@shared/api.interface';

/**
 * 单个脚本生成的输入参数
 */
export interface GenerateViralScriptOptions {
  /** 目标产品 */
  product: Product;
  /** 参考视频分析结构 */
  structure: VideoAnalysisStructure;
  /** 参考视频链接 */
  referenceVideoUrl?: string;
  /** 市场（脚本目标市场，影响旁白/字幕语言和人物国籍） */
  market?: string;
  /** 模型温度，默认 0.7 */
  temperature?: number;
  /** 模型覆盖，不传走绑定主备链 */
  modelOverride?: string;
}

/**
 * 爆款结构脚本生成公共服务
 *
 * 职责：基于"视频分析结构 + 产品信息"生成同结构、同节奏的中文带货短视频脚本。
 * 采用三段式模板组织输出：国家语言模块（中文/中国）/ 人物形象模块（可选） / 内容模块。
 * 封装 prompt 构造 → AI 调用 → JSON 解析 → 字段归一化的完整链路。
 *
 * 适用场景：
 * - 爆款复刻（viral-recreation）的脚本生成
 * - 创意采集（creative-tracking）的脚本生成（需自定义 prompt 模板）
 *
 * 注意：creative-tracking 的脚本 prompt 风格差异较大（博主分享风、硬广禁令、
 * 外部编号、9 项分镜字段等），由调用方通过 customPromptBuilder 注入自定义 prompt。
 */
@Injectable()
export class ScriptGeneratorService {
  private readonly logger = new Logger(ScriptGeneratorService.name);

  constructor(private readonly unifiedAiService: UnifiedAiService) {}

  /**
   * 生成单条爆款复刻风格脚本（带货口播 + 标准结构）
   */
  async generateViralReplicationScript(
    options: GenerateViralScriptOptions,
  ): Promise<GenerateScriptResponse> {
    const { product, structure, referenceVideoUrl, temperature = 0.7, modelOverride } = options;
    const scriptMarket = resolveMarket(options.market);

    const prompt = this.buildViralReplicationPrompt(
      product,
      structure,
      scriptMarket,
      referenceVideoUrl,
    );

    const aiResult = await this.unifiedAiService.callChat(
      'text_viral_script_generate',
      [{ role: 'user', content: prompt }],
      { temperature, model: modelOverride },
    );

    const text = aiResult.result?.text || '';
    if (!text) {
      throw new BadRequestException('脚本生成模型返回为空');
    }

    const parsed = extractJsonFromText(text) as Record<string, unknown> | null;
    if (!parsed) {
      throw new BadRequestException('脚本生成结果解析失败');
    }

    return this.normalizeViralReplicationResult(
      parsed,
      product,
      structure,
      scriptMarket,
      referenceVideoUrl,
    );
  }

  /**
   * 构造爆款复刻风格的脚本生成 prompt
   */
  private buildViralReplicationPrompt(
    product: Product,
    structure: VideoAnalysisStructure,
    scriptMarket: string,
    referenceVideoUrl?: string,
  ): string {
    const shots = structure.shots || [];
    const sellingPoints = (product.sellingPoints || []).join('、');
    const effectiveMarket = resolveMarket(scriptMarket);
    const targetLanguage = MARKET_LANGUAGES[effectiveMarket] ?? '越南语';
    const nationality = MARKET_NATIONALITIES[effectiveMarket] ?? '越南';

    return [
      '你是一位资深电商短视频脚本专家，擅长将爆款视频的创意结构迁移到新产品上。',
      '请基于下面的【爆款视频结构分析】和【目标产品信息】，',
      '生成一个同结构、同节奏、但针对新产品的带货短视频脚本。',
      '',
      '【输出结构（三段式）】',
      '一、国家语言模块',
      `  - 旁白语言：必须使用${targetLanguage}`,
      `  - 字幕语言：必须使用${targetLanguage}`,
      `  - 国籍：人物国籍为${nationality}`,
      '  - 人物形象设定：外形气质、穿衣风格、人设定位',
      '  - 场景风格：拍摄场景与视觉氛围',
      '  - 配音音色：推荐配音风格',
      '  - 字幕样式：字幕的视觉样式',
      '  - 字幕动画：字幕出现的动画效果（如 fade/pop/typewriter）',
      '  - 语速：口播语速（慢速/中速/快速）',
      '  - 重点词高亮：需要特别强调的关键词数组',
      '  - 贴纸配置：视频中出现的卖点贴纸/价格贴纸/气泡贴纸数组（可为空）',
      '',
      '二、内容模块',
      '  - 核心创意与钩子设计',
      '  - 产品卖点呈现顺序',
      '  - 分镜脚本（每镜含画面描述、动作、表情、口播台词、字幕、音效）',
      '  - CTA 行动号召文案',
      '',
      '【目标产品信息】',
      `产品名称：${product.name}`,
      `产品类目：${product.category}`,
      `产品卖点：${sellingPoints}`,
      `目标受众：${product.targetAudience}`,
      `痛点：${product.painPoints}`,
      `独特卖点：${product.uniqueSellingPoint}`,
      `尺码规格：${product.sizeSpec || '暂无'}`,
      `推荐拍摄场景：${product.recommendedScene || '暂无'}`,
      `使用方法：${product.howToUse || '暂无'}`,
      `产品描述：${product.description || '暂无'}`,
      `开头钩子类型：${product.hookType || '暂无'}`,
      `负面约束/禁忌：${product.negativeConstraints || '暂无'}`,
      `材质：${product.material}`,
      '',
      '【爆款视频结构分析（创意参考骨架）】',
      `钩子类型：${structure.hookType}`,
      `整体结构：${structure.overallStructure}`,
      `镜头数量：${structure.shotCount}`,
      `镜头语言：${structure.lensLanguage}`,
      `转场风格：${structure.transitionStyle}`,
      `BGM 风格：${structure.bgmStyle}`,
      `原视频卖点：${(structure.sellingPoints || []).join('、')}`,
      `痛点切入：${(structure.painPoints || []).join('、')}`,
      `整体节奏：${structure.pacing}`,
      `关键时间点：${(structure.keyMoments || []).join('、')}`,
      `口播风格：${structure.dialogueStyle}`,
      `行动号召：${structure.callToAction}`,
      '',
      `参考镜头数：${shots.length} 个`,
      '',
      '【输出要求】',
      '必须输出合法的 JSON 对象，不要任何多余的文字、解释、标记或代码块。直接输出 JSON 对象本身。',
      `脚本语言（旁白、字幕、台词等）必须使用${targetLanguage}，严禁使用其他语言。`,
      'JSON 必须包含以下字段：',
      '1. title：脚本标题（一句话概括脚本核心创意）',
      '2. description：脚本描述（2-3句话说明这个脚本讲什么、适合什么类型产品）',
      '3. category：产品类目（字符串，使用产品实际类目）',
      '4. market：市场（字符串）',
      '5. duration：视频时长（字符串，如 "30s"）',
      '6. hookType：钩子类型（字符串，参考原视频风格，适配新产品）',
      '7. quality：质量等级（字符串，固定为 "普通"）',
      '8. relatedProductCode：产品编码（字符串）',
      '9. referenceVideo：参考视频说明（字符串）',
      '10. referenceVideoUrl：参考视频链接（字符串，可为空）',
      '11. masterStructure：主结构对象，包含：',
      '    - hookType（钩子类型）',
      '    - overallStructure（整体结构）',
      '    - shotCount（镜头数量）',
      '    - lensLanguage（镜头语言）',
      '    - transitionStyle（转场风格）',
      '    - bgmStyle（BGM风格）',
      '    - kenBurns（是否启用 Ken Burns 运镜，布尔值，默认 true）',
      '12. localization：本地化对象，包含：',
      '    - narrationLanguage（旁白语言，字符串）',
      '    - subtitleLanguage（字幕语言，字符串）',
      '    - nationality（国籍，字符串）',
      '    - characterSetting（人物形象设定，字符串）',
      '    - sceneStyle（场景风格，字符串）',
      '    - voiceTimbre（配音音色，字符串）',
      '    - subtitleStyle（字幕样式，字符串）',
      '    - subtitleAnimation（字幕动画，字符串，如 "fade"/"pop"/"typewriter"）',
      '    - speechRate（语速，字符串）',
      '    - highlights（重点词高亮数组，2-5个关键词）',
      '    - stickers（贴纸配置数组，可为空）',
      '13. callToAction：CTA 行动号召文案（字符串）',
      '14. stickerConfig：贴纸配置对象（包含 priceSticker、badges、bubbles，可为空对象）',
      '15. beforeAfter：前后对比（字符串）',
      '16. fullNarration：完整口播文案（字符串）',
      '17. negativePrompts：负面提示词数组（字符串数组，3-5 条）',
      '18. shots：分镜数组，每个镜头包含：',
      '    - shotNo：镜头编号（如 "1"）',
      '    - duration：时长（秒，如 "3"）',
      '    - shotType：镜头类型',
      '    - shotAngle：镜头角度（特写/中景/全景/正面/侧面/背面等）',
      '    - transition：转场方式（硬切/淡入淡出/叠化/缩放/左推等）',
      '    - description：画面描述（描述新产品在该镜头下的展示方式）',
      '    - action：动作描述（人物或产品的动作）',
      '    - expression：表情描述（人物的表情状态）',
      '    - dialogueOriginal：口播原文',
      '    - dialogueChinese：口播原文（与 dialogueOriginal 一致即可）',
      '    - subtitle：字幕内容（精简版）',
      '    - soundEffect：音效描述（该镜头的音效或环境音，可为 "无"）',
      '',
      '注意：保留原视频的创意节奏和结构骨架，但产品信息、卖点话术、场景人物全部替换为目标产品。',
      '话术风格要像爆款带货视频，口语化、有感染力、节奏明快。',
    ].join('\n');
  }

  /**
   * 归一化爆款复刻风格的脚本生成结果
   */
  private normalizeViralReplicationResult(
    parsed: Record<string, unknown>,
    product: Product,
    structure: VideoAnalysisStructure,
    scriptMarket: string,
    referenceVideoUrl?: string,
  ): GenerateScriptResponse {
    const shotsRaw = parsed.shots as unknown[] | undefined;
    const shotsResult: ScriptShot[] = Array.isArray(shotsRaw)
      ? shotsRaw.map((s: unknown): ScriptShot => {
          const obj = s as Record<string, unknown>;
          return {
            shotNo: String(obj.shotNo ?? ''),
            duration: String(obj.duration ?? ''),
            shotType: String(obj.shotType ?? ''),
            shotAngle: String(obj.shotAngle ?? ''),
            transition: String(obj.transition ?? '硬切'),
            description: String(obj.description ?? ''),
            action: String(obj.action || '自然站立'),
            expression: String(obj.expression || '自然'),
            dialogueOriginal: String(obj.dialogueOriginal ?? ''),
            dialogueChinese: String(obj.dialogueChinese ?? ''),
            subtitle: String(obj.subtitle ?? ''),
            soundEffect: String(obj.soundEffect || '无'),
            audioUrl: '',
            audioDuration: 0,
            audioModel: '',
            audioLanguage: '',
            videoUrl: '',
            videoModel: '',
            videoError: '',
          };
        })
      : [];

    const masterRaw =
      (parsed.masterStructure as Record<string, unknown>) || {};
    const localizationRaw =
      (parsed.localization as Record<string, unknown>) || {};

    // 用 normalizeLocalization 做保底（字段缺失时补空字符串/空数组）
    const normalizedLoc = normalizeLocalization(localizationRaw);
    const effectiveMarket = resolveMarket(scriptMarket);
    const targetLanguage = MARKET_LANGUAGES[effectiveMarket] ?? '越南语';
    const nationality = MARKET_NATIONALITIES[effectiveMarket] ?? '越南';

    // market 保底：从入参取，确保一致性
    const resultMarket = effectiveMarket;
    // localization 保底：旁白/字幕语言、国籍从 market 映射补齐
    const localization: Localization = {
      ...normalizedLoc,
      narrationLanguage: normalizedLoc.narrationLanguage || targetLanguage,
      subtitleLanguage: normalizedLoc.subtitleLanguage || targetLanguage,
      nationality: normalizedLoc.nationality || nationality,
    };

    // 注：callToAction / stickerConfig / kenBurns / subtitleAnimation 等字段
    // GenerateScriptResponse 暂未声明，通过 as unknown as 绕过类型检查，
    // 后续主流程对齐 shared 时再补类型。
    const result = {
      code: '',
      category: String(parsed.category || product.category),
      market: resultMarket,
      duration: String(parsed.duration || '30s'),
      hookType: String(parsed.hookType || structure.hookType),
      quality: String(parsed.quality || '普通'),
      title: String(parsed.title || ''),
      description: String(parsed.description || ''),
      relatedProductCode: product.code,
      referenceVideo: '爆款复刻参考视频',
      referenceVideoUrl: referenceVideoUrl || '',
      characterId: undefined,
      characterName: '',
      masterStructure: {
        hookType: String(masterRaw.hookType || structure.hookType),
        overallStructure: String(
          masterRaw.overallStructure || structure.overallStructure,
        ),
        shotCount: String(masterRaw.shotCount || structure.shotCount),
        lensLanguage: String(masterRaw.lensLanguage || structure.lensLanguage),
        transitionStyle: String(
          masterRaw.transitionStyle || structure.transitionStyle,
        ),
        bgmStyle: String(masterRaw.bgmStyle || structure.bgmStyle),
        kenBurns: masterRaw.kenBurns !== false,
      },
      localization,
      callToAction: String(parsed.callToAction || ''),
      stickerConfig: {},
      beforeAfter: String(parsed.beforeAfter || ''),
      shots: shotsResult,
      fullNarration: String(parsed.fullNarration || ''),
      negativePrompts: (parsed.negativePrompts as string[]) || [],
    };

    return result as unknown as GenerateScriptResponse;
  }

  /**
   * 自定义 prompt 的底层脚本生成方法
   *
   * 适用于 prompt 风格与默认模板差异较大的场景（如 creative-tracking 的博主分享风）。
   * 调用方自行构造 messages，本方法负责调用 AI + 提取 JSON。
   *
   * @param messages 完整的对话消息数组
   * @param temperature 模型温度，默认 0.8
   * @returns 解析后的 JSON 对象
   */
  async generateWithCustomPrompt(
    messages: Array<{ role: string; content: string }>,
    temperature = 0.8,
    modelOverride?: string,
    taskType: string = 'text_viral_custom_prompt',
  ): Promise<Record<string, unknown>> {
    const aiResult = await this.unifiedAiService.callChat(
      taskType as AiTaskType,
      messages,
      { temperature, model: modelOverride },
    );

    const rawText = aiResult.result?.text || '';
    if (!rawText) {
      throw new BadRequestException('脚本生成模型返回内容为空');
    }

    const parsed = extractJsonFromText(rawText) as Record<string, unknown> | null;
    if (!parsed) {
      throw new BadRequestException('脚本生成结果解析失败');
    }

    return parsed;
  }

  /**
   * 归一化分镜字段（通用工具方法，确保 9 项字段齐全，不足则兜底）
   */
  normalizeShots(
    shotsRaw: unknown[] | undefined,
    options: {
      maxShots?: number;
      defaultShotType?: string;
      defaultShotAngle?: string;
      defaultDuration?: string;
      defaultAction?: string;
      defaultExpression?: string;
      defaultSoundEffect?: string;
      defaultTransition?: string;
      emptyDialogueLabel?: string;
    } = {},
  ): ScriptShot[] {
    const {
      maxShots = 6,
      defaultShotType = '固定镜头',
      defaultShotAngle = '中景',
      defaultDuration = '5s',
      defaultAction = '自然站立',
      defaultExpression = '自然',
      defaultSoundEffect = '无',
      defaultTransition = '切',
      emptyDialogueLabel = '无口播/纯画面',
    } = options;

    if (!Array.isArray(shotsRaw)) return [];

    return shotsRaw.slice(0, maxShots).map(
      (s: unknown, idx: number): ScriptShot => {
        const obj = s as Record<string, unknown>;
        const shotNo =
          typeof obj.shotNo === 'string' && obj.shotNo
            ? obj.shotNo
            : String(idx + 1);
        const dialogueOriginal =
          typeof obj.dialogueOriginal === 'string' && obj.dialogueOriginal
            ? obj.dialogueOriginal
            : emptyDialogueLabel;
        const dialogueChinese =
          typeof obj.dialogueChinese === 'string' && obj.dialogueChinese
            ? obj.dialogueChinese
            : emptyDialogueLabel;
        return {
          shotNo,
          duration:
            typeof obj.duration === 'string'
              ? obj.duration
              : defaultDuration,
          shotType:
            typeof obj.shotType === 'string'
              ? obj.shotType
              : defaultShotType,
          shotAngle:
            typeof obj.shotAngle === 'string'
              ? obj.shotAngle
              : defaultShotAngle,
          description:
            typeof obj.description === 'string' ? obj.description : '',
          action: typeof obj.action === 'string' ? obj.action : defaultAction,
          expression:
            typeof obj.expression === 'string'
              ? obj.expression
              : defaultExpression,
          dialogueOriginal,
          dialogueChinese,
          subtitle:
            typeof obj.subtitle === 'string'
              ? obj.subtitle
              : dialogueOriginal,
          soundEffect:
            typeof obj.soundEffect === 'string'
              ? obj.soundEffect
              : defaultSoundEffect,
          transition:
            typeof obj.transition === 'string'
              ? obj.transition
              : defaultTransition,
        };
      },
    );
  }

  /**
   * 合并负面提示词（模型输出 + 固定必加项，去重）
   */
  mergeNegativePrompts(
    modelNegatives: string[],
    fixedNegatives: string[],
  ): string[] {
    const merged: string[] = [...modelNegatives];
    for (const neg of fixedNegatives) {
      if (
        !merged.some(
          (n: string) => n.toLowerCase() === neg.toLowerCase(),
        )
      ) {
        merged.push(neg);
      }
    }
    return merged;
  }

  /**
   * 从分析结构中提取目标市场，解析失败返回默认 vn
   * （保留给创意采集等仍按市场路由的调用方使用，爆款复刻不走此路径）
   */
  resolveTargetMarket(structure: VideoAnalysisStructure): string {
    return resolveMarket(structure.targetMarket) || DEFAULT_MARKET;
  }

  /**
   * 获取目标市场对应的语言代码
   * （保留给创意采集等仍按市场路由的调用方使用）
   */
  getMarketLanguage(market: string): string {
    return MARKET_LANGUAGES[market as keyof typeof MARKET_LANGUAGES] || '越南语';
  }

  /**
   * 获取目标市场对应的 TTS 语言代码
   * （保留给创意采集等仍按市场路由的调用方使用）
   */
  getMarketTtsLanguage(market: string): string {
    return (
      MARKET_TTS_LANGUAGES[market as keyof typeof MARKET_TTS_LANGUAGES] ||
      'vi'
    );
  }
}
