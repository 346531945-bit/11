import { Injectable, Inject, Logger, BadRequestException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { apiConfigs } from '@server/database/schema';
import { safeDecrypt } from '@server/common/utils/encryption';
import { eq } from 'drizzle-orm';
import { firstValueFrom } from 'rxjs';
import type {
  ChatCompletionResponse,
  ChatMessage,
  ImageGenerationResponse,
  ModelListResponse,
} from '../dto/ai-generation.dto';

const DEFAULT_BASE_URL = 'https://api.zhizengzeng.com/v1';

@Injectable()
export class ProviderBService {
  private readonly logger = new Logger(ProviderBService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly httpService: HttpService,
  ) {}

  private async getConfig(): Promise<{ apiKey: string; baseUrl: string }> {
    const rows: { apiKey: string; baseUrl: string }[] = await this.db
      .select({ apiKey: apiConfigs.apiKey, baseUrl: apiConfigs.baseUrl })
      .from(apiConfigs)
      .where(eq(apiConfigs.providerType, 'provider_b'))
      .limit(1);
    const config = rows[0];
    if (!config || !config.apiKey) {
      throw new BadRequestException('请先在API授权页配置服务商B的API密钥');
    }
    return {
      apiKey: safeDecrypt(config.apiKey),
      baseUrl: config.baseUrl || DEFAULT_BASE_URL,
    };
  }

  private getAxiosErrorMsg(error: unknown): string {
    const err = error as { response?: { data?: { error?: { message?: string } } }; message?: string };
    return err.response?.data?.error?.message ?? err.message ?? '未知错误';
  }

  async listModels(): Promise<string[]> {
    try {
      const { apiKey, baseUrl } = await this.getConfig();
      const response = await firstValueFrom(
        this.httpService.get<ModelListResponse>(`${baseUrl}/models`, {
          headers: { Authorization: `Bearer ${apiKey}` },
        }),
      );
      return response.data.data.map((m: { id: string }) => m.id);
    } catch (error) {
      this.logger.warn(`获取模型列表失败: ${this.getAxiosErrorMsg(error)}`);
      return [];
    }
  }

  async testConnection(): Promise<{ success: boolean; message: string; modelCount?: number }> {
    try {
      const models = await this.listModels();
      return {
        success: true,
        message: '连接成功',
        modelCount: models.length,
      };
    } catch (error) {
      return {
        success: false,
        message: this.getAxiosErrorMsg(error),
      };
    }
  }

  async generateText(prompt: string, systemPrompt?: string): Promise<{ text: string; model: string }> {
    const models = [
      'doubao-seed-2-1-pro-260915',
      'doubao-seed-2-1-turbo-260628',
      'doubao-seed-2-1-lite-260915',
    ];
    const messages: ChatMessage[] = [];
    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt });
    }
    messages.push({ role: 'user', content: prompt });

    let lastError: string = '';
    for (const model of models) {
      try {
        const text = await this.chatCompletion(model, messages);
        return { text, model };
      } catch (error) {
        lastError = this.getAxiosErrorMsg(error);
        this.logger.warn(`模型 ${model} 调用失败: ${lastError}`);
      }
    }
    this.logger.warn('所有备选文本模型均失败，错误直接上抛由调用方决定是否走平台兜底');
    throw new BadRequestException(`文本生成失败: ${lastError}`);
  }

  async generateJson<T>(prompt: string, systemPrompt?: string): Promise<{ data: T; model: string }> {
    const jsonInstruction = '你必须输出合法的JSON格式，不要任何多余的文字、解释、标记或代码块。直接输出JSON对象本身。';
    const combinedSystem = systemPrompt ? `${systemPrompt}\n\n${jsonInstruction}` : jsonInstruction;
    const { text, model } = await this.generateText(prompt, combinedSystem);
    const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    try {
      return { data: JSON.parse(trimmed) as T, model };
    } catch (error) {
      this.logger.error(`JSON解析失败: ${trimmed.slice(0, 200)}`);
      throw new BadRequestException('AI返回的JSON格式无效');
    }
  }

  async visualUnderstand(imageUrl: string, prompt: string): Promise<{ text: string; model: string }> {
    const models = ['qwen3-vl-plus', 'hunyuan-turbos-vision'];
    const messages: ChatMessage[] = [
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: imageUrl, detail: 'auto' } },
        ],
      },
    ];

    let lastError: string = '';
    for (const model of models) {
      try {
        const text = await this.chatCompletion(model, messages);
        return { text, model };
      } catch (error) {
        lastError = this.getAxiosErrorMsg(error);
        this.logger.warn(`视觉模型 ${model} 调用失败: ${lastError}`);
      }
    }
    this.logger.warn('所有备选视觉模型均失败，错误直接上抛由调用方决定是否走平台兜底');
    throw new BadRequestException(`视觉理解失败: ${lastError}`);
  }

  async visualUnderstandJson<T>(imageUrl: string, prompt: string, systemPrompt?: string): Promise<{ data: T; model: string }> {
    const jsonInstruction = '你必须输出合法的JSON格式，不要任何多余的文字、解释、标记或代码块。直接输出JSON对象本身。';
    const systemPrefix = systemPrompt ? `${systemPrompt}\n\n` : '';
    const combinedPrompt = `${systemPrefix}${prompt}\n\n${jsonInstruction}`;
    const { text, model } = await this.visualUnderstand(imageUrl, combinedPrompt);
    const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    try {
      return { data: JSON.parse(trimmed) as T, model };
    } catch (error) {
      this.logger.error(`视觉理解JSON解析失败: ${trimmed.slice(0, 200)}`);
      throw new BadRequestException('AI返回的JSON格式无效');
    }
  }

  async generateImage(prompt: string, size?: string): Promise<{ url: string; model: string }> {
    const models = [
      'doubao-seedream-5-0-pro-260628',
      'gpt-image-2',
      'qwen-image-3.0-pro',
    ];
    const targetSize = size || '1024x1792';

    let lastError: string = '';
    for (const model of models) {
      try {
        const result = await this.callImageGeneration(model, prompt, targetSize);
        return { ...result, model };
      } catch (error) {
        lastError = this.getAxiosErrorMsg(error);
        this.logger.warn(`图片模型 ${model} 调用失败: ${lastError}`);
      }
    }
    this.logger.warn('所有备选图片模型均失败，错误直接上抛由调用方决定是否走平台兜底');
    throw new BadRequestException(`图片生成失败: ${lastError}`);
  }

  async generateImageWithModel(
    model: string,
    prompt: string,
    size?: string,
  ): Promise<{ url: string; model: string }> {
    const targetSize = size || '1024x1792';
    const result = await this.callImageGeneration(model, prompt, targetSize);
    return { ...result, model };
  }

  private async callImageGeneration(
    model: string,
    prompt: string,
    size: string,
  ): Promise<{ url: string }> {
    const { apiKey, baseUrl } = await this.getConfig();
    const response = await firstValueFrom(
      this.httpService.post<ImageGenerationResponse>(
        `${baseUrl}/images/generations`,
        {
          model,
          prompt,
          n: 1,
          size,
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
        },
      ),
    );
    const data = response.data.data[0];
    if (data?.url) return { url: data.url };
    if (data?.b64_json) return { url: `data:image/png;base64,${data.b64_json}` };
    throw new BadRequestException('图片生成结果为空');
  }

  async videoUnderstand(videoUrl: string, prompt: string): Promise<string> {
    const model = 'hunyuan-turbos-vision-video-20250728';
    try {
      const { apiKey, baseUrl } = await this.getConfig();
      const response = await firstValueFrom(
        this.httpService.post<ChatCompletionResponse>(
          `${baseUrl}/chat/completions`,
          {
            model,
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: prompt },
                  { type: 'image_url', image_url: { url: videoUrl, detail: 'auto' } },
                ],
              },
            ],
            temperature: 0.7,
          },
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
          },
        ),
      );
      const content = response.data.choices[0]?.message?.content;
      if (!content) throw new BadRequestException('视频理解结果为空');
      return content;
    } catch (error) {
      const err = error as { response?: { status?: number }; message?: string };
      if (err.response?.status === 404) {
        throw new BadRequestException('视频理解当前不可用');
      }
      const msg = this.getAxiosErrorMsg(error);
      if (msg.includes('model') || msg.includes('not found') || msg.includes('不存在')) {
        throw new BadRequestException('视频理解当前不可用');
      }
      throw new BadRequestException(`视频理解失败: ${msg}`);
    }
  }

  private async chatCompletion(model: string, messages: ChatMessage[]): Promise<string> {
    const { apiKey, baseUrl } = await this.getConfig();
    const response = await firstValueFrom(
      this.httpService.post<ChatCompletionResponse>(
        `${baseUrl}/chat/completions`,
        {
          model,
          messages,
          temperature: 0.7,
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
        },
      ),
    );
    const content = response.data.choices[0]?.message?.content;
    if (!content) throw new BadRequestException('AI返回内容为空');
    return content;
  }
}
