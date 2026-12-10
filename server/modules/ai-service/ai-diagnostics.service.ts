import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import type {
  ModelCapability,
  TestConnectionResponse,
} from '@shared/api.interface';
import type { AuthType } from '@shared/api.interface';
import { AiCacheService } from './ai-cache.service';
import { AiAudioService } from './ai-audio.service';
import type { ModelListResponse } from './dto/ai-generation.dto';

@Injectable()
export class AiDiagnosticsService {
  private readonly logger = new Logger(AiDiagnosticsService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly aiCacheService: AiCacheService,
    private readonly aiAudioService: AiAudioService,
  ) {}

  // ====== 测试连接 ======

  async testConnection(
    configId: string,
    capability: ModelCapability = 'text',
  ): Promise<TestConnectionResponse> {
    const startTime = Date.now();
    const config = await this.aiCacheService.getConfigById(configId);

    // 统一使用 /models 端点测试连通性
    const endpoint = config.modelsEndpoint;

    const url = this.aiCacheService.buildUrl(config.baseUrl, endpoint);
    const headers = {
      ...this.aiCacheService.buildAuthHeaders(
        config.authType as AuthType,
        config.apiKey,
        config.authHeaderName,
      ),
      'Content-Type': 'application/json',
    };

    let responseStatus: number | undefined;
    let responseTime = 0;
    let modelCount = 0;

    try {
      const response = await firstValueFrom(
        this.httpService.get<ModelListResponse>(url, {
          headers,
          timeout: 15000,
        }),
      );
      responseStatus = response.status;
      responseTime = Date.now() - startTime;
      modelCount = response.data.data?.length ?? 0;

      const balanceResult = await this.getBalance(configId).catch(() => null);
      const balance = balanceResult?.success ? balanceResult.balance : undefined;
      const balanceDetails = balanceResult?.success
        ? (balanceResult as { details?: Record<string, string | number> }).details
        : undefined;

      return {
        success: true,
        message: '连接成功',
        modelCount,
        balance,
        balanceDetails,
        requestUrl: url,
        responseStatus,
        responseTime,
      };
    } catch (error) {
      responseTime = Date.now() - startTime;
      const err = error as { response?: { status?: number }; message?: string };
      responseStatus = err.response?.status;
      const message = this.aiCacheService.getAxiosErrorMsg(error);

      return {
        success: false,
        message,
        requestUrl: url,
        responseStatus,
        responseTime,
      };
    }
  }

  // ====== 查询余额 ======

  async getBalance(
    configId: string,
  ): Promise<{
    success: boolean;
    message: string;
    balance?: string;
    details?: Record<string, string | number>;
    raw?: unknown;
  }> {
    const config = await this.aiCacheService.getConfigById(configId);
    const base = config.baseUrl.replace(/\/$/, '');
    const headers = {
      ...this.aiCacheService.buildAuthHeaders(
        config.authType as AuthType,
        config.apiKey,
        config.authHeaderName,
      ),
      'Content-Type': 'application/json',
    };

    const platformLower = config.platform.toLowerCase();
    const isZhiying = platformLower.includes('zhiying') || platformLower.includes('智颖');
    const isZhizengzeng = platformLower.includes('zhizengzeng') || platformLower.includes('智增增');
    const isNewAPIPlatform = platformLower.includes('wuye') || platformLower.includes('无夜');

    type EndpointSpec = { url: string; method: 'GET' | 'POST' };
    let endpoints: EndpointSpec[];
    if (isZhiying) {
      endpoints = [{ url: `${base}/usage`, method: 'GET' }];
    } else if (isZhizengzeng) {
      endpoints = [
        { url: `${base}/dashboard/billing/credit_grants`, method: 'POST' },
        { url: `${base}/v1/dashboard/billing/credit_grants`, method: 'POST' },
        { url: `${base}/user/info`, method: 'GET' },
        { url: `${base}/v1/user/info`, method: 'GET' },
        { url: `${base}/usage`, method: 'GET' },
        { url: `${base}/dashboard/billing/subscription`, method: 'GET' },
        { url: `${base}/v1/dashboard/billing/subscription`, method: 'GET' },
      ];
    } else if (isNewAPIPlatform) {
      // NewAPI/OneAPI 兼容平台通用余额端点
      endpoints = [
        { url: `${base}/dashboard/billing/credit_grants`, method: 'GET' },
        { url: `${base}/billing/credit_grants`, method: 'GET' },
        { url: `${base}/wallet/balance`, method: 'GET' },
        { url: `${base}/user/info`, method: 'GET' },
        { url: `${base}/usage`, method: 'GET' },
        { url: `${base}/dashboard/billing/subscription`, method: 'GET' },
      ];
    } else {
      endpoints = [
        { url: `${base}/dashboard/billing/credit_grants`, method: 'GET' },
        { url: `${base}/billing/credit_grants`, method: 'GET' },
        { url: `${base}/wallet/balance`, method: 'GET' },
        { url: `${base}/usage`, method: 'GET' },
        { url: `${base}/dashboard/billing/subscription`, method: 'GET' },
      ];
    }

    for (const ep of endpoints) {
      try {
        const request$ = ep.method === 'POST'
          ? this.httpService.post<Record<string, unknown>>(ep.url, {}, { headers, timeout: 10000 })
          : this.httpService.get<Record<string, unknown>>(ep.url, { headers, timeout: 10000 });
        const response = await firstValueFrom(request$);
        const data = response.data;
        const parsed = this.extractBalanceFromResponse(data);
        if (parsed.balance !== undefined) {
          return {
            success: true,
            message: '查询成功',
            balance: parsed.balance,
            details: parsed.details,
            raw: data,
          };
        }
        continue;
      } catch (error) {
        const status = (error as { response?: { status?: number } }).response?.status;
        if (status === 404 || status === 401 || status === 403 || status === 405) {
          continue;
        }
        const message = this.aiCacheService.getAxiosErrorMsg(error);
        this.logger.debug(`余额接口 ${ep.url} 调用失败: ${message}`);
        continue;
      }
    }

    return {
      success: false,
      message: '未找到可用的余额查询接口（该服务商可能未提供余额查询端点）',
    };
  }

  private extractBalanceFromResponse(
    data: Record<string, unknown>,
  ): { balance: string | undefined; details?: Record<string, string | number> } {
    const source = this.unwrapData(data);
    const details: Record<string, string | number> = {};

    // 智增增格式：{ code: 0, grants: { available_amount: '8.2291', total_used: ... } }
    const grants = source['grants'];
    if (grants && typeof grants === 'object') {
      const grantObj = grants as Record<string, unknown>;
      const amountFields: Array<{ key: string; label: string; suffix?: string }> = [
        { key: 'available_amount', label: '剩余可用', suffix: '$' },
        { key: 'total_used', label: '已使用', suffix: '$' },
        { key: 'total_granted', label: '累计总额', suffix: '$' },
        { key: 'total_available', label: '剩余可用', suffix: '$' },
        { key: 'used_amount', label: '已使用', suffix: '$' },
        { key: 'granted_amount', label: '累计总额', suffix: '$' },
      ];
      for (const field of amountFields) {
        const val = grantObj[field.key];
        if (typeof val === 'string' || typeof val === 'number') {
          details[field.label] = `${field.suffix ?? ''}${val}`;
        }
      }
    }

    const grantFields: Array<{ key: string; label: string; suffix?: string }> = [
      { key: 'total_granted', label: '累计总额' },
      { key: 'total_used', label: '已使用' },
      { key: 'total_available', label: '剩余可用' },
      { key: 'granted', label: '总额' },
      { key: 'used', label: '已用' },
      { key: 'available', label: '可用' },
      { key: 'total_granted_usd', label: '累计总额', suffix: '$' },
      { key: 'total_used_usd', label: '已使用', suffix: '$' },
      { key: 'total_available_usd', label: '剩余可用', suffix: '$' },
    ];
    for (const field of grantFields) {
      const val = source[field.key];
      if (typeof val === 'string' || typeof val === 'number') {
        details[field.label] = field.suffix ? `${field.suffix}${val}` : val;
      }
    }

    const directBalanceFields = [
      { key: 'balance', suffix: '' },
      { key: 'available_balance', suffix: '' },
      { key: 'remaining_balance', suffix: '' },
      { key: 'credits', suffix: '' },
      { key: 'credit', suffix: '' },
      { key: 'points', suffix: '' },
      { key: 'balance_points', suffix: ' 积分' },
      { key: 'total_available', suffix: '' },
      { key: 'available', suffix: '' },
      { key: 'remaining', suffix: '' },
    ];
    for (const field of directBalanceFields) {
      const val = source[field.key];
      if (typeof val === 'string' || typeof val === 'number') {
        const numVal = typeof val === 'string' ? Number(val) : val;
        if (!Number.isNaN(numVal) && numVal === 0) {
          details['剩余'] = `${field.suffix}${val}`;
          return { balance: `${field.suffix}${val}`, details: Object.keys(details).length > 0 ? details : { '剩余': `${field.suffix}${val}` } };
        }
        return { balance: `${field.suffix}${val}`, details: Object.keys(details).length > 0 ? details : undefined };
      }
    }

    const softLimit = source['soft_limit_usd'];
    const hardLimit = source['hard_limit_usd'];
    const systemHardLimit = source['system_hard_limit_usd'];
    if (typeof hardLimit === 'number') {
      const totalLimit = typeof systemHardLimit === 'number' ? systemHardLimit : hardLimit;
      if (typeof softLimit === 'number') {
        const available = totalLimit - softLimit;
        details['总额度'] = `$${totalLimit.toFixed(2)}`;
        details['已用额度'] = `$${softLimit.toFixed(4)}`;
        details['剩余额度'] = `$${available.toFixed(4)}`;
        if (available > 0) {
          return { balance: `$${available.toFixed(4)}`, details };
        }
        details['提示'] = '额度已用尽，此为套餐上限非可用余额';
        return { balance: undefined, details };
      }
      details['总额度'] = `$${totalLimit.toFixed(2)}`;
      details['提示'] = '仅获取到套餐额度上限，无可用余额数据';
      return { balance: undefined, details };
    }

    if (Object.keys(details).length > 0 && details['剩余可用'] !== undefined) {
      return { balance: String(details['剩余可用']), details };
    }
    if (Object.keys(details).length > 0 && details['可用'] !== undefined) {
      return { balance: String(details['可用']), details };
    }

    // 智增增 grants 对象可能只有 available_amount 一个字段
    if (grants && typeof grants === 'object') {
      const grantObj = grants as Record<string, unknown>;
      const avail = grantObj['available_amount'] ?? grantObj['available'] ?? grantObj['balance'];
      if (typeof avail === 'string' || typeof avail === 'number') {
        const balanceStr = `$${avail}`;
        return { balance: balanceStr, details: Object.keys(details).length > 0 ? details : { '剩余可用': balanceStr } };
      }
    }

    return { balance: undefined, details: Object.keys(details).length > 0 ? details : undefined };
  }

  private unwrapData(data: Record<string, unknown>): Record<string, unknown> {
    if (data && typeof data === 'object' && 'data' in data && data['data'] && typeof data['data'] === 'object') {
      return data['data'] as Record<string, unknown>;
    }
    return data;
  }

  // ====== 测试 TTS 调用 ======

  /**
   * 测试 TTS 调用是否正常（最小化测试：10 字以内短文本）
   */
  async testTts(
    configId: string,
    model: string,
    text?: string,
    voiceParam?: string,
  ): Promise<{
    success: boolean;
    message: string;
    duration?: number;
    fileSize?: number;
    format?: string;
    endpoint?: string;
    model?: string;
  }> {
    const config = await this.aiCacheService.getConfigById(configId);
    if (!config.isEnabled) {
      return { success: false, message: '服务商已禁用' };
    }

    const testText = (text || '你好世界').trim().slice(0, 20);
    const endpoint = this.getTtsEndpoint(config);
    const url = this.aiCacheService.buildUrl(config.baseUrl, endpoint);
    const format = 'mp3';
    const voice = voiceParam || 'alloy';

    const headers = {
      ...this.aiCacheService.buildAuthHeaders(
        config.authType as AuthType,
        config.apiKey,
        config.authHeaderName,
      ),
      'Content-Type': 'application/json',
      Accept: `audio/${format}`,
    };

    this.logger.log(
      `[TTS 测试] 请求: url=${url} model=${model} voice=${voice} text="${testText}"`,
    );

    try {
      const response = await firstValueFrom(
        this.httpService.post(
          url,
          {
            model,
            input: testText,
            voice,
            response_format: format,
          },
          {
            headers,
            timeout: 60000,
            responseType: 'arraybuffer',
          },
        ),
      );

      const audioBuffer = Buffer.from(response.data as ArrayBuffer);
      const fileSize = audioBuffer.length;

      if (fileSize === 0) {
        return {
          success: false,
          message: 'TTS 返回音频为空',
          endpoint,
        };
      }

      // 尝试用 ffprobe 检测时长
      let duration = 0;
      try {
        duration = await this.aiAudioService.measureAudioDuration(audioBuffer, format);
      } catch (err) {
        this.logger.error(
          'ffprobe 检测音频时长失败，使用估算值',
          err instanceof Error ? err.stack : String(err),
        );
        const isChinese = /[\u4e00-\u9fa5]/.test(testText);
        duration = isChinese
          ? testText.length / 4
          : testText.split(/\s+/).length / 3.5;
      }

      this.logger.log(
        `[TTS 测试] 成功: model=${model} size=${fileSize}bytes duration=${duration}s`,
      );

      return {
        success: true,
        message: 'TTS 调用成功',
        duration: Number(duration.toFixed(2)),
        fileSize,
        format,
        endpoint,
        model,
      };
    } catch (error) {
      const errMsg = this.aiCacheService.getAxiosErrorMsg(error);
      const errStatus = (error as { response?: { status?: number } }).response?.status;
      this.logger.warn(`[TTS 测试] 失败: status=${errStatus} msg=${errMsg}`);

      return {
        success: false,
        message: errMsg,
        endpoint,
        model,
      };
    }
  }

  private getTtsEndpoint(config: { baseUrl: string; [key: string]: unknown }): string {
    const ep = (config as { ttsEndpoint?: string }).ttsEndpoint;
    if (ep && typeof ep === 'string' && ep.trim().length > 0) {
      return ep;
    }
    return '/audio/speech';
  }
}
