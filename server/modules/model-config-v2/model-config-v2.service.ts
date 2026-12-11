import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { and, asc, eq, sql } from 'drizzle-orm';
import {
  model_binding as modelBinding,
  provider_config as providerConfig,
  provider_model as providerModel,
} from '@server/database/schema_spec';

export interface ProviderV2Item {
  providerCode: string;
  displayName: string;
  providerType: string;
  baseUrl: string | null;
  authType: string | null;
  priority: number | null;
  status: string;
  balance: string | null;
  maskedKey: string;
  capabilities: unknown;
  endpoints: unknown;
  modelCount: number;
  lastOkAt: string | null;
}

export interface ModelV2Item {
  modelId: string;
  modelName: string;
  capability: string;
  unitPrice: string | null;
  available: string;
}

export interface BindingV2Item {
  bindingId: string;
  callPoint: string;
  primaryModel: string;
  fallbackModels: Array<{ model: string; priority: number }>;
  params: unknown;
  timeoutS: number | null;
  concurrency: number | null;
  unitPrice: string | null;
  enabled: boolean;
  updatedAt: string | null;
}

const maskKey = (key: string | null | undefined): string => {
  if (!key) return '';
  const k = String(key);
  if (k.length <= 5) return k.length > 0 ? `${k[0]}***${k[k.length - 1]}` : '';
  return `${k.slice(0, 3)}***${k.slice(-2)}`;
};

@Injectable()
export class ModelConfigV2Service {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  /** 库里存的是 [{model,priority}]，也兼容纯字符串数组 */
  private normalizeFallbacks(raw: unknown): Array<{ model: string; priority: number }> {
    if (!Array.isArray(raw)) return [];
    return raw
      .map((item, idx) => {
        if (typeof item === 'string') return { model: item, priority: idx + 1 };
        const obj = item as { model?: string; priority?: number };
        if (!obj?.model) return null;
        return { model: obj.model, priority: obj.priority ?? idx + 1 };
      })
      .filter((x): x is { model: string; priority: number } => x !== null);
  }

  async listProviders(): Promise<ProviderV2Item[]> {
    const rows = await this.db.select().from(providerConfig).orderBy(asc(providerConfig.priority));
    const counts = await this.db
      .select({
        providerCode: providerModel.providerCode,
        n: sql<number>`count(*)::int`,
      })
      .from(providerModel)
      .groupBy(providerModel.providerCode);
    const countMap = new Map(counts.map((c) => [c.providerCode, Number(c.n)]));

    return rows.map((r) => ({
      providerCode: r.providerCode,
      displayName: r.displayName,
      providerType: r.providerType,
      baseUrl: r.baseUrl ?? null,
      authType: r.authType ?? null,
      priority: r.priority ?? null,
      status: r.status,
      balance: r.balance === null ? null : String(r.balance),
      maskedKey: maskKey(r.apiKeyEnc),
      capabilities: r.capabilities,
      endpoints: r.endpoints,
      modelCount: countMap.get(r.providerCode) ?? 0,
      lastOkAt: r.lastOkAt ? r.lastOkAt.toISOString() : null,
    }));
  }

  async getProvider(code: string): Promise<ProviderV2Item> {
    const all = await this.listProviders();
    const hit = all.find((p) => p.providerCode === code);
    if (!hit) throw new NotFoundException(`服务商不存在：${code}`);
    return hit;
  }

  async listModels(providerCode: string): Promise<ModelV2Item[]> {
    const rows = await this.db
      .select()
      .from(providerModel)
      .where(eq(providerModel.providerCode, providerCode))
      .orderBy(asc(providerModel.capability), asc(providerModel.modelId));
    return rows.map((r) => ({
      modelId: r.modelId,
      modelName: r.modelName,
      capability: r.capability,
      unitPrice: r.unitPrice === null ? null : String(r.unitPrice),
      available: r.available,
    }));
  }

  async listBindings(): Promise<BindingV2Item[]> {
    const rows = await this.db.select().from(modelBinding).orderBy(asc(modelBinding.callPoint));
    return rows.map((r) => ({
      bindingId: r.bindingId,
      callPoint: r.callPoint,
      primaryModel: r.primaryModel,
      fallbackModels: this.normalizeFallbacks(r.fallbackModels),
      params: r.params,
      timeoutS: r.timeoutS ?? null,
      concurrency: r.concurrency ?? null,
      unitPrice: r.unitPrice === null ? null : String(r.unitPrice),
      enabled: r.enabled,
      updatedAt: r.updatedAt ? r.updatedAt.toISOString() : null,
    }));
  }

  /** 按调用点独立更新绑定（不与其他调用点合并） */
  async updateBinding(
    callPoint: string,
    patch: Partial<{
      primaryModel: string;
      fallbackModels: Array<{ model: string; priority: number }>;
      params: Record<string, unknown>;
      timeoutS: number;
      concurrency: number;
      enabled: boolean;
    }>,
  ): Promise<BindingV2Item> {
    const existing = await this.db
      .select()
      .from(modelBinding)
      .where(eq(modelBinding.callPoint, callPoint))
      .limit(1);
    if (existing.length === 0) throw new NotFoundException(`调用点不存在：${callPoint}`);

    const update: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.primaryModel !== undefined) {
      if (!patch.primaryModel.trim()) throw new BadRequestException('主模型不能为空');
      update.primaryModel = patch.primaryModel.trim();
    }
    if (patch.fallbackModels !== undefined) {
      if (!Array.isArray(patch.fallbackModels)) throw new BadRequestException('备选模型必须是数组');
      update.fallbackModels = this.normalizeFallbacks(patch.fallbackModels);
    }
    if (patch.params !== undefined) update.params = patch.params;
    if (patch.timeoutS !== undefined) {
      update.timeoutS = patch.timeoutS === null || (patch.timeoutS as unknown) === '' ? null : Number(patch.timeoutS);
    }
    if (patch.concurrency !== undefined) {
      update.concurrency =
        patch.concurrency === null || (patch.concurrency as unknown) === '' ? null : Number(patch.concurrency);
    }
    if (patch.enabled !== undefined) update.enabled = Boolean(patch.enabled);

    await this.db.update(modelBinding).set(update).where(eq(modelBinding.callPoint, callPoint));
    const after = await this.listBindings();
    const hit = after.find((b) => b.callPoint === callPoint);
    if (!hit) throw new NotFoundException(`调用点不存在：${callPoint}`);
    return hit;
  }

  /** 更新服务商信息；apiKey 只可覆盖，不回读 */
  async updateProvider(
    code: string,
    patch: Partial<{
      displayName: string;
      baseUrl: string;
      authType: string;
      priority: number;
      status: string;
      apiKey: string;
      endpoints: Record<string, unknown>;
    }>,
  ): Promise<ProviderV2Item> {
    const existing = await this.db
      .select()
      .from(providerConfig)
      .where(eq(providerConfig.providerCode, code))
      .limit(1);
    if (existing.length === 0) throw new NotFoundException(`服务商不存在：${code}`);

    const update: Record<string, unknown> = {};
    if (patch.displayName !== undefined) update.displayName = patch.displayName.trim();
    if (patch.baseUrl !== undefined) update.baseUrl = patch.baseUrl.trim();
    if (patch.authType !== undefined) update.authType = patch.authType;
    if (patch.priority !== undefined) update.priority = Number(patch.priority);
    if (patch.status !== undefined) update.status = patch.status;
    if (patch.endpoints !== undefined) update.endpoints = patch.endpoints;
    if (patch.apiKey !== undefined && patch.apiKey.trim() && !/\*/.test(patch.apiKey)) {
      update.apiKeyEnc = patch.apiKey.trim();
    }
    if (Object.keys(update).length === 0) throw new BadRequestException('没有可更新的字段');

    await this.db.update(providerConfig).set(update).where(eq(providerConfig.providerCode, code));
    return this.getProvider(code);
  }

  /** 调用点可选模型：取该调用点当前主模型所属服务商的模型 + 全部视频/图片模型 */
  async optionsForCallPoint(callPoint: string) {
    const binding = (await this.listBindings()).find((b) => b.callPoint === callPoint);
    if (!binding) throw new NotFoundException(`调用点不存在：${callPoint}`);
    const rows = await this.db
      .select({
        modelId: providerModel.modelId,
        modelName: providerModel.modelName,
        capability: providerModel.capability,
        providerCode: providerModel.providerCode,
        unitPrice: providerModel.unitPrice,
        available: providerModel.available,
      })
      .from(providerModel)
      .where(and(eq(providerModel.available, 'active')))
      .orderBy(asc(providerModel.providerCode), asc(providerModel.modelId));
    return {
      callPoint,
      current: binding,
      options: rows.map((r) => ({
        modelId: r.modelId,
        modelName: r.modelName,
        capability: r.capability,
        providerCode: r.providerCode,
        unitPrice: r.unitPrice === null ? null : String(r.unitPrice),
      })),
    };
  }
}