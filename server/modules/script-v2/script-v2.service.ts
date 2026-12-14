import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { and, asc, count, desc, eq, ilike, like, or } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import {
  script,
  script_shot as scriptShot,
  script_preset as scriptPreset,
  shot_translation as shotTranslation,
} from '@server/database/schema_spec';

export const SCRIPT_STATUS_OPTIONS = ['草稿', '生成中', '已完成', '失败', '已投产'] as const;
const COPY_TYPE_OPTIONS = ['口播', '贴纸'] as const;
const CONFIRM_STATUS_OPTIONS = ['待确认', '已确认', '已驳回'] as const;

export interface ScriptV2Item {
  scriptId: string;
  parentScriptId: string | null;
  rootScriptId: string | null;
  source: string;
  status: string;
  qualityScore: number;
  title: string;
  categoryCode: string;
  sku: string | null;
  refVideoUrl: string | null;
  hookType: string;
  shotCount: number | null;
  planDuration: number | null;
  presetCount: number | null;
  scoredAt: string | null;
  isDeleted: boolean;
}

export interface ScriptShotItem {
  scriptId: string;
  shotNo: number;
  sceneId: string;
  duration: number;
  shotSize: string;
  camera: string;
  transition: string;
  visualDesc: string;
  action: string;
  voiceText: string;
  refNeed: string | null;
  sfx: string | null;
  postIntent: string | null;
  charCount: number | null;
  isDeleted: boolean;
}

export interface ScriptPresetItem {
  presetId: string;
  scriptId: string;
  countryCode: string;
  langCode: string;
  charId: string | null;
  charDesc: string | null;
  voiceCode: string;
  speed: string;
  stressWords: string | null;
  styling: string;
  bgmId: string;
  isDeleted: boolean;
}

export interface ShotTranslationItem {
  scriptId: string;
  shotNo: number;
  langCode: string;
  copyType: string;
  confirmStatus: string;
  confirmedBy: string | null;
  confirmedAt: string | null;
  translateModel: string | null;
  content: string;
  isDeleted: boolean;
}

@Injectable()
export class ScriptV2Service {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  // ---------- 映射 ----------

  private mapScript(row: typeof script.$inferSelect): ScriptV2Item {
    return {
      scriptId: row.scriptId,
      parentScriptId: row.parentScriptId,
      rootScriptId: row.rootScriptId,
      source: row.source,
      status: row.status,
      qualityScore: row.qualityScore,
      title: row.title,
      categoryCode: row.categoryCode,
      sku: row.sku,
      refVideoUrl: row.refVideoUrl,
      hookType: row.hookType,
      shotCount: row.shotCount,
      planDuration: row.planDuration === null ? null : Number(row.planDuration),
      presetCount: row.presetCount,
      scoredAt: row.scoredAt ? row.scoredAt.toISOString() : null,
      isDeleted: row.isDeleted,
    };
  }

  private mapShot(row: typeof scriptShot.$inferSelect): ScriptShotItem {
    return {
      scriptId: row.scriptId,
      shotNo: row.shotNo,
      sceneId: row.sceneId,
      duration: row.duration === null ? 0 : Number(row.duration),
      shotSize: row.shotSize,
      camera: row.camera,
      transition: row.transition,
      visualDesc: row.visualDesc,
      action: row.action,
      voiceText: row.voiceText,
      refNeed: row.refNeed,
      sfx: row.sfx,
      postIntent: row.postIntent,
      charCount: row.charCount,
      isDeleted: row.isDeleted,
    };
  }

  private mapPreset(row: typeof scriptPreset.$inferSelect): ScriptPresetItem {
    return {
      presetId: row.presetId,
      scriptId: row.scriptId,
      countryCode: row.countryCode,
      langCode: row.langCode,
      charId: row.charId,
      charDesc: row.charDesc,
      voiceCode: row.voiceCode,
      speed: row.speed,
      stressWords: row.stressWords,
      styling: row.styling,
      bgmId: row.bgmId,
      isDeleted: row.isDeleted,
    };
  }

  private mapTranslation(row: typeof shotTranslation.$inferSelect): ShotTranslationItem {
    return {
      scriptId: row.scriptId,
      shotNo: row.shotNo,
      langCode: row.langCode,
      copyType: row.copyType,
      confirmStatus: row.confirmStatus,
      confirmedBy: row.confirmedBy,
      confirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
      translateModel: row.translateModel,
      content: row.content,
      isDeleted: row.isDeleted,
    };
  }

  private assertStatus(v: string) {
    if (!SCRIPT_STATUS_OPTIONS.includes(v as (typeof SCRIPT_STATUS_OPTIONS)[number])) {
      throw new BadRequestException('status 取值不合法，只能是：草稿/生成中/已完成/失败/已投产');
    }
    return v;
  }

  private async requireScript(id: string) {
    const [row] = await this.db
      .select()
      .from(script)
      .where(and(eq(script.scriptId, id), eq(script.isDeleted, false)))
      .limit(1);
    if (!row) throw new NotFoundException(`脚本不存在：${id}`);
    return row;
  }

  // ---------- 1. 列表 ----------

  async list(params: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    categoryCode?: string;
    sku?: string;
  }): Promise<{ items: ScriptV2Item[]; total: number; page: number; pageSize: number }> {
    const page = params.page && params.page > 0 ? params.page : 1;
    const pageSize = params.pageSize && params.pageSize > 0 ? Math.min(params.pageSize, 100) : 20;
    const conds = [eq(script.isDeleted, false)];
    if (params.status) conds.push(eq(script.status, params.status));
    if (params.categoryCode) conds.push(eq(script.categoryCode, params.categoryCode));
    if (params.sku) conds.push(eq(script.sku, params.sku));
    if (params.keyword) {
      const kw = `%${params.keyword}%`;
      conds.push(
        or(ilike(script.title, kw), ilike(script.sku, kw), ilike(script.scriptId, kw))!,
      );
    }
    const where = and(...conds);

    const rows = await this.db
      .select()
      .from(script)
      .where(where)
      .orderBy(desc(script.scriptId))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const [{ value: total }] = await this.db
      .select({ value: count() })
      .from(script)
      .where(where);

    return { items: rows.map((r) => this.mapScript(r)), total: Number(total), page, pageSize };
  }

  // ---------- 2. 新建 ----------

  async create(body: Record<string, unknown>) {
    const title = String(body?.title ?? '').trim();
    if (!title) throw new BadRequestException('title 不能为空');

    const str = (k: string) => (body?.[k] === undefined || body?.[k] === null ? '' : String(body[k]).trim());
    const num = (k: string): number | null => {
      if (body?.[k] === undefined || body?.[k] === null || body[k] === '') return null;
      const n = Number(body[k]);
      if (!Number.isFinite(n)) throw new BadRequestException(`${k} 必须是数字`);
      return n;
    };

    let scriptId = str('scriptId');
    if (!scriptId) {
      scriptId = `SC${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`;
    }
    const [exist] = await this.db
      .select({ scriptId: script.scriptId })
      .from(script)
      .where(eq(script.scriptId, scriptId))
      .limit(1);
    if (exist) throw new BadRequestException(`脚本编号已存在：${scriptId}`);

    const planDuration = num('planDuration');
    const shotCount = num('shotCount');

    await this.db.insert(script).values({
      scriptId,
      parentScriptId: null,
      rootScriptId: null,
      source: str('source') || '人工',
      status: this.assertStatus(str('status') || '草稿'),
      qualityScore: 0,
      title,
      categoryCode: str('categoryCode'),
      sku: str('sku') || null,
      refVideoUrl: str('refVideoUrl') || null,
      hookType: str('hookType') || 'pain_point',
      shotCount: shotCount === null ? null : Math.round(shotCount),
      planDuration: planDuration === null ? null : String(planDuration),
      presetCount: null,
      scoredAt: null,
      isDeleted: false,
    });
    return this.detail(scriptId);
  }

  // ---------- 3. 详情 ----------

  async detail(id: string): Promise<ScriptV2Item> {
    const row = await this.requireScript(id);
    return this.mapScript(row);
  }

  // ---------- 4. 基础信息更新 ----------

  async update(id: string, patch: Record<string, unknown>) {
    await this.requireScript(id);

    const textFields = ['title', 'categoryCode', 'sku', 'status', 'source', 'hookType', 'refVideoUrl'] as const;
    const update: Record<string, unknown> = {};
    const nullableFields = new Set(['sku', 'refVideoUrl']);
    for (const f of textFields) {
      const v = patch[f];
      if (v === undefined) continue;
      if (v === null) {
        // sku / refVideoUrl 可置空；其余 NOT NULL 文本列按空串处理，避免前端传 null 直接 400
        update[f] = nullableFields.has(f) ? null : '';
        continue;
      }
      if (typeof v !== 'string') throw new BadRequestException(`${f} 必须是字符串`);
      update[f] = f === 'status' ? this.assertStatus(v.trim()) : v.trim();
    }
    if (patch.planDuration !== undefined) {
      if (patch.planDuration === null || patch.planDuration === '') {
        update.planDuration = null;
      } else {
        const n = Number(patch.planDuration);
        if (!Number.isFinite(n)) throw new BadRequestException('planDuration 必须是数字');
        update.planDuration = String(n);
      }
    }
    if (patch.shotCount !== undefined) {
      if (patch.shotCount === null || patch.shotCount === '') {
        update.shotCount = null;
      } else {
        const n = Number(patch.shotCount);
        if (!Number.isFinite(n) || !Number.isInteger(n)) throw new BadRequestException('shotCount 必须是整数');
        update.shotCount = n;
      }
    }
    if (Object.keys(update).length === 0) throw new BadRequestException('没有可更新的字段');

    await this.db.update(script).set(update).where(eq(script.scriptId, id));
    return this.detail(id);
  }

  // ---------- 5. 打分 ----------

  async updateScore(id: string, qualityScore: unknown) {
    await this.requireScript(id);
    const n = Number(qualityScore);
    if (!Number.isFinite(n) || n < 0 || n > 10) throw new BadRequestException('qualityScore 需在 0-10 之间');
    await this.db
      .update(script)
      .set({ qualityScore: Math.round(n), scoredAt: new Date() })
      .where(eq(script.scriptId, id));
    return this.detail(id);
  }

  // ---------- 6. 状态更新 ----------

  async updateStatus(id: string, status: unknown) {
    await this.requireScript(id);
    const v = String(status ?? '');
    if (!SCRIPT_STATUS_OPTIONS.includes(v as (typeof SCRIPT_STATUS_OPTIONS)[number])) {
      throw new BadRequestException('status 取值不合法，只能是：草稿/生成中/已完成/失败/已投产');
    }
    await this.db.update(script).set({ status: v }).where(eq(script.scriptId, id));
    return this.detail(id);
  }

  // ---------- 7 / 8. 升版 / 裂变 ----------

  private stripVersionSuffix(id: string): string {
    return id.replace(/-(v|f)\d+$/, '');
  }

  private nextVersionId(base: string, suffix: 'v' | 'f', existing: string[]): string {
    let maxN = 0;
    for (const sid of existing) {
      const m = sid.match(new RegExp(`-${suffix}(\\d+)$`));
      if (m) maxN = Math.max(maxN, Number(m[1]));
    }
    if (suffix === 'v') {
      // 原始版本隐含 v1，库中无升版记录时从 v2 起
      return maxN === 0 ? `${base}-v2` : `${base}-v${maxN + 1}`;
    }
    return `${base}-f${maxN + 1}`;
  }

  private async cloneScript(sourceId: string, mode: 'upgrade' | 'fork', body: Record<string, unknown>) {
    const source = await this.requireScript(sourceId);
    const overrideTitle = body?.title !== undefined ? String(body.title) : undefined;

    const newScriptId = await this.db.transaction(async (tx) => {
      const base = this.stripVersionSuffix(source.scriptId);
      const siblings = await tx
        .select({ scriptId: script.scriptId })
        .from(script)
        .where(like(script.scriptId, `${base}-%`));
      const siblingIds = siblings.map((s) => s.scriptId);
      const newId =
        mode === 'upgrade'
          ? this.nextVersionId(base, 'v', siblingIds)
          : this.nextVersionId(base, 'f', siblingIds);

      await tx.insert(script).values({
        scriptId: newId,
        parentScriptId: source.scriptId,
        rootScriptId: source.rootScriptId ?? source.scriptId,
        source: mode === 'fork' ? '裂变' : source.source,
        status: '草稿',
        qualityScore: 0,
        title: overrideTitle ?? source.title,
        categoryCode: source.categoryCode,
        sku: source.sku,
        refVideoUrl: source.refVideoUrl,
        hookType: source.hookType,
        shotCount: source.shotCount,
        planDuration: source.planDuration,
        presetCount: source.presetCount,
        scoredAt: null,
        isDeleted: false,
      });

      // 只复制未删除的子表行：旧版本里被删掉的镜头/预设/译文不应在新版本里复活
      const shots = await tx
        .select()
        .from(scriptShot)
        .where(and(eq(scriptShot.scriptId, source.scriptId), eq(scriptShot.isDeleted, false)));
      for (const s of shots) {
        await tx
          .insert(scriptShot)
          .values({ ...s, scriptId: newId, isDeleted: false } as typeof scriptShot.$inferInsert);
      }

      const presets = await tx
        .select()
        .from(scriptPreset)
        .where(and(eq(scriptPreset.scriptId, source.scriptId), eq(scriptPreset.isDeleted, false)));
      for (const p of presets) {
        await tx
          .insert(scriptPreset)
          .values({ ...p, presetId: randomUUID(), scriptId: newId, isDeleted: false } as typeof scriptPreset.$inferInsert);
      }

      const translations = await tx
        .select()
        .from(shotTranslation)
        .where(and(eq(shotTranslation.scriptId, source.scriptId), eq(shotTranslation.isDeleted, false)));
      for (const t of translations) {
        await tx
          .insert(shotTranslation)
          .values({ ...t, scriptId: newId, isDeleted: false } as typeof shotTranslation.$inferInsert);
      }

      // 计数按实际复制的行重算，避免母本计数与子表不一致
      const totalDuration = shots.reduce((sum, s) => sum + Number(s.duration), 0);
      await tx
        .update(script)
        .set({
          shotCount: shots.length,
          planDuration: shots.length > 0 ? String(totalDuration) : null,
          presetCount: presets.length,
        })
        .where(eq(script.scriptId, newId));

      return newId;
    });

    return this.detail(newScriptId);
  }

  async upgrade(id: string, body: Record<string, unknown>) {
    return this.cloneScript(id, 'upgrade', body ?? {});
  }

  async fork(id: string, body: Record<string, unknown>) {
    return this.cloneScript(id, 'fork', body ?? {});
  }

  // ---------- 9. 分镜列表 ----------

  async listShots(id: string): Promise<{ items: ScriptShotItem[]; total: number }> {
    await this.requireScript(id);
    const rows = await this.db
      .select()
      .from(scriptShot)
      .where(and(eq(scriptShot.scriptId, id), eq(scriptShot.isDeleted, false)))
      .orderBy(asc(scriptShot.shotNo));
    return { items: rows.map((r) => this.mapShot(r)), total: rows.length };
  }

  // ---------- 10. 分镜整表保存 ----------

  async replaceShots(id: string, input: unknown) {
    await this.requireScript(id);
    const shots = Array.isArray(input) ? input : [];

    const normalized: Array<typeof scriptShot.$inferInsert> = [];
    const seenNo = new Set<number>();
    for (let i = 0; i < shots.length; i += 1) {
      const row = (shots[i] ?? {}) as Record<string, unknown>;
      const shotNo = Number(row.shotNo);
      if (!Number.isInteger(shotNo) || shotNo <= 0) {
        throw new BadRequestException(`第 ${i + 1} 镜 shotNo 不合法`);
      }
      if (seenNo.has(shotNo)) throw new BadRequestException(`第 ${shotNo} 镜 shotNo 重复`);
      seenNo.add(shotNo);
      const duration = Number(row.duration);
      if (!Number.isFinite(duration) || duration <= 0) {
        throw new BadRequestException(`第 ${shotNo} 镜时长必须大于 0`);
      }
      const str = (k: string) => (row[k] === undefined || row[k] === null ? '' : String(row[k]));
      const nullable = (k: string): string | null =>
        row[k] === undefined || row[k] === null || row[k] === '' ? null : String(row[k]);
      const charCount = row.charCount === undefined || row.charCount === null || row.charCount === ''
        ? null
        : Number(row.charCount);
      normalized.push({
        scriptId: id,
        shotNo,
        sceneId: str('sceneId'),
        duration: String(duration),
        shotSize: str('shotSize'),
        camera: str('camera'),
        transition: str('transition'),
        visualDesc: str('visualDesc'),
        action: str('action'),
        voiceText: str('voiceText'),
        refNeed: nullable('refNeed'),
        sfx: nullable('sfx'),
        postIntent: nullable('postIntent'),
        charCount: charCount === null || !Number.isFinite(charCount) ? null : Math.round(charCount),
        isDeleted: false,
      });
    }

    await this.db.transaction(async (tx) => {
      const existing = await tx.select().from(scriptShot).where(eq(scriptShot.scriptId, id));
      const byNo = new Map(existing.map((e) => [e.shotNo, e]));
      const incoming = new Set(normalized.map((n) => n.shotNo as number));

      for (const n of normalized) {
        const old = byNo.get(n.shotNo as number);
        if (old) {
          await tx
            .update(scriptShot)
            .set(n)
            .where(and(eq(scriptShot.scriptId, id), eq(scriptShot.shotNo, n.shotNo as number)));
        } else {
          await tx.insert(scriptShot).values(n);
        }
      }
      for (const old of existing) {
        if (!incoming.has(old.shotNo)) {
          await tx
            .update(scriptShot)
            .set({ isDeleted: true })
            .where(and(eq(scriptShot.scriptId, id), eq(scriptShot.shotNo, old.shotNo)));
        }
      }

      const active = await tx
        .select()
        .from(scriptShot)
        .where(and(eq(scriptShot.scriptId, id), eq(scriptShot.isDeleted, false)));
      const totalDuration = active.reduce((sum, r) => sum + Number(r.duration), 0);
      await tx
        .update(script)
        .set({
          shotCount: active.length,
          planDuration: active.length > 0 ? String(totalDuration) : null,
        })
        .where(eq(script.scriptId, id));
    });

    return this.listShots(id);
  }

  // ---------- 11. 预设列表 ----------

  async listPresets(id: string): Promise<{ items: ScriptPresetItem[]; total: number }> {
    await this.requireScript(id);
    const rows = await this.db
      .select()
      .from(scriptPreset)
      .where(and(eq(scriptPreset.scriptId, id), eq(scriptPreset.isDeleted, false)))
      .orderBy(asc(scriptPreset.presetId));
    return { items: rows.map((r) => this.mapPreset(r)), total: rows.length };
  }

  // ---------- 12. 预设整表保存 ----------

  async replacePresets(id: string, input: unknown) {
    await this.requireScript(id);
    const presets = Array.isArray(input) ? input : [];

    const REQUIRED = ['countryCode', 'langCode', 'voiceCode', 'bgmId', 'styling', 'speed'] as const;
    const normalized: Array<typeof scriptPreset.$inferInsert> = [];
    for (const raw of presets) {
      const row = (raw ?? {}) as Record<string, unknown>;
      for (const f of REQUIRED) {
        const v = row[f];
        if (v === undefined || v === null || String(v).trim() === '') {
          throw new BadRequestException(`预设缺少必填字段：${f}`);
        }
      }
      const str = (k: string) => String(row[k] ?? '');
      const nullable = (k: string): string | null =>
        row[k] === undefined || row[k] === null || row[k] === '' ? null : String(row[k]);
      normalized.push({
        presetId: str('presetId') || randomUUID(),
        scriptId: id,
        countryCode: str('countryCode').trim(),
        langCode: str('langCode').trim(),
        charId: nullable('charId'),
        charDesc: nullable('charDesc'),
        voiceCode: str('voiceCode').trim(),
        speed: str('speed').trim(),
        stressWords: nullable('stressWords'),
        styling: str('styling').trim(),
        bgmId: str('bgmId').trim(),
        isDeleted: false,
      });
    }

    await this.db.transaction(async (tx) => {
      const existing = await tx.select().from(scriptPreset).where(eq(scriptPreset.scriptId, id));
      const byId = new Map(existing.map((e) => [e.presetId, e]));
      const incomingIds = new Set(normalized.map((n) => n.presetId as string));

      for (const n of normalized) {
        if (byId.has(n.presetId as string)) {
          await tx
            .update(scriptPreset)
            .set(n)
            .where(eq(scriptPreset.presetId, n.presetId as string));
        } else {
          await tx.insert(scriptPreset).values(n);
        }
      }
      for (const old of existing) {
        if (!incomingIds.has(old.presetId)) {
          await tx
            .update(scriptPreset)
            .set({ isDeleted: true })
            .where(eq(scriptPreset.presetId, old.presetId));
        }
      }

      const [{ n }] = await tx
        .select({ n: count() })
        .from(scriptPreset)
        .where(and(eq(scriptPreset.scriptId, id), eq(scriptPreset.isDeleted, false)));
      await tx.update(script).set({ presetCount: Number(n) }).where(eq(script.scriptId, id));
    });

    return this.listPresets(id);
  }

  // ---------- 13. 译文列表 ----------

  async listTranslations(id: string): Promise<{ items: ShotTranslationItem[]; total: number }> {
    await this.requireScript(id);
    const rows = await this.db
      .select()
      .from(shotTranslation)
      .where(and(eq(shotTranslation.scriptId, id), eq(shotTranslation.isDeleted, false)))
      .orderBy(asc(shotTranslation.shotNo), asc(shotTranslation.langCode), asc(shotTranslation.copyType));
    return { items: rows.map((r) => this.mapTranslation(r)), total: rows.length };
  }

  // ---------- 14. 译文整表保存 ----------

  async replaceTranslations(id: string, input: unknown) {
    await this.requireScript(id);
    const rowsIn = Array.isArray(input) ? input : [];

    const normalized: Array<typeof shotTranslation.$inferInsert> = [];
    const seenKey = new Set<string>();
    for (let i = 0; i < rowsIn.length; i += 1) {
      const row = (rowsIn[i] ?? {}) as Record<string, unknown>;
      const shotNo = Number(row.shotNo);
      if (!Number.isInteger(shotNo) || shotNo <= 0) {
        throw new BadRequestException(`第 ${i + 1} 条译文 shotNo 不合法`);
      }
      const langCode = String(row.langCode ?? '').trim();
      const copyType = String(row.copyType ?? '').trim();
      if (!COPY_TYPE_OPTIONS.includes(copyType as (typeof COPY_TYPE_OPTIONS)[number])) {
        throw new BadRequestException('copyType 取值不合法，只能是：口播/贴纸');
      }
      const confirmStatus = String(row.confirmStatus ?? '待确认').trim();
      if (!CONFIRM_STATUS_OPTIONS.includes(confirmStatus as (typeof CONFIRM_STATUS_OPTIONS)[number])) {
        throw new BadRequestException('confirmStatus 取值不合法，只能是：待确认/已确认/已驳回');
      }
      const content = String(row.content ?? '').trim();
      if (!content) throw new BadRequestException('译文内容不能为空');

      const key = `${shotNo}|${langCode}|${copyType}`;
      if (seenKey.has(key)) throw new BadRequestException(`译文重复：${key}`);
      seenKey.add(key);

      normalized.push({
        scriptId: id,
        shotNo,
        langCode,
        copyType,
        confirmStatus,
        confirmedBy: row.confirmedBy === undefined || row.confirmedBy === null ? null : String(row.confirmedBy),
        confirmedAt: row.confirmedAt === undefined || row.confirmedAt === null ? null : new Date(String(row.confirmedAt)),
        translateModel: row.translateModel === undefined || row.translateModel === null ? null : String(row.translateModel),
        content,
        isDeleted: false,
      });
    }

    await this.db.transaction(async (tx) => {
      const existing = await tx.select().from(shotTranslation).where(eq(shotTranslation.scriptId, id));
      const byKey = new Map(existing.map((e) => [`${e.shotNo}|${e.langCode}|${e.copyType}`, e]));
      const incoming = new Map(normalized.map((n) => [`${n.shotNo}|${n.langCode}|${n.copyType}`, n]));

      for (const n of normalized) {
        const key = `${n.shotNo}|${n.langCode}|${n.copyType}`;
        if (byKey.has(key)) {
          await tx
            .update(shotTranslation)
            .set(n)
            .where(
              and(
                eq(shotTranslation.scriptId, id),
                eq(shotTranslation.shotNo, n.shotNo as number),
                eq(shotTranslation.langCode, n.langCode as string),
                eq(shotTranslation.copyType, n.copyType as string),
              ),
            );
        } else {
          await tx.insert(shotTranslation).values(n);
        }
      }
      for (const old of existing) {
        const oldKey = `${old.shotNo}|${old.langCode}|${old.copyType}`;
        if (!incoming.has(oldKey)) {
          await tx
            .update(shotTranslation)
            .set({ isDeleted: true })
            .where(
              and(
                eq(shotTranslation.scriptId, id),
                eq(shotTranslation.shotNo, old.shotNo),
                eq(shotTranslation.langCode, old.langCode),
                eq(shotTranslation.copyType, old.copyType),
              ),
            );
        }
      }
    });

    return this.listTranslations(id);
  }

  // ---------- 15. 译文确认 ----------

  async confirmTranslations(id: string, body: Record<string, unknown>, userId: string) {
    await this.requireScript(id);
    const confirmedBy = userId || 'system';
    const now = new Date();
    let confirmed = 0;

    await this.db.transaction(async (tx) => {
      const itemsInput = body?.items;
      if (Array.isArray(itemsInput) && itemsInput.length > 0) {
        for (const raw of itemsInput) {
          const row = (raw ?? {}) as Record<string, unknown>;
          const shotNo = Number(row.shotNo);
          const langCode = String(row.langCode ?? '');
          const copyType = String(row.copyType ?? '');
          if (!Number.isInteger(shotNo) || !langCode || !copyType) continue;
          const [existing] = await tx
            .select()
            .from(shotTranslation)
            .where(
              and(
                eq(shotTranslation.scriptId, id),
                eq(shotTranslation.shotNo, shotNo),
                eq(shotTranslation.langCode, langCode),
                eq(shotTranslation.copyType, copyType),
                eq(shotTranslation.isDeleted, false),
              ),
            )
            .limit(1);
          if (existing) {
            await tx
              .update(shotTranslation)
              .set({ confirmStatus: '已确认', confirmedAt: now, confirmedBy })
              .where(
                and(
                  eq(shotTranslation.scriptId, id),
                  eq(shotTranslation.shotNo, shotNo),
                  eq(shotTranslation.langCode, langCode),
                  eq(shotTranslation.copyType, copyType),
                ),
              );
            confirmed += 1;
          }
        }
      } else {
        const conds = [eq(shotTranslation.scriptId, id), eq(shotTranslation.isDeleted, false)];
        if (body?.shotNo !== undefined && body?.shotNo !== null && body?.shotNo !== '') {
          const shotNo = Number(body.shotNo);
          if (!Number.isInteger(shotNo) || shotNo <= 0) throw new BadRequestException('shotNo 不合法');
          conds.push(eq(shotTranslation.shotNo, shotNo));
        }
        if (body?.langCode) conds.push(eq(shotTranslation.langCode, String(body.langCode)));
        if (body?.copyType) conds.push(eq(shotTranslation.copyType, String(body.copyType)));
        const rows = await tx.select().from(shotTranslation).where(and(...conds));
        confirmed = rows.length;
        if (confirmed > 0) {
          await tx
            .update(shotTranslation)
            .set({ confirmStatus: '已确认', confirmedAt: now, confirmedBy })
            .where(and(...conds));
        }
      }
    });

    if (confirmed === 0) throw new BadRequestException('没有匹配的译文行');
    const list = await this.listTranslations(id);
    return { confirmed, items: list.items, total: list.total };
  }

  // ---------- 16. 导出 ----------

  async exportScript(id: string) {
    const scriptItem = await this.detail(id);
    const shots = (await this.listShots(id)).items;
    const presets = (await this.listPresets(id)).items;
    const translations = (await this.listTranslations(id)).items;
    return { script: scriptItem, shots, presets, translations, exportedAt: new Date().toISOString() };
  }

  // ---------- 17. 软删除 ----------

  async softDelete(id: string) {
    await this.requireScript(id);
    await this.db.transaction(async (tx) => {
      await tx.update(script).set({ isDeleted: true }).where(eq(script.scriptId, id));
      await tx.update(scriptShot).set({ isDeleted: true }).where(eq(scriptShot.scriptId, id));
      await tx.update(scriptPreset).set({ isDeleted: true }).where(eq(scriptPreset.scriptId, id));
      await tx.update(shotTranslation).set({ isDeleted: true }).where(eq(shotTranslation.scriptId, id));
    });
    return { scriptId: id, deleted: true };
  }
}
