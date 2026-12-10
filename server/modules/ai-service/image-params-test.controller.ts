import { Controller, Get, Query } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { randomBytes } from 'crypto';
import { AiCacheService } from './ai-cache.service';
import { UnifiedAiService } from './unified-ai.service';
import type { AuthType, AiTaskType } from '@shared/api.interface';

const ZHIYING_CONFIG_ID = '3a48477c-c4fe-4462-bda5-04cf59479753';
const LJVIDEO_CONFIG_ID = 'fbf1ecd9-9212-4efd-824a-f150bdb2890c';

@Controller('api/debug/image-params-test')
export class ImageParamsTestController {
  constructor(
    private readonly httpService: HttpService,
    private readonly aiCacheService: AiCacheService,
    private readonly unifiedAiService: UnifiedAiService,
  ) {}

  @Get()
  async testParams() {
    const results: Record<string, unknown> = {};

    results.智颖 = await this.testProvider(ZHIYING_CONFIG_ID, 'gpt-image-2-line1', true);
    results.灵境 = await this.testProvider(LJVIDEO_CONFIG_ID, 'model-102055135080873998', false);

    return results;
  }

  private async testProvider(
    configId: string,
    model: string,
    isZhiying: boolean,
  ): Promise<Record<string, unknown>> {
    const config = await this.aiCacheService.getConfigById(configId);
    const base = config.baseUrl.replace(/\/$/, '');
    const endpoint = config.imageEndpoint || '/images/generations';
    const url = `${base}${endpoint}`;

    const headers: Record<string, string> = {
      ...this.aiCacheService.buildAuthHeaders(
        config.authType as AuthType,
        config.apiKey,
        config.authHeaderName,
      ),
      'Content-Type': 'application/json',
    };

    const prompt = 'a simple product on white background, minimal, 9:16 portrait';

    const testCases = [
      { name: 'aspect_ratio=9:16', body: { model, prompt, aspect_ratio: '9:16' } },
      { name: 'size=1024x1792', body: { model, prompt, size: '1024x1792' } },
      { name: 'aspectRatio=9:16', body: { model, prompt, aspectRatio: '9:16' } },
      { name: 'size=1024x1024', body: { model, prompt, size: '1024x1024' } },
    ];

    const caseResults: Record<string, unknown>[] = [];

    for (const tc of testCases) {
      const idempotencyKey = `test-${randomBytes(6).toString('hex')}`;
      const reqHeaders = { ...headers, 'Idempotency-Key': idempotencyKey };

      try {
        const resp = await firstValueFrom(
          this.httpService.post(url, tc.body, {
            headers: reqHeaders,
            timeout: 15000,
          }),
        );
        const data = resp.data as Record<string, unknown>;
        let success = false;
        let taskId = '';
        let errorMsg = '';

        if (!isZhiying) {
          if (data.code === 200 || data.code === 0) {
            const inner = data.data as Record<string, unknown> | undefined;
            taskId = (inner?.id as string) || '';
            success = !!taskId;
          } else {
            errorMsg = (data.message as string) || JSON.stringify(data).slice(0, 200);
          }
        } else {
          if (data.id && typeof data.id === 'string') {
            taskId = data.id;
            success = true;
          } else if (data.error) {
            errorMsg = typeof data.error === 'string'
              ? data.error
              : JSON.stringify(data.error).slice(0, 200);
          }
        }

        caseResults.push({
          test: tc.name,
          httpStatus: resp.status,
          success,
          taskId: taskId || null,
          error: errorMsg || null,
          responsePreview: JSON.stringify(data).slice(0, 300),
        });

        if (success && isZhiying && taskId) {
          try {
            const cancelUrl = `${base}/generations/${taskId}/cancel`;
            await firstValueFrom(
              this.httpService.post(cancelUrl, {}, {
                headers: reqHeaders,
                timeout: 10000,
              }),
            );
          } catch {
            // best-effort cancel
          }
        }
      } catch (err: any) {
        const respData = err.response?.data;
        caseResults.push({
          test: tc.name,
          httpStatus: err.response?.status || 'network_error',
          success: false,
          taskId: null,
          error: respData?.message || respData?.error || err.message || 'unknown',
          responsePreview: respData ? JSON.stringify(respData).slice(0, 300) : null,
        });
      }

      await new Promise((r) => setTimeout(r, 500));
    }

    return {
      endpoint: url,
      model,
      results: caseResults,
    };
  }

  @Get('full-test')
  async fullTest(@Query('ratio') ratio?: string) {
    const config = await this.aiCacheService.getConfigById(ZHIYING_CONFIG_ID);
    const base = config.baseUrl.replace(/\/$/, '');
    const genUrl = `${base}/generations`;

    const headers = {
      ...this.aiCacheService.buildAuthHeaders(
        config.authType as AuthType,
        config.apiKey,
        config.authHeaderName,
      ),
      'Content-Type': 'application/json',
    };

    const testRatios = [ratio || '1:1'];
    const results: Record<string, unknown> = {};

    for (const ratio of testRatios) {
      const body = {
        model: 'gpt-image-2-line1',
        prompt: 'a simple white vase on beige background, minimalist product photography, soft lighting',
        aspect_ratio: ratio,
      };

      const t0 = Date.now();
      try {
        const submitResp = await firstValueFrom(
          this.httpService.post<Record<string, unknown>>(genUrl, body, {
            headers: { ...headers, 'Idempotency-Key': `ft-${ratio}-${randomBytes(6).toString('hex')}` },
            timeout: 15000,
          }),
        );
        const submitData = submitResp.data;
        const taskId = submitData.id as string;

        if (!taskId) {
          results[ratio] = { submitFailed: true, response: JSON.stringify(submitData).slice(0, 200) };
          continue;
        }

        let finalStatus = '';
        let finalError = '';
        let resultUrl = '';
        const pollUrl = `${base}/generations/${taskId}`;
        const pollStart = Date.now();

        while (Date.now() - pollStart < 120000) {
          await new Promise((r) => setTimeout(r, 5000));
          const pollResp = await firstValueFrom(
            this.httpService.get<Record<string, unknown>>(pollUrl, { headers, timeout: 10000 }),
          );
          const pollData = pollResp.data;
          finalStatus = (pollData.status as string) || '';

          if (finalStatus === 'succeeded' || finalStatus === 'completed') {
            const outputs = pollData.outputs as Array<Record<string, unknown>> | undefined;
            if (outputs && outputs.length > 0) {
              resultUrl = (outputs[0].url as string) || (outputs[0].image_url as string) || '';
            }
            if (!resultUrl) {
              resultUrl = (pollData.result_url as string) || (pollData.image_url as string) || '';
            }
            break;
          }
          if (finalStatus === 'failed') {
            finalError = typeof pollData.error === 'string'
              ? pollData.error
              : JSON.stringify(pollData.error).slice(0, 200);
            break;
          }
        }

        results[ratio] = {
          submitHttp: submitResp.status,
          taskId,
          finalStatus,
          finalError: finalError || null,
          resultUrl: resultUrl || null,
          totalMs: Date.now() - t0,
        };
      } catch (err: any) {
        results[ratio] = {
          error: err.message,
          response: err.response?.data ? JSON.stringify(err.response.data).slice(0, 300) : null,
          totalMs: Date.now() - t0,
        };
      }
    }

    return { provider: '智颖 gpt-image-2-line1', endpoint: genUrl, results };
  }

  @Get('full-test-lj')
  async fullTestLj(@Query('ratio') ratio?: string) {
    const config = await this.aiCacheService.getConfigById(LJVIDEO_CONFIG_ID);
    const base = config.baseUrl.replace(/\/$/, '');
    const endpoint = config.imageEndpoint || '/images/generations';
    const genUrl = `${base}${endpoint}`;

    const headers = {
      ...this.aiCacheService.buildAuthHeaders(
        config.authType as AuthType,
        config.apiKey,
        config.authHeaderName,
      ),
      'Content-Type': 'application/json',
    };

    const testRatio = ratio || '9:16';
    const body = {
      model: 'model-102055135080873998',
      prompt: 'a simple white vase on beige background, minimalist product photography, soft lighting',
      aspect_ratio: testRatio,
    };

    const t0 = Date.now();
    try {
      const submitResp = await firstValueFrom(
        this.httpService.post<Record<string, unknown>>(genUrl, body, {
          headers: { ...headers, 'Idempotency-Key': `lj-ft-${randomBytes(6).toString('hex')}` },
          timeout: 15000,
        }),
      );
      const submitData = submitResp.data;
      const inner = (submitData.data || {}) as Record<string, unknown>;
      const taskId = (inner.id as string) || '';

      if (!taskId) {
        return {
          provider: '灵境',
          ratio: testRatio,
          submitFailed: true,
          submitHttp: submitResp.status,
          response: JSON.stringify(submitData).slice(0, 300),
        };
      }

      let finalStatus = '';
      let finalError = '';
      let resultUrl = '';
      const pollUrl = `${base}/runs/${taskId}`;
      const pollStart = Date.now();

      while (Date.now() - pollStart < 180000) {
        await new Promise((r) => setTimeout(r, 5000));
        const pollResp = await firstValueFrom(
          this.httpService.get<Record<string, unknown>>(pollUrl, { headers, timeout: 10000 }),
        );
        const pollData = pollResp.data;
        const innerPoll = (pollData.data || {}) as Record<string, unknown>;
        finalStatus = (innerPoll.status as string) || '';

        if (finalStatus === 'SUCCEEDED' || finalStatus === 'succeeded' || finalStatus === 'completed') {
          const outputs = innerPoll.outputs as Array<Record<string, unknown>> | undefined;
          if (outputs && outputs.length > 0) {
            resultUrl = (outputs[0].url as string) || (outputs[0].image_url as string) || '';
          }
          break;
        }
        if (finalStatus === 'FAILED' || finalStatus === 'failed') {
          finalError = (innerPoll.errorMessage as string) || (innerPoll.error as string)
            || (submitData.message as string) || '生成失败';
          break;
        }
      }

      return {
        provider: '灵境 model-102055135080873998',
        ratio: testRatio,
        endpoint: genUrl,
        submitHttp: submitResp.status,
        taskId,
        finalStatus,
        finalError: finalError || null,
        resultUrl: resultUrl || null,
        totalMs: Date.now() - t0,
      };
    } catch (err: any) {
      return {
        provider: '灵境',
        ratio: testRatio,
        error: err.message,
        response: err.response?.data ? JSON.stringify(err.response.data).slice(0, 300) : null,
        totalMs: Date.now() - t0,
      };
    }
  }

  @Get('unified-test')
  async unifiedTest(
    @Query('taskType') taskType: string = 'image_product_set',
    @Query('ratio') ratio: string = '9:16',
  ) {
    const t0 = Date.now();
    try {
      const result = await this.unifiedAiService.callImageGeneration(
        taskType as AiTaskType,
        'a beautiful vietnamese woman wearing black shapewear pants, standing in a modern minimalist living room, soft natural lighting, 9:16 vertical portrait, high quality, realistic photography',
        { aspectRatio: ratio, n: 1 },
      );
      return {
        taskType,
        ratio,
        success: result.success,
        providerConfigId: result.providerConfigId || null,
        model: result.model || null,
        url: result.result?.url || null,
        totalMs: Date.now() - t0,
        message: result.message,
        pointsCharged: result.pointsCharged,
        metadata: result.metadata || null,
      };
    } catch (err: any) {
      return {
        taskType,
        ratio,
        success: false,
        error: err.message,
        totalMs: Date.now() - t0,
      };
    }
  }
}
