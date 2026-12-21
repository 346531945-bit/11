import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { and, asc, count, desc, eq, ilike, like, or } from 'drizzle-orm';
import {
  bgm,
  category,
  char,
  country,
  lang,
  product,
  script,
  script_shot as scriptShot,
} from '@server/database/schema_spec';

export const SCRIPT_STATUS_OPTIONS = ['草稿', '生成中', '已完成', '失败', '已投产'] as const;
export const SCRIPT_SOURCE_OPTIONS = ['人工', 'AI生成', 'AI重生', '爆款复刻', '裂变', '创意采集'] as const;
export const HOOK_TYPE_OPTIONS = [
  '效果展示',
  '痛点',
  '对比',
  '提问',
  '场景代入',
  '价格',
  '反常识',
  '数字',
  '悬念',
  '真人出镜',
  '超现实奇幻',
  '定格奇观',
  '创意换装',
  '人物证言',
  '奇观演示',
  '健身挑战',
  '萌宠趣味',
  '视觉冲击',
  '购物场景创意',
  '街头奇观',
] as const;
export const SPEED_OPTIONS = ['0.9', '1.0', '1.1'] as const;

const MAX_SHOT_DURATION = 5;
const MIN_SHOT_COUNT = 4;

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
  countryCode: string;
  langCode: string;
  charId: string | null;
  charDesc: string | null;
  voiceCode: string;
  speed: string;
  stressWords: string | null;
  styling: string;
  bgmId: string;
  hookType: string;
  shotCount: number | null;
  planDuration: number | null;
  scoredAt: string | null;
  createdAt: string;
  isDeleted: boolean;
}

export interface ScriptShotItem {
  scriptId: string;
  shotNo: number;
  sceneName: string;
  sceneDesc: string | null;
  duration: number;
  shotSize: string | null;
  camera: string | null;
  transition: string | null;
  visualDesc: string | null;
  action: string | null;
  voiceTextCn: string;
  voiceTextLocal: string;
  stickerText: string | null;
  refNeed: string | null;
  sfx: string | null;
  postIntent: string | null;
  charCount: number | null;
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
      countryCode: row.countryCode,
      langCode: row.langCode,
      charId: row.charId,
      charDesc: row.charDesc,
      voiceCode: row.voiceCode,
      speed: row.speed,
      stressWords: row.stressWords,
      styling: row.styling,
      bgmId: row.bgmId,
      hookType: row.hookType,
      shotCount: row.shotCount,
      planDuration: row.planDuration === null ? null : Number(row.planDuration),
      scoredAt: row.scoredAt ? row.scoredAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      isDeleted: row.isDeleted,
    };
  }

  private mapShot(row: typeof scriptShot.$inferSelect): ScriptShotItem {
    return {
      scriptId: row.scriptId,
      shotNo: row.shotNo,
      sceneName: row.sceneName,
      sceneDesc: row.sceneDesc,
      duration: Number(row.duration),
      shotSize: row.shotSize,
      camera: row.camera,
      transition: row.transition,
      visualDesc: row.visualDesc,
      action: row.action,
      voiceTextCn: row.voiceTextCn,
      voiceTextLocal: row.voiceTextLocal,
      stickerText: row.stickerText,
      refNeed: row.refNeed,
      sfx: row.sfx,
      postIntent: row.postIntent,
      charCount: row.charCount,
      isDeleted: row.isDeleted,
    };
  }

  // ---------- 校验工具 ----------

  private assertStatus(v: string) {
    if (!SCRIPT_STATUS_OPTIONS.includes(v as (typeof SCRIPT_STATUS_OPTIONS)[number])) {
      throw new BadRequestException('status 取值不合法，只能是：草稿/生成中/已完成/失败/已投产');
    }
    return v;
  }

  private assertSource(v: string) {
    if (!SCRIPT_SOURCE_OPTIONS.includes(v as (typeof SCRIPT_SOURCE_OPTIONS)[number])) {
      throw new BadRequestException(`source 取值不合法，只能是：${SCRIPT_SOURCE_OPTIONS.join('/')}`);
    }
    return v;
  }

  private assertHookType(v: string) {
    if (!HOOK_TYPE_OPTIONS.includes(v as (typeof HOOK_TYPE_OPTIONS)[number])) {
      throw new BadRequestException(`hookType 取值不合法，只能是：${HOOK_TYPE_OPTIONS.join('/')}`);
    }
    return v;
  }

  private assertSpeed(v: string) {
    if (!SPEED_OPTIONS.includes(v as (typeof SPEED_OPTIONS)[number])) {
      throw new BadRequestException('speed 取值不合法，只能是：0.9/1.0/1.1');
    }
    return v;
  }

  private assertScore(v: unknown): number {
    const n = Number(v);
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 10) {
      throw new BadRequestException('质量分需在 1-10 之间');
    }
    return n;
  }

  private assertSticker(v: string) {
    if (v.length > 20) throw new BadRequestException('贴纸关键词不能超过 20 字');
    if (/[\s,，、/;；]/.test(v)) throw new BadRequestException('贴纸只能填 1 个关键词，不能带空格或分隔符');
    return v;
  }

  private async assertBgmExists(bgmId: string) {
    const [row] = await this.db
      .select({ bgmId: bgm.bgmId })
      .from(bgm)
      .where(and(eq(bgm.bgmId, bgmId), eq(bgm.isDeleted, false)))
      .limit(1);
    if (!row) throw new BadRequestException(`bgm_id 不存在或已停用：${bgmId}`);
    return bgmId;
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

  /** 主表合一校验：国家/语言/人物或人物描述/BGM/钩子/语速/质量分 */

  /**
   * 脚本必须绑定在售产品（app.product）：sku 必填、必须存在且未软删；
   * 类目一律由产品派生，入参与产品不一致直接 400，避免两边打架。
   */
  private async resolveProductForSku(sku: string, inputCategoryCode?: string) {
    const code = (sku ?? '').trim();
    if (!code) throw new BadRequestException('产品 SKU 不能为空（脚本按产品生成，不存在类目通用脚本）');
    const [row] = await this.db
      .select({ sku: product.sku, categoryCode: product.categoryCode, productName: product.productName })
      .from(product)
      .where(and(eq(product.sku, code), eq(product.isDeleted, false)))
      .limit(1);
    if (!row) throw new BadRequestException(`产品不存在或已下架：${code}`);
    const want = (inputCategoryCode ?? '').trim();
    if (want && want !== row.categoryCode) {
      throw new BadRequestException(
        `脚本类目与产品不一致：产品 ${code} 属于「${row.categoryCode}」，入参为「${want}」；类目由产品带出，不可手改`,
      );
    }
    return row;
  }

  /** 人物描述必填：脚本自带人物设定，不引用人物库 */
  private requireCharDesc(v: string | null): string {
    const t = (v ?? '').trim();
    if (!t) throw new BadRequestException('人物描述必填（脚本自带人物设定，不引用人物库）');
    return t;
  }

  private async validateMain(input: {
    charId: string | null;
    charDesc: string | null;
    bgmId: string;
    hookType: string;
    speed: string;
    qualityScore: number;
    countryCode: string;
    langCode: string;
  }) {
    if (!input.countryCode) throw new BadRequestException('国家不能为空（一条脚本只服务一个国家）');
    if (!input.langCode) throw new BadRequestException('语言不能为空');
    if (!input.charDesc) throw new BadRequestException('人物描述必填（脚本自带人物设定，不引用人物库）');
    await this.assertBgmExists(input.bgmId);
    this.assertHookType(input.hookType);
    this.assertSpeed(input.speed);
    this.assertScore(input.qualityScore);
  }

  // ---------- 1. 列表 ----------

  async list(params: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    source?: string;
    countryCode?: string;
    langCode?: string;
    categoryCode?: string;
    sku?: string;
  }): Promise<{ items: ScriptV2Item[]; total: number; page: number; pageSize: number }> {
    const page = params.page && params.page > 0 ? params.page : 1;
    const pageSize = params.pageSize && params.pageSize > 0 ? Math.min(params.pageSize, 100) : 20;
    const conds = [eq(script.isDeleted, false)];
    if (params.status) conds.push(eq(script.status, params.status));
    if (params.source) conds.push(eq(script.source, params.source));
    if (params.countryCode) conds.push(eq(script.countryCode, params.countryCode));
    if (params.langCode) conds.push(eq(script.langCode, params.langCode));
    if (params.categoryCode) conds.push(eq(script.categoryCode, params.categoryCode));
    if (params.sku) conds.push(eq(script.sku, params.sku));
    if (params.keyword) {
      const kw = `%${params.keyword}%`;
      conds.push(or(ilike(script.title, kw), ilike(script.sku, kw), ilike(script.scriptId, kw))!);
    }
    const where = and(...conds);

    const rows = await this.db
      .select()
      .from(script)
      .where(where)
      .orderBy(desc(script.createdAt), desc(script.scriptId))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const [{ value: total }] = await this.db.select({ value: count() }).from(script).where(where);

    return { items: rows.map((r) => this.mapScript(r)), total: Number(total), page, pageSize };
  }

  // ---------- 2. 下拉字典 ----------

  async meta() {
    const [countryRows, langRows, bgmRows, charRows, categoryRows] = await Promise.all([
      this.db
        .select({ code: country.countryCode, name: country.countryName, langCode: country.langCode })
        .from(country)
        .where(eq(country.isDeleted, false))
        .orderBy(asc(country.countryCode)),
      this.db
        .select({ code: lang.langCode, name: lang.langName })
        .from(lang)
        .where(eq(lang.isDeleted, false))
        .orderBy(asc(lang.langCode)),
      this.db
        .select({ bgmId: bgm.bgmId, name: bgm.name, mood: bgm.mood })
        .from(bgm)
        .where(eq(bgm.isDeleted, false))
        .orderBy(asc(bgm.bgmId)),
      this.db
        .select({ charId: char.charId, name: char.displayName, countryCode: char.countryCode, voiceCode: char.voiceCode })
        .from(char)
        .where(eq(char.isDeleted, false))
        .orderBy(asc(char.charId)),
      this.db
        .select({ code: category.categoryCode, name: category.categoryName })
        .from(category)
        .where(eq(category.isDeleted, false))
        .orderBy(asc(category.categoryCode)),
    ]);

    // 统一成 { value, label } 形状给前端下拉用，附加字段按需带上
    return {
      statusOptions: SCRIPT_STATUS_OPTIONS.map((v) => ({ value: v, label: v })),
      sourceOptions: SCRIPT_SOURCE_OPTIONS.map((v) => ({ value: v, label: v })),
      hookTypeOptions: HOOK_TYPE_OPTIONS.map((v) => ({ value: v, label: v })),
      speedOptions: SPEED_OPTIONS.map((v) => ({ value: v, label: v })),
      countries: countryRows.map((r) => ({ value: r.code, label: r.name, langCode: r.langCode })),
      langs: langRows.map((r) => ({ value: r.code, label: r.name })),
      bgms: bgmRows.map((r) => ({ value: r.bgmId, label: `${r.name}（${r.mood}）` })),
      chars: charRows.map((r) => ({
        value: r.charId,
        label: r.name ? `${r.charId} ${r.name}` : r.charId,
        countryCode: r.countryCode,
        voiceCode: r.voiceCode,
      })),
      categories: categoryRows.map((r) => ({ value: r.code, label: r.name })),
    };
  }

  // ---------- 3. 新建 ----------

  async create(body: Record<string, unknown>) {
    const str = (k: string) => (body?.[k] === undefined || body?.[k] === null ? '' : String(body[k]).trim());
    const nullable = (k: string) => {
      const v = str(k);
      return v === '' ? null : v;
    };

    // 新建时同样执行分镜硬约束（此前只在校验 replaceShots，导致新建接口漏拦截）
    const inlineShots = Array.isArray(body?.shots) ? (body.shots as Array<Record<string, unknown>>) : [];
    if (inlineShots.length > 0) {
      if (inlineShots.length < MIN_SHOT_COUNT) {
        throw new BadRequestException(`分镜不能少于 ${MIN_SHOT_COUNT} 镜（当前 ${inlineShots.length} 镜）`);
      }
      inlineShots.forEach((row, i) => {
        const no = Number(row?.shotNo ?? i + 1);
        const dur = Number(row?.duration);
        if (!Number.isFinite(dur) || dur <= 0) throw new BadRequestException(`第 ${no} 镜时长必须大于 0`);
        if (dur > MAX_SHOT_DURATION) throw new BadRequestException(`第 ${no} 镜时长不能超过 ${MAX_SHOT_DURATION} 秒`);
        const sticker = String(row?.stickerText ?? '').trim();
        if (/[\s,，、;；]/.test(sticker)) {
          throw new BadRequestException(`第 ${no} 镜贴纸只能一个关键词，不能含空格或逗号：${sticker}`);
        }
      });
    }

    const title = str('title');
    if (!title) throw new BadRequestException('标题不能为空');
    const productRow = await this.resolveProductForSku(str('sku'), str('categoryCode'));
    const categoryCode = productRow.categoryCode;
    const countryCode = str('countryCode');
    const langCode = str('langCode');
    const voiceCode = str('voiceCode');
    if (!voiceCode) throw new BadRequestException('音色不能为空');
    const styling = str('styling');
    if (!styling) throw new BadRequestException('造型不能为空');
    const bgmId = str('bgmId');
    if (!bgmId) throw new BadRequestException('BGM 不能为空');
    const hookType = str('hookType');
    if (!hookType) throw new BadRequestException('钩子类型不能为空');

    const qualityScore = body?.qualityScore === undefined || body?.qualityScore === null || body?.qualityScore === ''
      ? 5
      : this.assertScore(body.qualityScore);
    const speed = this.assertSpeed(str('speed') || '1.0');

    await this.validateMain({
      charId: null,
      charDesc: this.requireCharDesc(nullable('charDesc')),
      bgmId,
      hookType,
      speed,
      qualityScore,
      countryCode,
      langCode,
    });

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

    await this.db.insert(script).values({
      scriptId,
      parentScriptId: null,
      rootScriptId: null,
      source: this.assertSource(str('source') || '人工'),
      status: this.assertStatus(str('status') || '草稿'),
      qualityScore,
      title,
      categoryCode,
      sku: productRow.sku,
      refVideoUrl: nullable('refVideoUrl'),
      countryCode,
      langCode,
      charId: null,
      charDesc: this.requireCharDesc(nullable('charDesc')),
      voiceCode,
      speed,
      stressWords: nullable('stressWords'),
      styling,
      bgmId,
      hookType,
      shotCount: null,
      planDuration: null,
      scoredAt: null,
    });
    return this.detail(scriptId);
  }

  // ---------- 4. 详情 ----------

  async detail(id: string): Promise<ScriptV2Item> {
    const row = await this.requireScript(id);
    return this.mapScript(row);
  }

  // ---------- 5. 更新主表 ----------

  async update(id: string, patch: Record<string, unknown>) {
    const current = await this.requireScript(id);

    const textFields = [
      'title',
      'categoryCode',
      'sku',
      'refVideoUrl',
      'countryCode',
      'langCode',
      'charId',
      'charDesc',
      'voiceCode',
      'stressWords',
      'styling',
      'bgmId',
      'hookType',
    ] as const;
    const nullableFields = new Set(['sku', 'refVideoUrl', 'charId', 'charDesc', 'stressWords']);
    const update: Record<string, unknown> = {};

    for (const f of textFields) {
      const v = patch[f];
      if (v === undefined) continue;
      if (v === null) {
        update[f] = nullableFields.has(f) ? null : '';
        if (f === 'charId') update[f] = null;
        continue;
      }
      if (typeof v !== 'string') throw new BadRequestException(`${f} 必须是字符串`);
      update[f] = v.trim();
      if (f === 'charId') update[f] = null; // 脚本不引用人物库，char_id 一律不写
    }
    // sku 变更 → 类目随产品同步；不允许手工把类目改成与产品不一致
    if (update.sku !== undefined || update.categoryCode !== undefined) {
      const nextSku = (update.sku !== undefined ? update.sku : current.sku) as string | null | undefined;
      if (!nextSku || !String(nextSku).trim()) {
        throw new BadRequestException('产品 SKU 不能为空（脚本按产品生成，不存在类目通用脚本）');
      }
      const productRow = await this.resolveProductForSku(
        String(nextSku),
        update.categoryCode !== undefined ? String(update.categoryCode) : undefined,
      );
      update.sku = productRow.sku;
      update.categoryCode = productRow.categoryCode;
    }
    if (patch.source !== undefined) update.source = this.assertSource(String(patch.source).trim());
    if (patch.status !== undefined) update.status = this.assertStatus(String(patch.status).trim());
    if (patch.speed !== undefined) update.speed = this.assertSpeed(String(patch.speed).trim());
    if (patch.hookType !== undefined) update.hookType = this.assertHookType(String(patch.hookType).trim());
    if (patch.qualityScore !== undefined) update.qualityScore = this.assertScore(patch.qualityScore);
    if (Object.keys(update).length === 0) throw new BadRequestException('没有可更新的字段');

    // 以「合并后的最终状态」做整体校验，避免出现人物与人物描述都被清空
    const merged = {
      charId: (update.charId !== undefined ? update.charId : current.charId) as string | null,
      charDesc: (update.charDesc !== undefined ? update.charDesc : current.charDesc) as string | null,
      bgmId: (update.bgmId !== undefined ? update.bgmId : current.bgmId) as string,
      hookType: (update.hookType !== undefined ? update.hookType : current.hookType) as string,
      speed: (update.speed !== undefined ? update.speed : current.speed) as string,
      qualityScore: (update.qualityScore !== undefined ? update.qualityScore : current.qualityScore) as number,
      countryCode: (update.countryCode !== undefined ? update.countryCode : current.countryCode) as string,
      langCode: (update.langCode !== undefined ? update.langCode : current.langCode) as string,
    };
    if (!merged.charDesc) throw new BadRequestException('人物描述必填（脚本自带人物设定，不引用人物库）');
    if (!merged.bgmId) throw new BadRequestException('BGM 不能为空');
    await this.validateMain(merged);

    const scoredAt = update.qualityScore !== undefined ? new Date() : undefined;
    await this.db
      .update(script)
      .set(scoredAt ? { ...update, scoredAt } : update)
      .where(eq(script.scriptId, id));
    return this.detail(id);
  }

  // ---------- 6. 打分 ----------

  async updateScore(id: string, qualityScore: unknown) {
    await this.requireScript(id);
    const n = this.assertScore(qualityScore);
    await this.db
      .update(script)
      .set({ qualityScore: n, scoredAt: new Date() })
      .where(eq(script.scriptId, id));
    return this.detail(id);
  }

  // ---------- 7. 改状态 ----------

  async updateStatus(id: string, status: unknown) {
    await this.requireScript(id);
    const v = this.assertStatus(String(status ?? ''));
    await this.db.update(script).set({ status: v }).where(eq(script.scriptId, id));
    return this.detail(id);
  }

  // ---------- 8 / 9. 升版 / 裂变 ----------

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
      // 原始版本隐含 v1，库里没有升版记录时从 v2 起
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
        qualityScore: source.qualityScore,
        title: overrideTitle ?? source.title,
        categoryCode: source.categoryCode,
        sku: source.sku,
        refVideoUrl: source.refVideoUrl,
        countryCode: source.countryCode,
        langCode: source.langCode,
        charId: source.charId,
        charDesc: source.charDesc,
        voiceCode: source.voiceCode,
        speed: source.speed,
        stressWords: source.stressWords,
        styling: source.styling,
        bgmId: source.bgmId,
        hookType: source.hookType,
        shotCount: null,
        planDuration: null,
        scoredAt: null,
      });

      // 只复制未删除的分镜行，避免已删镜头在新版本复活
      const shots = await tx
        .select()
        .from(scriptShot)
        .where(and(eq(scriptShot.scriptId, source.scriptId), eq(scriptShot.isDeleted, false)))
        .orderBy(asc(scriptShot.shotNo));
      for (const s of shots) {
        await tx.insert(scriptShot).values({ ...s, scriptId: newId, isDeleted: false } as typeof scriptShot.$inferInsert);
      }

      const totalDuration = shots.reduce((sum, s) => sum + Number(s.duration), 0);
      await tx
        .update(script)
        .set({
          shotCount: shots.length,
          planDuration: shots.length > 0 ? String(totalDuration.toFixed(2)) : null,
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

  // ---------- 9.5 批量打分用：取脚本 ID 列表 ----------

  async listAllIds(limit = 20): Promise<string[]> {
    const rows = await this.db
      .select({ id: script.scriptId })
      .from(script)
      .where(eq(script.isDeleted, false))
      .orderBy(desc(script.createdAt))
      .limit(Math.min(Math.max(limit, 1), 200));
    return rows.map((r) => r.id);
  }

  // ---------- 10. 分镜列表 ----------

  async listShots(id: string): Promise<{ items: ScriptShotItem[]; total: number }> {
    await this.requireScript(id);
    const rows = await this.db
      .select()
      .from(scriptShot)
      .where(and(eq(scriptShot.scriptId, id), eq(scriptShot.isDeleted, false)))
      .orderBy(asc(scriptShot.shotNo));
    return { items: rows.map((r) => this.mapShot(r)), total: rows.length };
  }

  // ---------- 11. 分镜整表保存 ----------

  async replaceShots(id: string, input: unknown) {
    await this.requireScript(id);
    const shots = Array.isArray(input) ? input : [];

    if (shots.length > 0 && shots.length < MIN_SHOT_COUNT) {
      throw new BadRequestException(`分镜不能少于 ${MIN_SHOT_COUNT} 镜（当前 ${shots.length} 镜）`);
    }

    const normalized: Array<typeof scriptShot.$inferInsert> = [];
    const seenNo = new Set<number>();
    for (let i = 0; i < shots.length; i += 1) {
      const row = (shots[i] ?? {}) as Record<string, unknown>;
      const shotNo = Number(row.shotNo);
      if (!Number.isInteger(shotNo) || shotNo <= 0) {
        throw new BadRequestException(`第 ${i + 1} 镜镜号不合法`);
      }
      if (seenNo.has(shotNo)) throw new BadRequestException(`第 ${shotNo} 镜镜号重复`);
      seenNo.add(shotNo);

      const duration = Number(row.duration);
      if (!Number.isFinite(duration) || duration <= 0) {
        throw new BadRequestException(`第 ${shotNo} 镜时长必须大于 0`);
      }
      if (duration > MAX_SHOT_DURATION) {
        throw new BadRequestException(`第 ${shotNo} 镜时长不能超过 ${MAX_SHOT_DURATION} 秒`);
      }

      const str = (k: string) => (row[k] === undefined || row[k] === null ? '' : String(row[k]).trim());
      const nullable = (k: string) => {
        const v = str(k);
        return v === '' ? null : v;
      };

      const sceneName = str('sceneName');
      if (!sceneName) throw new BadRequestException(`第 ${shotNo} 镜场景名不能为空`);
      const voiceTextCn = str('voiceTextCn');
      if (!voiceTextCn) throw new BadRequestException(`第 ${shotNo} 镜中文口播不能为空`);
      const voiceTextLocal = str('voiceTextLocal');
      if (!voiceTextLocal) throw new BadRequestException(`第 ${shotNo} 镜本地语言口播不能为空`);
      const stickerText = nullable('stickerText');
      if (stickerText) this.assertSticker(stickerText);

      normalized.push({
        scriptId: id,
        shotNo,
        sceneName,
        sceneDesc: nullable('sceneDesc'),
        duration: String(duration),
        shotSize: nullable('shotSize'),
        camera: nullable('camera'),
        transition: nullable('transition'),
        visualDesc: nullable('visualDesc'),
        action: nullable('action'),
        voiceTextCn,
        voiceTextLocal,
        stickerText,
        refNeed: nullable('refNeed'),
        sfx: nullable('sfx'),
        postIntent: nullable('postIntent'),
        charCount: [...voiceTextLocal].length,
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
          planDuration: active.length > 0 ? String(totalDuration.toFixed(2)) : null,
        })
        .where(eq(script.scriptId, id));
    });

    return this.listShots(id);
  }

  // ---------- 12. 导出 ----------

  async exportScript(id: string) {
    const scriptItem = await this.detail(id);
    const shots = (await this.listShots(id)).items;
    return { script: scriptItem, shots, exportedAt: new Date().toISOString() };
  }

  // ---------- 13. 软删除 ----------

  async softDelete(id: string) {
    await this.requireScript(id);
    await this.db.transaction(async (tx) => {
      await tx.update(script).set({ isDeleted: true }).where(eq(script.scriptId, id));
      await tx.update(scriptShot).set({ isDeleted: true }).where(eq(scriptShot.scriptId, id));
    });
    return { scriptId: id, deleted: true };
  }
}
