import { Injectable, Inject, Logger, BadRequestException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { apiConfigs } from '@server/database/schema';
import { safeDecrypt } from '@server/common/utils/encryption';
import { eq } from 'drizzle-orm';
import { firstValueFrom } from 'rxjs';
import { randomUUID } from 'crypto';

const DEFAULT_BASE_URL = 'https://zhiyingai.xyz/v1';

interface GenerationResponse {
  id: string;
  status: string;
  result_url?: string;
  error_message?: string;
  [key: string]: unknown;
}

@Injectable()
export class ProviderAService {
  private readonly logger = new Logger(ProviderAService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly httpService: HttpService,
  ) {}

  private async getConfig(): Promise<{ apiKey: string; baseUrl: string }> {
    const rows: { apiKey: string; baseUrl: string }[] = await this.db
      .select({ apiKey: apiConfigs.apiKey, baseUrl: apiConfigs.baseUrl })
      .from(apiConfigs)
      .where(eq(apiConfigs.providerType, 'provider_a'))
      .limit(1);
    const config = rows[0];
    if (!config || !config.apiKey) {
      throw new BadRequestException('请先在API授权页配置服务商A的API密钥');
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

  async getUsage(): Promise<{ success: boolean; message: string; balance?: string }> {
    try {
      const { apiKey, baseUrl } = await this.getConfig();
      const response = await firstValueFrom(
        this.httpService.get<Record<string, unknown>>(`${baseUrl}/usage`, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Idempotency-Key': randomUUID(),
          },
        }),
      );
      const data = response.data;
      const balance =
        this.extractStringField(data, 'balance') ??
        this.extractStringField(data, 'credits') ??
        this.extractStringField(data, 'points') ??
        this.extractStringField(data, 'total');
      return {
        success: true,
        message: '查询成功',
        balance,
      };
    } catch (error) {
      return {
        success: false,
        message: this.getAxiosErrorMsg(error),
      };
    }
  }

  async listModels(): Promise<Record<string, unknown>[]> {
    try {
      const { apiKey, baseUrl } = await this.getConfig();
      const response = await firstValueFrom(
        this.httpService.get<{ data: Record<string, unknown>[] }>(`${baseUrl}/models`, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Idempotency-Key': randomUUID(),
          },
        }),
      );
      return response.data.data || [];
    } catch (error) {
      this.logger.warn(`获取模型列表失败: ${this.getAxiosErrorMsg(error)}`);
      return [];
    }
  }

  async createVideoGeneration(params: {
    prompt: string;
    model?: string;
    duration?: number;
    aspectRatio?: string;
    referenceImages?: string[];
    referenceVideos?: string[];
  }): Promise<{ taskId: string; status: string }> {
    const { apiKey, baseUrl } = await this.getConfig();
    const body: Record<string, unknown> = {
      model: params.model || 'SD-特价',
      prompt: params.prompt,
      duration: params.duration ?? 30,
      aspect_ratio: params.aspectRatio || '9:16',
      resolution: '1080p',
    };
    if (params.referenceImages && params.referenceImages.length > 0) {
      body.reference_images = params.referenceImages;
    }
    if (params.referenceVideos && params.referenceVideos.length > 0) {
      body.reference_videos = params.referenceVideos;
    }
    try {
      const response = await firstValueFrom(
        this.httpService.post<GenerationResponse>(`${baseUrl}/generations`, body, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': randomUUID(),
          },
        }),
      );
      return {
        taskId: response.data.id,
        status: response.data.status,
      };
    } catch (error) {
      throw new BadRequestException(`视频生成提交失败: ${this.getAxiosErrorMsg(error)}`);
    }
  }

  async getGenerationStatus(
    taskId: string,
  ): Promise<{ status: string; resultUrl?: string; errorMessage?: string }> {
    const { apiKey, baseUrl } = await this.getConfig();
    try {
      const response = await firstValueFrom(
        this.httpService.get<GenerationResponse>(`${baseUrl}/generations/${taskId}`, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Idempotency-Key': randomUUID(),
          },
        }),
      );
      const result: { status: string; resultUrl?: string; errorMessage?: string } = {
        status: response.data.status,
      };
      if (response.data.status === 'succeeded' && response.data.result_url) {
        result.resultUrl = response.data.result_url;
      }
      if (response.data.status === 'failed' && response.data.error_message) {
        result.errorMessage = response.data.error_message;
      }
      return result;
    } catch (error) {
      throw new BadRequestException(`查询生成状态失败: ${this.getAxiosErrorMsg(error)}`);
    }
  }

  async cancelGeneration(taskId: string): Promise<boolean> {
    const { apiKey, baseUrl } = await this.getConfig();
    try {
      await firstValueFrom(
        this.httpService.post(
          `${baseUrl}/generations/${taskId}/cancel`,
          {},
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              'Idempotency-Key': randomUUID(),
            },
          },
        ),
      );
      return true;
    } catch (error) {
      this.logger.warn(`取消生成失败: ${this.getAxiosErrorMsg(error)}`);
      return false;
    }
  }

  private extractStringField(data: Record<string, unknown>, key: string): string | undefined {
    const value = data[key];
    if (value === undefined || value === null) return undefined;
    if (typeof value === 'string') return value;
    return String(value);
  }
}
