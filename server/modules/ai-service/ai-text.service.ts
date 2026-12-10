import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { AxiosError } from 'axios';
import type { AiTaskType, AuthType } from '@shared/api.interface';
import { CostLogsService } from '../cost-stats/cost-logs.service';
import { AiCacheService } from './ai-cache.service';
import { AiFallbackService } from './ai-fallback.service';
import type { UnifiedAiResult } from './ai-common.types';
import { TEXT_GENERATION_DEFAULT_POINTS, VISION_DEFAULT_POINTS } from './ai-common.types';
import type { ChatCompletionResponse, ChatMessage, ChatContentPart } from './dto/ai-generation.dto';

@Injectable()
export class AiTextService {
  private readonly logger = new Logger(AiTextService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly aiCacheService: AiCacheService,
    private readonly aiFallbackService: AiFallbackService,
    private readonly costLogService: CostLogsService,
  ) {}

  async callChat(
    taskType: AiTaskType,
    messages: ChatMessage[],
    options?: { temperature?: number; model?: string; refType?: string; refId?: string; providerConfigId?: string },
  ): Promise<UnifiedAiResult<{ text: string }>> {
    const capability = this.aiCacheService.getCapabilityForTask(taskType);

    let inputTokens = 0;
    let outputTokens = 0;
    let providerName = '';
    let recordType: 'estimated' | 'actual' = 'estimated';
    let rawReceipt: Record<string, unknown> | undefined;
    const refContext = { refType: options?.refType, refId: options?.refId };
    const result = await this.aiFallbackService.callWithFallback(
      taskType,
      async (config, model) => {
        providerName = config.platform;
        const endpoint =
          capability === 'vision' || capability === 'video_understanding'
            ? config.visionEndpoint
            : config.chatEndpoint;
        const url = this.aiCacheService.buildUrl(config.baseUrl, endpoint);
        const headers = {
          ...this.aiCacheService.buildAuthHeaders(
            config.authType as AuthType,
            config.apiKey,
            config.authHeaderName,
          ),
          'Content-Type': 'application/json',
        };

        const modelToUse = model;
        const timeout =
          capability === 'vision' || capability === 'video_understanding'
            ? this.getVisionTimeout(modelToUse)
            : this.getTextTimeout(modelToUse);

        const isVisionTask =
          capability === 'vision' || capability === 'video_understanding';

        // 从错误中提取可读消息
        const extractErrorMessage = (err: unknown): string => {
          if (err instanceof AxiosError) {
            const respData = err.response?.data as
              | { error?: { message?: string } | string }
              | undefined;
            if (respData && typeof respData === 'object' && respData.error) {
              if (typeof respData.error === 'string') return respData.error;
              if (respData.error.message) return respData.error.message;
            }
            return err.message;
          }
          if (err instanceof Error) return err.message;
          return String(err);
        };

        // 判断是否为图片下载超时类错误
        const isImageDownloadError = (errorMsg: string): boolean => {
          const lower = errorMsg.toLowerCase();
          const patterns = [
            /download timeout/,
            /下载超时/,
            /image download/,
            /url.*not reachable/,
            /无法下载/,
            /timed out.*image/,
            /image.*timed out/,
            /failed to download/,
            /图片.*下载/,
          ];
          return patterns.some((p: RegExp) => p.test(lower));
        };

        // 下载公网图片并转 base64 data URL
        const downloadImagesToBase64 = async (
          msgs: ChatMessage[],
        ): Promise<ChatMessage[]> => {
          const newMessages: ChatMessage[] = [];
          for (const msg of msgs) {
            if (typeof msg.content === 'string') {
              newMessages.push(msg);
              continue;
            }
            const newParts: ChatContentPart[] = [];
            for (const part of msg.content) {
              if (
                part.type === 'image_url' &&
                part.image_url?.url &&
                /^https?:\/\//i.test(part.image_url.url)
              ) {
                const imgUrl = part.image_url.url;
                try {
                  const imgResp = await firstValueFrom(
                    this.httpService.get<ArrayBuffer>(imgUrl, {
                      responseType: 'arraybuffer',
                      timeout: 30000,
                    }),
                  );
                  const base64 = Buffer.from(imgResp.data).toString('base64');
                  let mimeType = 'image/jpeg';
                  const pathPart = imgUrl.split('?')[0].toLowerCase();
                  if (pathPart.endsWith('.png')) mimeType = 'image/png';
                  else if (pathPart.endsWith('.jpg') || pathPart.endsWith('.jpeg'))
                    mimeType = 'image/jpeg';
                  else if (pathPart.endsWith('.webp')) mimeType = 'image/webp';
                  newParts.push({
                    type: 'image_url',
                    image_url: {
                      url: `data:${mimeType};base64,${base64}`,
                      detail: part.image_url.detail,
                    },
                  });
                } catch (dlErr: unknown) {
                  this.logger.warn(
                    `图片下载转 base64 失败: ${imgUrl}, ${dlErr instanceof Error ? dlErr.message : String(dlErr)}`,
                  );
                  newParts.push(part);
                }
              } else {
                newParts.push(part);
              }
            }
            newMessages.push({ ...msg, content: newParts });
          }
          return newMessages;
        };

        // 单次调用逻辑
        const doCall = async (callMessages: ChatMessage[]): Promise<{ text: string }> => {
          const response = await firstValueFrom(
            this.httpService.post<ChatCompletionResponse>(
              url,
              {
                model: modelToUse,
                messages: callMessages,
                temperature: options?.temperature ?? 0.7,
              },
              { headers, timeout },
            ),
          );

          const content = response.data.choices[0]?.message?.content;
          if (!content) throw new BadRequestException('AI 返回内容为空');

          // 提取 usage 用于费用计算
          const usage = response.data.usage;
          inputTokens = usage?.prompt_tokens ?? 0;
          outputTokens = usage?.completion_tokens ?? 0;

          // 有 usage 即为实扣（OpenAI 兼容接口的 usage 是真实用量）
          if (usage && (usage.prompt_tokens !== undefined || usage.completion_tokens !== undefined)) {
            recordType = 'actual';
            rawReceipt = { usage };
          }

          return { text: content };
        };

        try {
          return await doCall(messages);
        } catch (firstErr: unknown) {
          // 仅视觉任务且图片下载超时错误时，转 base64 重试一次
          if (isVisionTask && isImageDownloadError(extractErrorMessage(firstErr))) {
            this.logger.log(
              `[图片下载超时] 检测到图片下载错误，尝试下载转 base64 后重试, model=${modelToUse}`,
            );
            try {
              const base64Messages = await downloadImagesToBase64(messages);
              return await doCall(base64Messages);
            } catch (retryErr: unknown) {
              this.logger.warn(
                `[图片下载超时] base64 重试仍失败: ${retryErr instanceof Error ? retryErr.message : String(retryErr)}`,
              );
              throw retryErr;
            }
          }
          throw firstErr;
        }
      },
      'callChat',
      refContext,
      options?.providerConfigId,
      options?.model,
    );

    // 计算费用并记录日志
    let points: number;
    let quantity = 0;
    if (capability === 'vision' || capability === 'video_understanding') {
      points = VISION_DEFAULT_POINTS;
      quantity = 1;
      // 视觉任务目前没有标准 usage 回执，按预估处理
      recordType = 'estimated';
    } else {
      const totalTokens = inputTokens + outputTokens;
      if (totalTokens > 0) {
        // 5 积分/百万 token
        points = Math.max(0.01, (totalTokens / 1000000) * 5);
        quantity = totalTokens;
      } else {
        points = TEXT_GENERATION_DEFAULT_POINTS;
        quantity = 0;
        // 无 usage 回退为预估
        recordType = 'estimated';
      }
    }
    points = Math.round(points * 100) / 100;
    result.pointsCharged = points;
    result.recordType = recordType;
    if (rawReceipt) result.rawReceipt = rawReceipt;

    // 记录费用日志（fire-and-forget）
    void this.costLogService.record({
      taskType,
      capability,
      providerId: result.providerConfigId,
      providerName,
      model: result.model,
      refType: options?.refType,
      refId: options?.refId,
      inputTokens,
      outputTokens,
      quantity,
      points,
      status: 'success',
      recordType,
      rawCredits: undefined,
      currency: 'POINTS',
      rawReceipt,
    }).catch((e) => this.logger.warn('费用日志记录失败', e));

    return result;
  }

  /**
   * 文本模型分级超时：慢速大模型 300s，普通模型 180s
   */
  private getTextTimeout(model: string): number {
    const lower = model.toLowerCase();
    if (
      lower.includes('gpt-6') ||
      lower.includes('o1') ||
      lower.includes('o3') ||
      lower.includes('claude-opus') ||
      lower.includes('claude-sonnet') ||
      lower.includes('gemini-3') ||
      lower.includes('gemini-4') ||
      lower.includes('deepseek-r1') ||
      lower.includes('grok-4')
    ) {
      return 300000;
    }
    return 180000;
  }

  /**
   * 视觉模型分级超时：慢速大模型 300s，普通模型 180s
   */
  private getVisionTimeout(model: string): number {
    const lower = model.toLowerCase();
    if (
      lower.includes('gpt-6') ||
      lower.includes('o1') ||
      lower.includes('o3') ||
      lower.includes('claude-opus') ||
      lower.includes('claude-sonnet') ||
      lower.includes('gemini-3') ||
      lower.includes('gemini-4') ||
      lower.includes('qwen-vl') ||
      lower.includes('doubao') && lower.includes('vision') ||
      lower.includes('kimi') && lower.includes('vl')
    ) {
      return 300000;
    }
    return 180000;
  }
}
