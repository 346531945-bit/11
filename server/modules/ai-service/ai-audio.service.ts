import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { writeFile, unlink } from 'fs/promises';
import { join } from 'path';
import { randomUUID } from 'crypto';
import type { AiTaskType, AsrResult, AuthType } from '@shared/api.interface';
import { CostLogsService } from '../cost-stats/cost-logs.service';
import { AiCacheService } from './ai-cache.service';
import { AiFallbackService } from './ai-fallback.service';
import { TtsVoicesService } from './tts-voices.service';
import type { UnifiedAiResult } from './ai-common.types';
import {
  ASR_DEFAULT_POINTS_PER_MINUTE,
  calcTtsPoints,
} from './ai-common.types';

@Injectable()
export class AiAudioService {
  private readonly logger = new Logger(AiAudioService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly aiCacheService: AiCacheService,
    private readonly aiFallbackService: AiFallbackService,
    private readonly costLogService: CostLogsService,
    private readonly ttsVoicesService: TtsVoicesService,
  ) {}

  // ====== ASR 语音转文字 ======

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
    // 无音频时直接返回空结果，不调用 API
    if (!audioBuffer || audioBuffer.length === 0) {
      return {
        success: true,
        message: '无音频数据，跳过转写',
        result: {
          text: '',
          language: 'unknown',
          duration: 0,
          hasSpeech: false,
        },
        pointsCharged: 0,
      };
    }

    let providerName = '';
    const refContext = { refType: options?.refType, refId: options?.refId };
    const result = await this.aiFallbackService.callWithFallback(taskType, async (config, model) => {
      providerName = config.platform;
      const endpoint = this.getAsrEndpoint(config);
      const url = this.aiCacheService.buildUrl(config.baseUrl, endpoint);
      const authHeaders = this.aiCacheService.buildAuthHeaders(
        config.authType as AuthType,
        config.apiKey,
        config.authHeaderName,
      );

      const formData = new FormData();
      formData.append('model', model);

      const blob = new Blob([new Uint8Array(audioBuffer)], { type: `audio/${audioFormat}` });
      formData.append('file', blob, `audio.${audioFormat}`);

      const responseFormat = options?.responseFormat ?? 'verbose_json';
      formData.append('response_format', responseFormat);

      if (options?.language) {
        formData.append('language', options.language);
      }
      if (options?.temperature !== undefined) {
        formData.append('temperature', String(options.temperature));
      }

      const response = await firstValueFrom(
        this.httpService.post(
          url,
          formData,
          {
            headers: {
              ...authHeaders,
              // Content-Type 由 FormData 自动设置（含 boundary），不手写
            },
            timeout: 120000,
          },
        ),
      );

      const data = response.data as Record<string, unknown>;
      const text = typeof data.text === 'string' ? data.text : '';

      const asrResult: AsrResult = {
        text,
        language: typeof data.language === 'string' ? data.language : 'unknown',
        duration: typeof data.duration === 'number' ? data.duration : 0,
        hasSpeech: text.trim().length > 0,
      };

      if (responseFormat === 'verbose_json') {
        if (Array.isArray(data.segments)) {
          asrResult.segments = data.segments.map((seg: Record<string, unknown>) => ({
            start: typeof seg.start === 'number' ? seg.start : 0,
            end: typeof seg.end === 'number' ? seg.end : 0,
            text: typeof seg.text === 'string' ? seg.text : '',
          }));
        }
        if (Array.isArray(data.words)) {
          asrResult.words = data.words.map((w: Record<string, unknown>) => ({
            word: typeof w.word === 'string' ? w.word : '',
            start: typeof w.start === 'number' ? w.start : 0,
            end: typeof w.end === 'number' ? w.end : 0,
          }));
        }
      }

      return asrResult;
    },
      'callAsr',
      refContext,
      undefined,
      options?.model,
    );

    // 计算费用：每分钟 0.1 积分，按音频秒数估算
    const durationSec = result.result?.duration ?? 0;
    const points = Math.round((durationSec / 60) * ASR_DEFAULT_POINTS_PER_MINUTE * 100) / 100;
    result.pointsCharged = points;
    result.recordType = 'estimated';

    const capability = this.aiCacheService.getCapabilityForTask(taskType);
    void this.costLogService.record({
      taskType,
      capability,
      providerId: result.providerConfigId,
      providerName,
      model: result.model,
      refType: options?.refType,
      refId: options?.refId,
      quantity: Math.round(durationSec),
      points,
      status: 'success',
      recordType: 'estimated',
    }).catch((e) => this.logger.warn('费用日志记录失败', e));

    return result;
  }

  // ====== TTS 文本转语音 ======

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
    const textTrimmed = (text || '').trim();
    if (!textTrimmed) {
      throw new BadRequestException('TTS 文本内容不能为空');
    }

    // 解析音色：优先按 voice 参数解析（可能是音色库 ID 或原始 voice 值），
    // 未传时按市场取默认音色；向后兼容：voice 不是音色库 ID 时原样透传
    const market = options?.market?.toLowerCase() ?? '';
    const { voiceParam, providerModel: voiceModel } = this.ttsVoicesService.resolveVoiceConfig(
      options?.voice,
      market || 'vn',
    );
    // 如果用户传的 voice 本身就是音色库 ID，用解析出的 voice 参数；
    // 否则直接使用用户传入的 voice 值（向后兼容裸 voice 调用）
    const isLibraryVoice = options?.voice
      ? this.ttsVoicesService.getVoiceById(options.voice) !== null
      : false;
    const voice = isLibraryVoice ? voiceParam : (options?.voice ?? voiceParam);
    const format = options?.format ?? 'mp3';

    let providerName = '';
    const refContext = { refType: options?.refType, refId: options?.refId };
    const result = await this.aiFallbackService.callWithFallback(taskType, async (config, model) => {
      providerName = config.platform;
      const endpoint = this.getTtsEndpoint(config);
      const url = this.aiCacheService.buildUrl(config.baseUrl, endpoint);

      const headers = {
        ...this.aiCacheService.buildAuthHeaders(
          config.authType as AuthType,
          config.apiKey,
          config.authHeaderName,
        ),
        'Content-Type': 'application/json',
        Accept: `audio/${format}`,
      };

      const modelToUse = model;
      const speed = options?.speed ?? 1.0;

      this.logger.log(
        `[TTS] 请求: url=${url} model=${modelToUse} voice=${voice} format=${format} speed=${speed} textLength=${textTrimmed.length}`,
      );

      const response = await firstValueFrom(
        this.httpService.post(
          url,
          {
            model: modelToUse,
            input: textTrimmed,
            voice,
            response_format: format,
            speed,
          },
          {
            headers,
            timeout: 120000,
            responseType: 'arraybuffer',
          },
        ).pipe(
          catchError((err: { response?: { data?: unknown; status?: number }; message?: string }) => {
            const data = err?.response?.data;
            if (data instanceof ArrayBuffer) {
              const body = Buffer.from(data).toString('utf-8');
              this.logger.warn(`[TTS] 失败响应体: ${body.slice(0, 800)}`);
            } else if (Buffer.isBuffer(data)) {
              this.logger.warn(`[TTS] 失败响应体: ${data.toString('utf-8').slice(0, 800)}`);
            } else if (data) {
              this.logger.warn(`[TTS] 失败响应体: ${JSON.stringify(data).slice(0, 800)}`);
            }
            return throwError(() => err);
          }),
        ),
      );

      const audioBuffer = Buffer.from(response.data as ArrayBuffer);
      if (audioBuffer.length === 0) {
        throw new BadRequestException('TTS 返回音频为空');
      }

      // 将音频二进制转 base64 data URL
      const base64 = audioBuffer.toString('base64');
      const audioUrl = `data:audio/${format};base64,${base64}`;

      // 尝试用 ffprobe 检测时长；不可用时按经验估算
      let duration = 0;
      try {
        duration = await this.measureAudioDuration(audioBuffer, format);
      } catch (probeErr) {
        this.logger.warn(
          `ffprobe 时长检测失败，使用估算值: ${
            probeErr instanceof Error ? probeErr.message : String(probeErr)
          }`,
        );
        // 经验估算：中文约 4 字/秒，英文约 14 词/秒
        const isChinese = /[\u4e00-\u9fa5]/.test(textTrimmed);
        duration = isChinese
          ? textTrimmed.length / 4
          : textTrimmed.split(/\s+/).length / 3.5;
      }

      return {
        audioUrl,
        duration: Number(duration.toFixed(2)),
        model: modelToUse,
        providerId: config.id,
        format,
        textLength: textTrimmed.length,
      };
      },
      'callTts',
      refContext,
      undefined,
      options?.model,
    );

    // 计算费用：按字符数计费
    const textLen = result.result?.textLength ?? textTrimmed.length;
    const points = calcTtsPoints(textLen);
    result.pointsCharged = points;
    result.recordType = 'estimated';

    const capability = this.aiCacheService.getCapabilityForTask(taskType);
    void this.costLogService.record({
      taskType,
      capability,
      providerId: result.providerConfigId,
      providerName,
      model: result.model,
      refType: options?.refType,
      refId: options?.refId,
      quantity: textLen,
      points,
      status: 'success',
      recordType: 'estimated',
    }).catch((e) => this.logger.warn('费用日志记录失败', e));

    return result;
  }

  // ====== 内部工具方法 ======

  /**
   * 获取 TTS 端点路径
   * 优先使用配置中的 ttsEndpoint（如存在），否则回退到 /audio/speech（OpenAI 兼容格式）
   */
  private getTtsEndpoint(config: { baseUrl: string; [key: string]: unknown }): string {
    const ep = (config as { ttsEndpoint?: string }).ttsEndpoint;
    if (ep && typeof ep === 'string' && ep.trim().length > 0) {
      return ep;
    }
    return '/audio/speech';
  }

  /**
   * 获取 ASR 端点路径
   */
  private getAsrEndpoint(config: { baseUrl: string; [key: string]: unknown }): string {
    const ep = (config as { asrEndpoint?: string }).asrEndpoint;
    if (ep && typeof ep === 'string' && ep.trim().length > 0) {
      return ep;
    }
    return '/audio/transcriptions';
  }

  async measureAudioDuration(
    audioBuffer: Buffer,
    format: string,
  ): Promise<number> {
    const execFileAsync = promisify(execFile);
    const tmpPath = join('/tmp', `tts_${Date.now()}_${randomUUID().slice(0, 8)}.${format}`);

    try {
      await writeFile(tmpPath, audioBuffer);
      const { stdout } = await execFileAsync(
        'ffprobe',
        [
          '-v',
          'error',
          '-show_entries',
          'format=duration',
          '-of',
          'default=noprint_wrappers=1:nokey=1',
          tmpPath,
        ],
        { timeout: 15000 },
      );
      const duration = parseFloat(stdout.trim());
      if (!isNaN(duration) && duration > 0) {
        return duration;
      }
      throw new BadRequestException(`无效的时长值: ${stdout.trim()}`);
    } finally {
      void unlink(tmpPath).catch(() => {
        // 忽略清理错误
      });
    }
  }
}
