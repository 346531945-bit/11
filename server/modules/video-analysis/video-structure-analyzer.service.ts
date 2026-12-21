import { existsSync } from 'fs';
import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { FileService } from '@server/selfhosted/platform.module';
import { extractJsonFromText } from '@server/common/utils/json-extract.util';
import { parseInternalFilePath } from '@server/common/utils/file-path.util';
import { normalizeVideoAnalysisStructure } from '@server/common/normalize/jsonb-normalize';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import { VideoProcessingService } from '../ai-service/video-processing.service';
import {
  type AiTaskType,
  type AsrResult,
  type VideoAnalysisStructure,
} from '@shared/api.interface';

/**
 * ASR 处理结果
 */
export interface AsrProcessingResult {
  /** ASR 全文 */
  asrText: string;
  /** ASR 结构化结果（含 segments 等） */
  asrResult: AsrResult | null;
  /** ASR 状态：success / no_audio / failed */
  asrStatus: 'success' | 'no_audio' | 'failed';
  /** ASR 失败时的错误信息 */
  asrError: string;
}

/**
 * 视频结构分析的 prompt 模板配置
 */
export interface AnalysisPromptConfig {
  /** 系统/角色说明 */
  systemIntro: string;
  /** 输出字段说明数组 */
  outputFields: string[];
  /** ASR 存在时的额外说明 */
  asrSupplement: string;
}

/**
 * 视频结构分析输入参数
 */
export interface AnalyzeVideoOptions {
  /** 抽帧数量，默认 8 */
  frameCount?: number;
  /** 分析 prompt 模板配置，不传使用默认带货结构分析模板 */
  promptConfig?: AnalysisPromptConfig;
  /** 是否需要返回完整 VideoAnalysisStructure（含 asrResult/narrationOriginal），默认 true */
  enrichStructure?: boolean;
  /** ASR 模型覆盖 */
  asrModel?: string;
  /** ASR 任务类型（细粒度绑定用），默认 audio_transcription */
  asrTaskType?: string;
  /** 视频理解模型覆盖 */
  videoUnderstandingModel?: string;
  /** 视频理解任务类型（细粒度绑定用），默认 video_understanding */
  videoUnderstandingTaskType?: string;
  /** 纯文本降级分析任务类型（细粒度绑定用），默认 script_generation */
  textAnalysisTaskType?: string;
  /** 上传端预填的视频时长（秒），ffprobe/ffmpeg 探测失败时兜底 */
  duration?: number;
}

/**
 * 视频结构分析输出
 */
export interface VideoAnalysisResult {
  /** 抽帧 base64 列表 */
  frames: string[];
  /** ASR 处理结果 */
  asr: AsrProcessingResult;
  /** 视频分析结构化结果 */
  structure: VideoAnalysisStructure;
  /** 视觉分析是否可用（抽帧+视频理解成功则为 true） */
  visualAvailable: boolean;
  /** 视觉不可用的原因 */
  visualUnavailableReason: string;
}

/**
 * 视频结构分析公共服务
 *
 * 职责：封装"抽帧 → ASR 转写 → 多模态视觉分析 → JSON 解析"的完整链路。
 * 调用方只需要传入视频源和 prompt 模板，拿到统一结构的分析结果。
 *
 * 适用场景：
 * - 爆款复刻（viral-recreation）的视频结构拆解
 * - 创意采集（creative-tracking）的创意结构拆解
 * - 其他需要"视频 → 结构化分析"的业务场景
 */
@Injectable()
export class VideoStructureAnalyzerService {
  private readonly logger = new Logger(VideoStructureAnalyzerService.name);

  constructor(
    private readonly unifiedAiService: UnifiedAiService,
    private readonly videoProcessingService: VideoProcessingService,
    private readonly fileService: FileService,
  ) {}

  /**
   * 解析视频源地址：内部文件路径 → signed URL，外部 URL 直接返回
   */
  async resolveVideoSource(
    videoUrl: string,
    videoFilePath: string,
  ): Promise<string> {
    const INTERNAL_PATH_PATTERNS = [
      /^\/spark\/app\/[^/]+\/runtime\/api\/v1\/storage\/object\/([^/]+)\/(.+)$/,
      /^\/runtime\/api\/v1\/storage\/object\/([^/]+)\/(.+)$/,
      /^\/api\/v1\/storage\/object\/([^/]+)\/(.+)$/,
    ];

    if (videoUrl) {
      for (const pattern of INTERNAL_PATH_PATTERNS) {
        const match = videoUrl.match(pattern);
        if (match) {
          const bucketId = match[1];
          const filePath = match[2];
          const signedUrl = await this.fileService
            .from(bucketId)
            .createSignedUrl(filePath, 3600);
          if (signedUrl) return signedUrl;
        }
      }
      if (videoUrl.startsWith('http://') || videoUrl.startsWith('https://')) {
        return videoUrl;
      }
    }

    if (videoFilePath) {
      // 本地盘已存在的绝对路径直接放行（自托管上传场景），交由下游拷贝/抽帧读取
      if (videoFilePath.startsWith('/') && existsSync(videoFilePath)) {
        return videoFilePath;
      }
      const parsed = parseInternalFilePath(videoFilePath);
      if (!parsed) {
        throw new BadRequestException(
          `无法解析视频文件路径: ${videoFilePath.slice(0, 100)}`,
        );
      }
      const signedUrl = await this.fileService
        .from(parsed.bucketId)
        .createSignedUrl(parsed.filePath, 3600);
      if (signedUrl) return signedUrl;
    }

    if (videoUrl) return videoUrl;

    throw new BadRequestException('视频地址不能为空');
  }

  /**
   * 从视频抽帧
   */
  async extractFrames(
    sourceUrl: string,
    frameCount: number,
    fallbackDuration = 0,
  ): Promise<string[]> {
    const frameResult = await this.videoProcessingService.extractFramesAsBase64(
      sourceUrl,
      frameCount,
      fallbackDuration,
    );
    const frames: string[] = frameResult?.frames || [];
    if (frames.length === 0) {
      throw new BadRequestException('视频抽帧失败，未提取到有效帧，请检查视频文件');
    }
    return frames;
  }

  /**
   * 执行 ASR 语音转写
   */
  async transcribeAudio(
    sourceUrl: string,
    options?: { model?: string; taskType?: string },
  ): Promise<AsrProcessingResult> {
    const result: AsrProcessingResult = {
      asrText: '',
      asrResult: null,
      asrStatus: 'no_audio',
      asrError: '',
    };

    const taskType = options?.taskType ?? 'audio_transcription';

    try {
      const audioData =
        await this.videoProcessingService.extractAudioFromUrl(sourceUrl);
      if (
        audioData?.audioBuffer &&
        audioData.audioBuffer.length > 0 &&
        audioData.hasAudio
      ) {
        const asrAiResult = await this.unifiedAiService.callAsr(
          taskType as AiTaskType,
          audioData.audioBuffer,
          'mp3',
          { responseFormat: 'verbose_json', model: options?.model },
        );
        if (asrAiResult.success && asrAiResult.result) {
          result.asrResult = asrAiResult.result;
          result.asrText = asrAiResult.result.text || '';
          result.asrStatus = 'success';
        } else {
          result.asrStatus = 'failed';
          result.asrError = 'ASR 返回结果为空';
        }
      } else {
        result.asrStatus = 'no_audio';
      }
    } catch (asrErr) {
      result.asrStatus = 'failed';
      result.asrError = asrErr instanceof Error ? asrErr.message : String(asrErr);
    }

    return result;
  }

  /**
   * 构造视觉分析 prompt（含 ASR 拼接）
   */
  buildAnalysisPrompt(
    promptConfig: AnalysisPromptConfig,
    asr: AsrProcessingResult,
  ): string {
    const basePrompt = [
      promptConfig.systemIntro,
      '',
      '【输出要求】',
      '必须输出合法的 JSON 对象，不要任何多余的文字、解释、标记或代码块。直接输出 JSON 对象本身。',
      'JSON 必须包含以下字段：',
      ...promptConfig.outputFields.map((f: string, i: number) => `${i + 1}. ${f}`),
    ].join('\n');

    if (asr.asrResult && asr.asrText) {
      const asrSection = [
        '',
        '【视频口播转写（ASR）】',
        `检测语言：${asr.asrResult.language || '自动检测'}`,
        '口播原文：',
        asr.asrText,
      ];
      if (asr.asrResult.segments && asr.asrResult.segments.length > 0) {
        asrSection.push('');
        asrSection.push('分时段口播（带时间戳，单位：秒）：');
        for (const seg of asr.asrResult.segments) {
          asrSection.push(
            `  [${seg.start.toFixed(1)}-${seg.end.toFixed(1)}] ${seg.text}`,
          );
        }
      }
      asrSection.push('');
      asrSection.push(promptConfig.asrSupplement);
      return [basePrompt, ...asrSection].join('\n');
    }

    return basePrompt;
  }

  /**
   * 调用视频理解模型并解析 JSON 结果
   */
  async callVideoUnderstanding(
    frames: string[],
    prompt: string,
    options?: { model?: string; taskType?: string },
  ): Promise<VideoAnalysisStructure> {
    const taskType = options?.taskType ?? 'video_understanding';
    const aiResult = await this.unifiedAiService.callVideoUnderstanding(
      taskType as AiTaskType,
      frames,
      prompt,
      { model: options?.model },
    );
    const rawText = aiResult.result?.text || '';
    if (!rawText) {
      throw new BadRequestException('视频理解模型返回内容为空');
    }

    // AI 返回文本解析出的 JSON 结构不确定，走 normalize 兜底补齐字段
    const rawStructure = extractJsonFromText(rawText);
    const structure = rawStructure ? normalizeVideoAnalysisStructure(rawStructure) : null;
    if (!structure) {
      throw new BadRequestException('视频理解结果解析失败，请重试');
    }

    return structure;
  }

  /**
   * 给分析结构补充 ASR 相关信息（asrResult / narrationOriginal / asrStatus / asrError）
   */
  enrichStructureWithAsr(
    structure: VideoAnalysisStructure,
    asr: AsrProcessingResult,
  ): VideoAnalysisStructure {
    // VideoAnalysisStructure 名义 interface + 动态添加 asrStatus/asrError 等扩展字段，
    // 用 Record<string, unknown> 交叉类型允许写入额外属性，不改变结构
    const enriched = structure as VideoAnalysisStructure &
      Record<string, unknown>;

    if (asr.asrResult) {
      enriched.asrResult = asr.asrResult;
      enriched.narrationOriginal = asr.asrText;
    }

    enriched.asrStatus = asr.asrStatus;
    if (asr.asrStatus === 'failed') {
      enriched.asrError = asr.asrError;
    }

    // ASR 失败或无音频时，给分镜中无原文的镜头打标
    if ((asr.asrStatus === 'failed' || asr.asrStatus === 'no_audio') && enriched.shots) {
      for (const shot of enriched.shots) {
        if (!shot.dialogueOriginal || shot.dialogueOriginal.trim() === '') {
          // AnalysisShot 名义 interface，运行时对象上加 asrUnavailable 标记字段
          // 是安全的扩展，TS 因 interface 封闭性不认，需断言
          (shot as unknown as Record<string, unknown>).asrUnavailable = true;
        }
      }
    }

    return enriched as VideoAnalysisStructure;
  }

  /**
   * 一键执行完整视频结构分析（抽帧 + ASR + 视觉分析）
   *
   * @param sourceUrl 可访问的视频 URL（已解析的 signed URL 或公网 URL）
   * @param options 分析参数
   * @param loggerContext 日志前缀（如 "[taskId] 爆款复刻"），便于排查
   */
  async analyze(
    sourceUrl: string,
    options: AnalyzeVideoOptions = {},
    loggerContext = '',
  ): Promise<VideoAnalysisResult> {
    const frameCount = options.frameCount ?? 8;
    const enrichStructure = options.enrichStructure ?? true;

    const promptConfig: AnalysisPromptConfig =
      options.promptConfig ?? this.getDefaultPromptConfig();

    // Step 1: 抽帧（失败不阻断，降级为纯文本分析）
    let frames: string[] = [];
    let visualAvailable = true;
    let visualUnavailableReason = '';
    this.logger.log(`${loggerContext} 开始抽帧 (${frameCount} 帧)`);
    try {
      frames = await this.extractFrames(sourceUrl, frameCount, options.duration);
      this.logger.log(`${loggerContext} 抽帧完成: ${frames.length} 帧`);
    } catch (frameErr) {
      visualAvailable = false;
      visualUnavailableReason = frameErr instanceof Error ? frameErr.message : String(frameErr);
      this.logger.warn(
        `${loggerContext} 抽帧失败，降级为纯文本分析: ${visualUnavailableReason}`,
      );
    }

    // Step 2: ASR
    this.logger.log(`${loggerContext} 开始 ASR 转写`);
    const asr = await this.transcribeAudio(sourceUrl, {
      model: options.asrModel,
      taskType: options.asrTaskType,
    });
    if (asr.asrStatus === 'success') {
      this.logger.log(
        `${loggerContext} ASR 完成: 语言=${asr.asrResult?.language || 'auto'}, 长度=${asr.asrText.length}`,
      );
    } else if (asr.asrStatus === 'no_audio') {
      this.logger.warn(`${loggerContext} ASR 跳过: 视频无音频轨道`);
    } else {
      this.logger.warn(`${loggerContext} ASR 失败: ${asr.asrError}`);
    }

    // Step 3: 结构分析
    // 视觉可用 → 视频理解模型；视觉不可用 + ASR 有文本 → 文本模型纯文本分析；都不可用 → 抛错
    let structure: VideoAnalysisStructure;
    if (visualAvailable && frames.length > 0) {
      this.logger.log(`${loggerContext} 开始视觉分析`);
      const finalPrompt = this.buildAnalysisPrompt(promptConfig, asr);
      structure = await this.callVideoUnderstanding(frames, finalPrompt, {
        model: options.videoUnderstandingModel,
        taskType: options.videoUnderstandingTaskType,
      });
      this.logger.log(
        `${loggerContext} 视觉分析完成, 类目=${structure.category}`,
      );
    } else if (asr.asrStatus === 'success' && asr.asrText.trim().length > 0) {
      this.logger.log(`${loggerContext} 视觉不可用，降级为 ASR 纯文本分析`);
      structure = await this.analyzeStructureFromText(promptConfig, asr, options);
      this.logger.log(
        `${loggerContext} 纯文本分析完成, 类目=${structure.category}`,
      );
    } else {
      throw new BadRequestException(
        `视频分析失败：视觉抽帧不可用（${visualUnavailableReason || '未知原因'}）且 ASR 无有效文本`,
      );
    }

    if (enrichStructure) {
      structure = this.enrichStructureWithAsr(structure, asr);
    }

    return { frames, asr, structure, visualAvailable, visualUnavailableReason };
  }

  /**
   * 基于 ASR 纯文本做结构分析（视觉抽帧不可用时的降级路径）
   * 调用文本模型，输出与视觉分析相同结构的 JSON
   */
  private async analyzeStructureFromText(
    promptConfig: AnalysisPromptConfig,
    asr: AsrProcessingResult,
    options: AnalyzeVideoOptions,
  ): Promise<VideoAnalysisStructure> {
    const textPrompt = this.buildTextAnalysisPrompt(promptConfig, asr);
    const textTaskType = options.textAnalysisTaskType ?? 'script_generation';
    const aiResult = await this.unifiedAiService.callChat(
      textTaskType as AiTaskType,
      [{ role: 'user', content: textPrompt }],
      { temperature: 0.3, model: options.asrModel },
    );
    const rawText = aiResult.result?.text || '';
    if (!rawText) {
      throw new BadRequestException('纯文本结构分析返回内容为空');
    }
    const rawStructure = extractJsonFromText(rawText);
    const structure = rawStructure ? normalizeVideoAnalysisStructure(rawStructure) : null;
    if (!structure) {
      throw new BadRequestException('纯文本结构分析结果解析失败');
    }
    return structure;
  }

  /**
   * 构造纯文本分析 prompt（基于 ASR 口播内容）
   */
  private buildTextAnalysisPrompt(
    promptConfig: AnalysisPromptConfig,
    asr: AsrProcessingResult,
  ): string {
    const basePrompt = [
      '你是一位资深短视频内容分析师，擅长拆解爆款带货视频的创意结构和转化逻辑。',
      '以下是视频的完整口播文案（ASR 转写），请基于文案内容分析视频的整体结构。',
      '注意：由于无法获取视频画面，请完全基于口播文案推断结构，合理补充分镜描述。',
      '',
      '【输出要求】',
      '必须输出合法的 JSON 对象，不要任何多余的文字、解释、标记或代码块。直接输出 JSON 对象本身。',
      'JSON 必须包含以下字段：',
      ...promptConfig.outputFields.map((f: string, i: number) => `${i + 1}. ${f}`),
    ].join('\n');

    if (asr.asrResult && asr.asrText) {
      const asrSection = [
        '',
        '【视频口播转写（ASR）】',
        `检测语言：${asr.asrResult.language || '自动检测'}`,
        '口播原文：',
        asr.asrText,
      ];
      if (asr.asrResult.segments && asr.asrResult.segments.length > 0) {
        asrSection.push('');
        asrSection.push('分时段口播（带时间戳，单位：秒）：');
        for (const seg of asr.asrResult.segments) {
          asrSection.push(
            `  [${seg.start.toFixed(1)}-${seg.end.toFixed(1)}] ${seg.text}`,
          );
        }
      }
      asrSection.push('');
      asrSection.push(promptConfig.asrSupplement);
      return [basePrompt, ...asrSection].join('\n');
    }

    return basePrompt;
  }

  /**
   * 默认的带货爆款结构分析 prompt 模板
   */
  private getDefaultPromptConfig(): AnalysisPromptConfig {
    return {
      systemIntro:
        '你是一位资深短视频内容分析师，擅长拆解爆款带货视频的创意结构和转化逻辑。\n下面是从视频中抽取的若干关键帧（按时间顺序排列），请基于这些画面分析视频的整体结构。',
      outputFields: [
        'hookType：钩子类型（字符串）',
        'overallStructure：整体结构（字符串）',
        'shotCount：镜头数量（字符串，如 "5"）',
        'lensLanguage：镜头语言（字符串）',
        'transitionStyle：转场风格（字符串）',
        'bgmStyle：BGM风格（字符串）',
        'sellingPoints：卖点顺序（字符串数组）',
        'painPoints：痛点切入（字符串数组）',
        'pacing：整体节奏（字符串）',
        'keyMoments：关键时间点（字符串数组）',
        'dialogueStyle：口播风格（字符串）',
        'callToAction：行动号召（字符串）',
        'shots：分镜拆解（数组）——每个节点包含 shotNo, duration, shotType, shotAngle, transition, description, dialogueOriginal, dialogueChinese, subtitle',
        'fullNarration：完整口播文案（字符串）',
        'category：产品类目（字符串）',
        'targetMarket：目标市场（字符串）',
        'targetAudienceDesc：目标人群（字符串）',
        'usageScenario：使用场景（字符串）',
      ],
      asrSupplement:
        '请结合口播原文内容和画面进行分析。各镜头的 dialogueOriginal 请填入对应时间段的口播原文，dialogueChinese 填入对应的中文翻译。',
    };
  }
}
