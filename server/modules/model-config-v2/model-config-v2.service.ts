import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { AiCacheService } from '../ai-service/ai-cache.service';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  model_binding as modelBinding,
  provider_config as providerConfig,
  provider_model as providerModel,
} from '@server/database/schema_spec';
import { apiConfigs } from '@server/database/schema';

/** 视为「可用」的 provider_model.available 取值（历史数据里 true/active/available 混用） */
const AVAILABLE_VALUES = new Set(['true', 'active', 'available']);
const isModelAvailable = (v: string | null | undefined): boolean =>
  AVAILABLE_VALUES.has(String(v ?? '').toLowerCase());

const CAPABILITY_BY_MEDIA: Record<string, string> = {
  video: 'video_generation',
  image: 'image_generation',
  audio: 'audio',
  speech: 'audio',
  text: 'text',
};

const inferCapability = (modelId: string, media?: string): string => {
  if (media && CAPABILITY_BY_MEDIA[media.toLowerCase()]) {
    return CAPABILITY_BY_MEDIA[media.toLowerCase()];
  }
  const id = modelId.toLowerCase();
  if (/seedance|sora|kling|veo|wan|muse|video/.test(id)) return 'video_generation';
  if (/image|dall|banana|imagen|flux/.test(id)) return 'image_generation';
  if (/tts|speech|audio|voice/.test(id)) return 'tts';
  if (/whisper|asr|transcri/.test(id)) return 'asr';
  if (/embed/.test(id)) return 'embedding';
  if (/vision|vl-|-vl/.test(id)) return 'vision';
  return 'text';
};

interface ParsedModel {
  modelId: string;
  modelName: string;
  capability: string;
  available: boolean;
}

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
  // 长 key 保留前缀 6 位与后 4 位，便于用户跨页面对照同一把 key
  if (k.length > 14) return `${k.slice(0, 6)}***${k.slice(-4)}`;
  return `${k.slice(0, 3)}***${k.slice(-2)}`;
};

@Injectable()
export class ModelConfigV2Service {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly http: HttpService,
    private readonly moduleRef: ModuleRef,
  ) {}

  /**
   * 配置面 → 运行时面同步：v2「模型绑定」写的是 app.model_binding，
   * 而 ai-cache 运行时读的是 public.task_bindings；不同步就会出现「页面改了、线上没变」。
   * 由数据库函数 app.sync_runtime_binding 完成（幂等），随后清空绑定缓存使其立即生效。
   */
  private async syncRuntimeBinding(callPoint: string): Promise<void> {
    try {
      await this.db.execute(sql`SELECT app.sync_runtime_binding(${callPoint})`);
    } catch (err) {
      this.logger.warn(
        `运行时绑定同步失败 callPoint=${callPoint}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return;
    }
    try {
      const cache = this.moduleRef.get(AiCacheService, { strict: false });
      cache?.invalidateBindingsCache();
    } catch {
      /* 缓存清了更好，拿不到也无所谓（TTL 5 分钟内自然过期） */
    }
  }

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
    await this.syncRuntimeBinding(callPoint);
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
      capabilities: string[];
      balance: string | null;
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
    if (patch.capabilities !== undefined && Array.isArray(patch.capabilities)) {
      update.capabilities = patch.capabilities;
    }
    if (patch.balance !== undefined) update.balance = patch.balance;
    if (patch.apiKey !== undefined && patch.apiKey.trim() && !/\*/.test(patch.apiKey)) {
      update.apiKeyEnc = patch.apiKey.trim();
    }
    if (Object.keys(update).length === 0) throw new BadRequestException('没有可更新的字段');

    await this.db.update(providerConfig).set(update).where(eq(providerConfig.providerCode, code));

    // 运行时镜像同步：改 Key / Base URL / 状态 / 优先级 必须同时落到 public.api_configs，
    // 否则生产调用（UnifiedAiService 读 api_configs）看不到新 Key
    const mirror = await this.findMirrorRow(
      existing[0].baseUrl ?? null,
      typeof update.baseUrl === 'string' ? update.baseUrl : null,
    );
    if (mirror) {
      const mirrorPatch: Record<string, unknown> = {};
      if (typeof update.apiKeyEnc === 'string') {
        mirrorPatch.apiKey = update.apiKeyEnc;
        mirrorPatch.maskedKey = maskKey(update.apiKeyEnc);
      }
      if (typeof update.baseUrl === 'string') mirrorPatch.baseUrl = update.baseUrl;
      if (typeof update.status === 'string') {
        mirrorPatch.status = update.status;
        mirrorPatch.isEnabled = update.status !== 'disabled';
      }
      if (typeof update.priority === 'number') mirrorPatch.priority = update.priority;
      if (Array.isArray(update.capabilities)) mirrorPatch.capabilityTypes = update.capabilities;
      if (typeof update.authType === 'string') mirrorPatch.authType = update.authType;
      if (update.endpoints && typeof update.endpoints === 'object') {
        const ep = update.endpoints as Record<string, string>;
        if (ep.chat) mirrorPatch.chatEndpoint = ep.chat;
        if (ep.image) mirrorPatch.imageEndpoint = ep.image;
        if (ep.vision) mirrorPatch.visionEndpoint = ep.vision;
        if (ep.video) mirrorPatch.videoEndpoint = ep.video;
        if (ep.models) mirrorPatch.modelsEndpoint = ep.models;
      }
      if (Object.keys(mirrorPatch).length > 0) {
        mirrorPatch.updatedAt = new Date();
        await this.db.update(apiConfigs).set(mirrorPatch).where(eq(apiConfigs.id, mirror.id));
        this.logger.log(
          `[API授权] ${code} 已同步运行时镜像行 ${mirror.platform}：${Object.keys(mirrorPatch).join(',')}`,
        );
      }
    }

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
      .where(inArray(providerModel.available, ['true', 'active', 'available']))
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

  // ===================================================================
  // 服务商管理（API 授权页专用）：唯一入口，读写 app.provider_config / app.provider_model
  // 运行时仍读 public.api_configs，这里做「镜像同步」，保证改 Key 立即对生产生效
  // ===================================================================

  private readonly logger = new Logger(ModelConfigV2Service.name);

  private buildUrl(baseUrl: string, endpoint: string): string {
    const base = baseUrl.replace(/\/$/, '');
    const ep = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    return `${base}${ep}`;
  }

  private getEndpoints(row: { endpoints: unknown }): Record<string, string> {
    const raw = (row.endpoints ?? {}) as Record<string, unknown>;
    const pick = (k: string, def: string): string =>
      typeof raw[k] === 'string' && raw[k] ? String(raw[k]) : def;
    return {
      chat: pick('chat', '/chat/completions'),
      image: pick('image', '/images/generations'),
      vision: pick('vision', '/chat/completions'),
      video: pick('video', '/generations'),
      models: pick('models', '/models'),
      tts: pick('tts', '/audio/speech'),
      asr: pick('asr', '/audio/transcriptions'),
    };
  }

  /** 找到 app 服务商对应的运行时 api_configs 行（按 base_url 匹配） */
  private async findMirrorRow(
    oldBaseUrl: string | null,
    newBaseUrl?: string | null,
  ) {
    const candidates = [newBaseUrl, oldBaseUrl].filter(Boolean) as string[];
    if (candidates.length === 0) return null;
    for (const base of candidates) {
      const rows = await this.db
        .select()
        .from(apiConfigs)
        .where(eq(apiConfigs.baseUrl, base))
        .limit(1);
      if (rows.length > 0) return rows[0];
    }
    return null;
  }

  private async authHeadersFor(code: string): Promise<{
    headers: Record<string, string>;
    apiKey: string;
    baseUrl: string;
    endpoints: Record<string, string>;
  }> {
    const rows = await this.db
      .select()
      .from(providerConfig)
      .where(eq(providerConfig.providerCode, code))
      .limit(1);
    if (rows.length === 0) throw new NotFoundException(`服务商不存在：${code}`);
    const row = rows[0];
    const mirror = await this.findMirrorRow(row.baseUrl);
    const authType = (row.authType ?? mirror?.authType ?? 'bearer').toLowerCase();
    const headerName = mirror?.authHeaderName || 'X-API-Key';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authType === 'custom_header') headers[headerName] = row.apiKeyEnc;
    else if (authType === 'bearer') headers.Authorization = `Bearer ${row.apiKeyEnc}`;
    return {
      headers,
      apiKey: row.apiKeyEnc,
      baseUrl: row.baseUrl ?? mirror?.baseUrl ?? '',
      endpoints: this.getEndpoints(row),
    };
  }

  /** 解析各家模型清单：OpenAI 标准 / data.models / 智颖（media_type+status）/ 灵境信封 */
  private parseModelList(data: unknown): ParsedModel[] {
    const envelope = data as Record<string, unknown>;
    if (envelope && typeof envelope === 'object' && !Array.isArray(envelope)) {
      const code = envelope.code;
      if (typeof code === 'number' && code !== 0 && code !== 200) {
        throw new BadRequestException(
          `服务商返回错误信封 code=${code}：${String(envelope.message ?? '')}`,
        );
      }
    }
    let list: unknown[] | null = null;
    if (Array.isArray(data)) list = data;
    else if (data && typeof data === 'object') {
      const d = data as Record<string, unknown>;
      if (Array.isArray(d.data)) list = d.data;
      else if (Array.isArray(d.models)) list = d.models;
      else if (Array.isArray(d.result)) list = d.result;
      else if (d.data && typeof d.data === 'object') {
        const inner = d.data as Record<string, unknown>;
        if (Array.isArray(inner.models)) list = inner.models;
        else if (Array.isArray(inner.data)) list = inner.data;
      }
    }
    if (!list) throw new BadRequestException('服务商模型列表格式不支持');

    const out: ParsedModel[] = [];
    const seen = new Set<string>();
    for (const raw of list) {
      let id = '';
      let name = '';
      let media: string | undefined;
      let available = true;
      if (typeof raw === 'string') {
        id = raw;
      } else if (raw && typeof raw === 'object') {
        const m = raw as Record<string, unknown>;
        const cand = m.id ?? m.model ?? m.model_id ?? m.name;
        if (typeof cand === 'string') id = cand;
        if (typeof m.display_name === 'string') name = m.display_name;
        else if (typeof m.name === 'string' && typeof m.id === 'string') name = m.name;
        if (typeof m.media_type === 'string') media = m.media_type;
        const st = String(m.status ?? m.state ?? '').toLowerCase();
        if (st === 'maintenance' || st === 'offline' || st === 'unavailable') available = false;
        if (m.available === false) available = false;
      }
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({
        modelId: id,
        modelName: name || id,
        capability: inferCapability(id, media),
        available,
      });
    }
    return out;
  }

  /** 新建服务商（同时建运行时镜像行，保证可被调用点绑定使用） */
  async createProvider(dto: {
    providerCode?: string;
    displayName: string;
    providerType?: string;
    apiKey: string;
    baseUrl: string;
    authType?: string;
    authHeaderName?: string;
    capabilities?: string[];
    endpoints?: Record<string, string>;
    priority?: number;
    status?: string;
    balance?: string | null;
  }): Promise<ProviderV2Item> {
    const displayName = String(dto.displayName ?? '').trim();
    const apiKey = String(dto.apiKey ?? '').trim();
    const baseUrl = String(dto.baseUrl ?? '').trim();
    if (!displayName) throw new BadRequestException('服务商名称不能为空');
    if (!apiKey) throw new BadRequestException('API Key 不能为空');
    if (!baseUrl) throw new BadRequestException('Base URL 不能为空');

    let code = String(dto.providerCode ?? '').trim();
    if (!code) {
      const host = (() => {
        try {
          return new URL(baseUrl).hostname.replace(/[^a-z0-9]/gi, '').toLowerCase();
        } catch {
          return '';
        }
      })();
      code = (host || 'provider').slice(0, 40);
    }
    const dup = await this.db
      .select({ c: providerConfig.providerCode })
      .from(providerConfig)
      .where(eq(providerConfig.providerCode, code))
      .limit(1);
    if (dup.length > 0) code = `${code}-${Math.random().toString(36).slice(2, 6)}`;

    const status = dto.status ?? 'connected';
    const endpoints = this.getEndpoints({ endpoints: dto.endpoints ?? {} });
    const capabilities = Array.isArray(dto.capabilities) ? dto.capabilities : [];

    await this.db.insert(providerConfig).values({
      providerCode: code,
      displayName,
      providerType: dto.providerType ?? 'provider_b',
      apiKeyEnc: apiKey,
      balance: dto.balance ?? null,
      capabilities,
      status,
      baseUrl,
      authType: dto.authType ?? 'bearer',
      endpoints,
      priority: dto.priority ?? 50,
    });

    // 运行时镜像行
    await this.db.insert(apiConfigs).values({
      platform: displayName,
      purpose: '',
      apiKey,
      status,
      monthlyUsage: '',
      providerType: (dto.providerType ?? 'provider_b') === 'provider_a' ? 'a' : 'b',
      baseUrl,
      maskedKey: maskKey(apiKey),
      capabilityTypes: capabilities,
      authType: dto.authType ?? 'bearer',
      authHeaderName: dto.authHeaderName ?? 'X-API-Key',
      chatEndpoint: endpoints.chat,
      imageEndpoint: endpoints.image,
      visionEndpoint: endpoints.vision,
      videoEndpoint: endpoints.video,
      modelsEndpoint: endpoints.models,
      modelSource: 'auto',
      customModels: [],
      priority: dto.priority ?? 50,
      isEnabled: status !== 'disabled',
      isBuiltin: false,
      remark: '',
    });

    this.logger.log(`[API授权] 新建服务商 ${code}（${displayName}）并同步运行时镜像行`);
    return this.getProvider(code);
  }

  /** 删除前的引用检查 */
  async deleteCheck(code: string): Promise<{
    canDelete: boolean;
    references: { taskBindings: number; modelBindings: number };
    message: string;
  }> {
    const mirror = await this.findMirrorRow(
      (await this.db
        .select({ baseUrl: providerConfig.baseUrl })
        .from(providerConfig)
        .where(eq(providerConfig.providerCode, code))
        .limit(1))[0]?.baseUrl ?? null,
    );
    const models = await this.db
      .select({ modelId: providerModel.modelId })
      .from(providerModel)
      .where(eq(providerModel.providerCode, code));
    const modelIds = models.map((m) => m.modelId);

    let taskBindings = 0;
    if (mirror) {
      const r = await this.db.execute(sql`
        SELECT count(*)::int AS n FROM public.task_bindings
        WHERE primary_provider_id = ${mirror.id}
           OR fallback_providers @> ${JSON.stringify([{ providerId: mirror.id }])}::jsonb
      `);
      taskBindings = Number((r as unknown as Array<{ n: number }>)[0]?.n ?? 0);
    }
    let modelBindings = 0;
    if (modelIds.length > 0) {
      const r = await this.db.execute(sql`
        SELECT count(*)::int AS n FROM app.model_binding
        WHERE primary_model = ANY(${sql.raw(`ARRAY[${modelIds.map((m) => `'${m.replace(/'/g, "''")}'`).join(',')}]::varchar[]`)})
      `);
      modelBindings = Number((r as unknown as Array<{ n: number }>)[0]?.n ?? 0);
    }
    const canDelete = taskBindings === 0;
    return {
      canDelete,
      references: { taskBindings, modelBindings },
      message: canDelete
        ? modelBindings > 0
          ? `有 ${modelBindings} 个调用点仍绑定该服务商模型，删除后需改绑`
          : '无引用，可安全删除'
        : `有 ${taskBindings} 个运行时任务绑定该服务商，请先改绑`,
    };
  }

  async deleteProvider(code: string): Promise<{ success: true; deletedModels: number }> {
    const check = await this.deleteCheck(code);
    if (!check.canDelete) throw new BadRequestException(check.message);
    const row = (
      await this.db
        .select()
        .from(providerConfig)
        .where(eq(providerConfig.providerCode, code))
        .limit(1)
    )[0];
    if (!row) throw new NotFoundException(`服务商不存在：${code}`);
    const mirror = await this.findMirrorRow(row.baseUrl);
    const del = await this.db
      .delete(providerModel)
      .where(eq(providerModel.providerCode, code))
      .returning({ modelId: providerModel.modelId });
    await this.db.delete(providerConfig).where(eq(providerConfig.providerCode, code));
    if (mirror) {
      await this.db.delete(apiConfigs).where(eq(apiConfigs.id, mirror.id));
    }
    this.logger.log(`[API授权] 删除服务商 ${code}，连带 ${del.length} 个模型行`);
    return { success: true, deletedModels: del.length };
  }

  /** 刷新模型：拉取服务商真实清单并写回 provider_model（主键冲突跳过并记录） */
  async refreshModels(code: string): Promise<{
    total: number;
    added: number;
    updated: number;
    unavailable: number;
    blocked: string[];
    skipped: Array<{ modelId: string; reason: string }>;
    syncedAt: string;
    note?: string;
  }> {
    const { headers, baseUrl, endpoints } = await this.authHeadersFor(code);
    const url = this.buildUrl(baseUrl, endpoints.models);
    const res = await firstValueFrom(
      this.http.get<unknown>(url, { headers, timeout: 20000 }),
    );
    const parsed = this.parseModelList(res.data);
    if (parsed.length === 0) throw new BadRequestException('拉取到的模型列表为空');

    // 黑名单（provider_config.model_blacklist）：命中即强制不可用，刷新也不会把它放出来
    const cfgRow = (
      await this.db
        .select({ blacklist: providerConfig.modelBlacklist })
        .from(providerConfig)
        .where(eq(providerConfig.providerCode, code))
        .limit(1)
    )[0];
    const blacklist = new Set(
      (Array.isArray(cfgRow?.blacklist) ? (cfgRow?.blacklist as string[]) : []).map((x) => String(x)),
    );
    const blocked: string[] = [];
    for (const m of parsed) {
      if (blacklist.has(m.modelId) && m.available) {
        m.available = false;
        blocked.push(m.modelId);
      }
    }

    const ids = parsed.map((m) => m.modelId);
    const existing = await this.db
      .select()
      .from(providerModel)
      .where(inArray(providerModel.modelId, ids));
    const existingMap = new Map(existing.map((r) => [r.modelId, r]));

    const skipped: Array<{ modelId: string; reason: string }> = [];
    const now = new Date();
    let added = 0;
    let updated = 0;
    let unavailable = 0;

    // 单次插入上限：超大盘（如 900+ 文本模型）只同步已有行的状态，避免把绑定下拉刷爆
    const INSERT_LIMIT = 300;
    const allowInsert = parsed.length <= INSERT_LIMIT;

    for (const m of parsed) {
      const hit = existingMap.get(m.modelId);
      if (hit && hit.providerCode !== code) {
        skipped.push({
          modelId: m.modelId,
          reason: `主键已被 ${hit.providerCode} 占用（provider_model.model_id 为全局主键）`,
        });
        continue;
      }
      if (!m.available) unavailable += 1;
      if (hit) {
        await this.db
          .update(providerModel)
          .set({
            modelName: m.modelName,
            capability: m.capability,
            available: m.available ? 'true' : 'false',
            refreshedAt: now,
          })
          .where(eq(providerModel.modelId, m.modelId));
        updated += 1;
      } else if (allowInsert) {
        await this.db.insert(providerModel).values({
          modelId: m.modelId,
          providerCode: code,
          modelName: m.modelName,
          capability: m.capability,
          available: m.available ? 'true' : 'false',
          refreshedAt: now,
        });
        added += 1;
      } else {
        skipped.push({
          modelId: m.modelId,
          reason: `模型清单过大（${parsed.length} 条），仅同步已有模型，不自动新增`,
        });
      }
    }

    await this.db
      .update(providerConfig)
      .set({ lastOkAt: now })
      .where(eq(providerConfig.providerCode, code));

    // 刷新后把模型目录同步进运行时镜像（api_configs.custom_models），否则调用侧仍按旧目录校验 -> “模型不在服务商目录中”
    await this.syncRuntimeModelCatalog(code);

    return {
      total: parsed.length,
      added,
      updated,
      unavailable,
      blocked,
      skipped,
      syncedAt: now.toISOString(),
      note: allowInsert ? undefined : `模型清单 ${parsed.length} 条超过 ${INSERT_LIMIT}，仅更新已有模型`,
    };
  }

  /**
   * 刷新模型后同步运行时模型目录（public.api_configs.custom_models）。
   * 运行时 ai-cache 的模型校验读的是 api_configs.custom_models，不同步就会出现“刚刷新完却提示模型不在目录中”。
   */
  private async syncRuntimeModelCatalog(providerCode: string): Promise<void> {
    try {
      await this.db.execute(sql`SELECT public.sync_runtime_model_catalog(${providerCode})`);
    } catch (err) {
      this.logger.warn(
        `运行时模型目录同步失败 provider=${providerCode}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return;
    }
    try {
      const cache = this.moduleRef.get(AiCacheService, { strict: false });
      cache?.invalidateConfigCache();
      cache?.invalidateModelsCache();
      cache?.invalidateBindingsCache();
    } catch {
      /* 缓存未命中时依赖 TTL 自然过期 */
    }
  }

  /** 连通性测试：打模型列表接口，返回耗时 / 模型数 / 能力分布 */
  async testConnection(code: string): Promise<{
    success: boolean;
    message: string;
    requestUrl: string;
    responseStatus?: number;
    responseTime?: number;
    modelCount?: number;
    activeModelCount?: number;
    capabilityBreakdown?: Array<{ capability: string; label: string; count: number }>;
  }> {
    const { headers, baseUrl, endpoints } = await this.authHeadersFor(code);
    const url = this.buildUrl(baseUrl, endpoints.models);
    const started = Date.now();
    try {
      const res = await firstValueFrom(
        this.http.get<unknown>(url, { headers, timeout: 15000 }),
      );
      const elapsed = Date.now() - started;
      const models = this.parseModelList(res.data);
      const byCap = new Map<string, number>();
      for (const m of models) {
        if (!m.available) continue;
        byCap.set(m.capability, (byCap.get(m.capability) ?? 0) + 1);
      }
      const labels: Record<string, string> = {
        text: '文本生成',
        vision: '视觉理解',
        image_generation: '图片生成',
        video_generation: '视频生成',
        video_editing: '视频剪辑',
        video_understanding: '视频理解',
        tts: '语音合成',
        asr: '语音转写',
        audio: '音频',
        embedding: '向量',
      };
      await this.db
        .update(providerConfig)
        .set({ lastOkAt: new Date(), status: 'connected' })
        .where(eq(providerConfig.providerCode, code));
      return {
        success: true,
        message: `连接成功，返回 ${models.length} 个模型`,
        requestUrl: url,
        responseStatus: res.status,
        responseTime: elapsed,
        modelCount: models.length,
        activeModelCount: models.filter((m) => m.available).length,
        capabilityBreakdown: Array.from(byCap.entries()).map(([capability, count]) => ({
          capability,
          label: labels[capability] ?? capability,
          count,
        })),
      };
    } catch (err: unknown) {
      const elapsed = Date.now() - started;
      const e = err as { response?: { status?: number; data?: unknown }; message?: string };
      const status = e?.response?.status;
      const body = e?.response?.data ? JSON.stringify(e.response.data).slice(0, 200) : '';
      await this.db
        .update(providerConfig)
        .set({ status: 'abnormal' })
        .where(eq(providerConfig.providerCode, code));
      return {
        success: false,
        message: `连接失败${status ? `（HTTP ${status}）` : ''}：${body || e?.message || '未知错误'}`,
        requestUrl: url,
        responseStatus: status,
        responseTime: elapsed,
      };
    }
  }

  /**
   * 余额：按 provider_config.balance_config 配置驱动查询，不在代码里写死某家。
   * 支持策略：
   *  - usage_points    GET {base}{path}（默认 /usage）取 balanceField（默认 balance_points）
   *  - openai_billing  GET {base}/dashboard/billing/subscription + /usage（New API / One API 系）
   *  - none            服务商未开放查询接口，返回原因
   *  - disabled        已停用，不发起查询
   * 查询成功会回写 app.provider_config.balance / last_ok_at，日志不打印 key。
   */
  async balance(code: string): Promise<{
    success: boolean;
    message: string;
    source: 'live' | 'snapshot' | 'none' | 'disabled';
    balance?: string;
    lastOkAt?: string | null;
    details?: Record<string, string | number>;
    queriedAt?: string;
  }> {
    const row = (
      await this.db
        .select()
        .from(providerConfig)
        .where(eq(providerConfig.providerCode, code))
        .limit(1)
    )[0];
    if (!row) throw new NotFoundException(`服务商不存在：${code}`);

    const snapshot = row.balance === null || row.balance === undefined ? undefined : String(row.balance);
    const lastOkAt = row.lastOkAt ? row.lastOkAt.toISOString() : null;
    const cfg = (row.balanceConfig ?? {}) as {
      strategy?: string;
      path?: string;
      balanceField?: string;
      unit?: string;
      reason?: string;
    };
    const strategy = cfg.strategy ?? 'none';

    const snapshotFallback = (reason: string) => ({
      success: false,
      message: `实时查询失败：${reason}${
        snapshot ? `；库内快照 ${snapshot}${lastOkAt ? `（${lastOkAt}）` : ''}` : '；库内无快照'
      }`,
      source: 'snapshot' as const,
      balance: snapshot,
      lastOkAt,
    });

    if (strategy === 'disabled' || row.status === 'disabled') {
      return {
        success: true,
        message: `${row.displayName} 已停用，未发起实时查询`,
        source: 'disabled',
        balance: snapshot,
        lastOkAt,
      };
    }
    if (strategy === 'none') {
      return {
        success: false,
        message: `实时查询失败：${cfg.reason ?? '该服务商未开放余额查询接口'}${
          snapshot ? `；库内快照 ${snapshot}` : ''
        }`,
        source: 'none',
        balance: snapshot,
        lastOkAt,
      };
    }

    try {
      let value: number | null = null;
      const details: Record<string, string | number> = {};
      if (strategy === 'usage_points') {
        const url = this.buildUrl(row.baseUrl ?? '', cfg.path ?? '/usage');
        const res = await firstValueFrom(
          this.http.get<Record<string, unknown>>(url, {
            headers: { Authorization: `Bearer ${row.apiKeyEnc}`, 'Content-Type': 'application/json' },
            timeout: 15000,
          }),
        );
        const field = cfg.balanceField ?? 'balance_points';
        const raw = res.data?.[field];
        if (typeof raw === 'number') value = raw;
        else if (typeof raw === 'string' && raw.trim() !== '' && !Number.isNaN(Number(raw))) {
          value = Number(raw);
        }
        for (const [k, v] of Object.entries(res.data ?? {})) {
          if (k === field) continue;
          if (typeof v === 'number' || typeof v === 'string') details[k] = v;
          else if (v && typeof v === 'object' && !Array.isArray(v)) {
            for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
              if (typeof v2 === 'number' || typeof v2 === 'string') details[`${k}.${k2}`] = v2;
            }
          }
        }
        if (value === null) throw new Error(`返回里没有 ${field}`);
        details.unit = cfg.unit ?? '点';
      } else if (strategy === 'openai_billing') {
        const base = (row.baseUrl ?? '').replace(/\/$/, '');
        const headers = { Authorization: `Bearer ${row.apiKeyEnc}`, 'Content-Type': 'application/json' };
        const sub = await firstValueFrom(
          this.http.get<{ hard_limit_usd?: number; soft_limit_usd?: number }>(
            `${base}/dashboard/billing/subscription`,
            { headers, timeout: 15000 },
          ),
        );
        const today = new Date();
        const start = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
        const end = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
          new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate(),
        ).padStart(2, '0')}`;
        const usage = await firstValueFrom(
          this.http.get<{ total_usage?: number }>(
            `${base}/dashboard/billing/usage?start_date=${start}&end_date=${end}`,
            { headers, timeout: 15000 },
          ),
        );
        const limit = Number(sub.data?.hard_limit_usd ?? 0);
        // New API / One API 的 total_usage 以「美分」计
        const usedUsd = Number(usage.data?.total_usage ?? 0) / 100;
        details.monthUsageUsd = usedUsd.toFixed(4);
        details.hardLimitUsd = limit;
        details.period = `${start}~${end}`;
        details.unit = 'USD';
        // 上限被设成极大值（如 1e8）视为「未设额度」，此时只报本月用量，不编造剩余
        if (limit > 0 && limit < 1_000_000) {
          value = Number((limit - usedUsd).toFixed(4));
        } else {
          value = null;
          details.note = '该账号套餐未设金额上限，仅返回本月已用金额';
        }
      } else {
        return snapshotFallback(`未知余额策略 ${strategy}`);
      }

      const now = new Date();
      const balanceText = value === null ? null : String(value);
      await this.db
        .update(providerConfig)
        .set({
          balance: balanceText === null ? row.balance : balanceText,
          lastOkAt: now,
          status: 'connected',
        })
        .where(eq(providerConfig.providerCode, code));
      this.logger.log(
        `[API授权] ${code} 余额实时查询成功 strategy=${strategy} balance=${
          balanceText ?? '未设额度'
        }`,
      );
      return {
        success: true,
        message:
          value === null
            ? `${row.displayName} 实时查询成功：本月已用 $${details.monthUsageUsd}（该账号未设金额上限）`
            : `${row.displayName} 实时余额 ${balanceText} ${
                cfg.unit ?? (details.unit === 'USD' ? 'USD' : '')
              }`.trim(),
        source: 'live',
        balance: balanceText ?? undefined,
        lastOkAt: now.toISOString(),
        details,
        queriedAt: now.toISOString(),
      };
    } catch (err: unknown) {
      const e = err as { response?: { status?: number; data?: unknown }; message?: string };
      const body = e?.response?.data ? JSON.stringify(e.response.data).slice(0, 160) : '';
      const reason = `${e?.response?.status ? `HTTP ${e.response.status}` : ''}${body || e?.message || '未知错误'}`;
      this.logger.warn(`[API授权] ${code} 余额实时查询失败：${reason}`);
      return snapshotFallback(reason);
    }
  }

  /** 改模型显示名 / 可用状态 */
  async updateModel(
    code: string,
    modelId: string,
    patch: { modelName?: string; available?: boolean },
  ): Promise<ModelV2Item> {
    const rows = await this.db
      .select()
      .from(providerModel)
      .where(and(eq(providerModel.providerCode, code), eq(providerModel.modelId, modelId)))
      .limit(1);
    if (rows.length === 0) throw new NotFoundException(`模型不存在：${code}/${modelId}`);
    const update: Record<string, unknown> = { refreshedAt: new Date() };
    if (patch.modelName !== undefined && patch.modelName.trim()) {
      update.modelName = patch.modelName.trim();
    }
    if (patch.available !== undefined) update.available = patch.available ? 'true' : 'false';
    await this.db
      .update(providerModel)
      .set(update)
      .where(and(eq(providerModel.providerCode, code), eq(providerModel.modelId, modelId)));
    const after = await this.listModels(code);
    const hit = after.find((m) => m.modelId === modelId);
    if (!hit) throw new NotFoundException(`模型不存在：${code}/${modelId}`);
    return hit;
  }

  /** 视频提交通道探测（调试用）：直接用该服务商配置提交一次，返回原始响应 */
  async probeVideo(
    code: string,
    body: { model: string; prompt?: string; duration?: string; resolution?: string; aspectRatio?: string },
  ): Promise<Record<string, unknown>> {
    const { headers, baseUrl, endpoints } = await this.authHeadersFor(code);
    // 端点按模型解析：endpoints.video_by_model[model] 优先，回落 endpoints.video
    const rawEndpoints = (
      await this.db
        .select({ endpoints: providerConfig.endpoints })
        .from(providerConfig)
        .where(eq(providerConfig.providerCode, code))
        .limit(1)
    )[0]?.endpoints as Record<string, unknown> | undefined;
    const byModel = (rawEndpoints?.video_by_model ?? {}) as Record<string, string>;
    const modelEndpoint = byModel[body.model];
    const url = this.buildUrl(baseUrl, modelEndpoint || endpoints.video);
    const payload: Record<string, unknown> = {
      model: body.model,
      prompt: body.prompt || 'A calm product shot on a table, soft daylight',
      aspect_ratio: body.aspectRatio || '9:16',
    };
    if (body.duration) payload.duration = Number(body.duration) || body.duration;
    if (body.resolution) payload.resolution = body.resolution;
    try {
      const res = await firstValueFrom(
        this.http.post<Record<string, unknown>>(url, payload, {
          headers: { ...headers, 'Idempotency-Key': `probe-${Date.now()}` },
          timeout: 60000,
        }),
      );
      return {
        success: true,
        requestUrl: url,
        endpointByModel: modelEndpoint ?? null,
        status: res.status,
        data: res.data,
      };
    } catch (err: unknown) {
      const e = err as { response?: { status?: number; data?: unknown }; message?: string };
      return {
        success: false,
        requestUrl: url,
        endpointByModel: modelEndpoint ?? null,
        status: e?.response?.status,
        error: e?.response?.data ?? e?.message ?? 'unknown',
      };
    }
  }

  /** 智颖类视频任务状态查询（调试用） */
  async videoTaskStatus(code: string, taskId: string): Promise<Record<string, unknown>> {
    const { headers, baseUrl, endpoints } = await this.authHeadersFor(code);
    const url = this.buildUrl(baseUrl, `${endpoints.video}/${taskId}`);
    const res = await firstValueFrom(this.http.get<Record<string, unknown>>(url, { headers, timeout: 20000 }));
    return { requestUrl: url, status: res.status, data: res.data };
  }

  /** TTS 试听：通用 OpenAI 兼容 /audio/speech */
  async testTts(
    code: string,
    body: { text: string; model?: string },
  ): Promise<{ success: boolean; message: string; audioUrl?: string }> {
    const { headers, baseUrl, endpoints } = await this.authHeadersFor(code);
    const url = this.buildUrl(baseUrl, endpoints.tts);
    try {
      const res = await firstValueFrom(
        this.http.post(url, { model: body.model || 'tts-1', input: body.text }, {
          headers,
          timeout: 60000,
          responseType: 'arraybuffer',
        }),
      );
      const buf = Buffer.from(res.data as ArrayBuffer);
      if (buf.length === 0) return { success: false, message: '服务商返回空音频' };
      if (buf.length > 2 * 1024 * 1024) {
        return { success: false, message: `返回音频 ${buf.length} 字节，超过 2MB，未内联返回` };
      }
      return {
        success: true,
        message: `合成成功，${buf.length} 字节`,
        audioUrl: `data:audio/mpeg;base64,${buf.toString('base64')}`,
      };
    } catch (err: unknown) {
      const e = err as { response?: { status?: number; data?: unknown }; message?: string };
      const body2 = e?.response?.data
        ? Buffer.from(e.response.data as ArrayBuffer).toString('utf8').slice(0, 200)
        : '';
      return {
        success: false,
        message: `TTS 测试失败${e?.response?.status ? `（HTTP ${e.response.status}）` : ''}：${body2 || e?.message || ''}`,
      };
    }
  }
}