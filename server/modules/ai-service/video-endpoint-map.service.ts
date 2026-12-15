import { Inject, Injectable, Logger } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { provider_config as providerConfig } from '@server/database/schema_spec';

/**
 * 视频端点按模型解析（配置驱动）
 *
 * 配置位置：app.provider_config.endpoints.video_by_model = { "<modelId>": "<path>" }
 * 例（智颖AI）：
 *   {
 *     "seedance-2.5-line2": "/sd25-xl2/generations",
 *     "sd-2.5-fullblood-line1": "/sd25-line1/generations",
 *     "seedance-2.0-special-98": "/seedance-2.0-special-98/generations",
 *     "happywan-line1": "/happywan-line1/generations"
 *   }
 *
 * 调用时按「服务商 base_url + 模型 id」查表，命中即用该 path；查不到回落
 * api_configs.video_endpoint（即 config.videoEndpoint）或 /generations。
 * 30s 内存缓存，改配置不必重启。
 */
@Injectable()
export class VideoEndpointMapService {
  private readonly logger = new Logger(VideoEndpointMapService.name);
  private cache = new Map<string, Map<string, string>>();
  private cacheAt = 0;
  private readonly ttlMs = 30_000;

  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase) {}

  /** 读全量映射（按 base_url 归一化），带 TTL 缓存 */
  private async load(): Promise<Map<string, Map<string, string>>> {
    const now = Date.now();
    if (now - this.cacheAt < this.ttlMs && this.cache.size >= 0 && this.cacheAt > 0) {
      return this.cache;
    }
    const rows = await this.db
      .select({ baseUrl: providerConfig.baseUrl, endpoints: providerConfig.endpoints })
      .from(providerConfig);
    const next = new Map<string, Map<string, string>>();
    for (const r of rows) {
      const raw = (r.endpoints ?? {}) as Record<string, unknown>;
      const byModel = raw.video_by_model;
      if (!byModel || typeof byModel !== 'object' || Array.isArray(byModel)) continue;
      const map = new Map<string, string>();
      for (const [model, path] of Object.entries(byModel as Record<string, unknown>)) {
        if (typeof path === 'string' && path.trim()) map.set(model, path.trim());
      }
      if (map.size > 0 && r.baseUrl) next.set(this.normalize(r.baseUrl), map);
    }
    this.cache = next;
    this.cacheAt = now;
    return next;
  }

  private normalize(baseUrl: string): string {
    return baseUrl.trim().replace(/\/+$/, '').toLowerCase();
  }

  /**
   * 解析某服务商 + 模型该用哪个视频端点
   * @param baseUrl api_configs.base_url
   * @param model 本次调用的模型 id
   * @param fallback api_configs.video_endpoint 或默认值
   */
  async resolve(baseUrl: string, model: string, fallback: string): Promise<string> {
    try {
      const all = await this.load();
      const hit = all.get(this.normalize(baseUrl))?.get(model);
      if (hit) return hit;
    } catch (err) {
      this.logger.warn(
        `[视频端点映射] 读取失败，回落 ${fallback}：${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return fallback;
  }

  /** 供页面/诊断：列出某服务商的按模型端点映射 */
  async listFor(baseUrl: string): Promise<Record<string, string>> {
    const all = await this.load();
    const map = all.get(this.normalize(baseUrl));
    return map ? Object.fromEntries(map.entries()) : {};
  }
}
