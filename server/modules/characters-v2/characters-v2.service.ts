import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { and, asc, count, desc, eq, ilike, or } from 'drizzle-orm';
import { char, country, script } from '@server/database/schema_spec';

export interface CharV2Item {
  charId: string;
  displayName: string | null;
  countryCode: string;
  /** 三视图原始值（逗号分隔或 JSON 数组字符串） */
  viewsUrl: string;
  /** 解析后的多图列表 */
  views: string[];
  voiceCode: string | null;
  createdAt: string;
}

/** 三视图：字符串（逗号 / 换行 / JSON 数组）统一成 URL 数组 */
export function parseViews(v: unknown): string[] {
  if (v === undefined || v === null) return [];
  if (Array.isArray(v)) {
    return Array.from(new Set(v.map((x) => String(x).trim()).filter((x) => x.length > 0)));
  }
  const raw = String(v).trim();
  if (raw === '') return [];
  if (raw.startsWith('[')) {
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        return Array.from(new Set(arr.map((x) => String(x).trim()).filter((x) => x.length > 0)));
      }
    } catch {
      // 不是合法 JSON，按分隔符处理
    }
  }
  return Array.from(
    new Set(raw.split(/[,\n;，；]+/).map((x) => x.trim()).filter((x) => x.length > 0)),
  );
}

@Injectable()
export class CharactersV2Service {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase) {}

  private map(r: {
    charId: string;
    displayName: string | null;
    countryCode: string;
    viewsUrl: string;
    voiceCode: string | null;
    createdAt: Date;
  }): CharV2Item {
    return {
      charId: r.charId,
      displayName: r.displayName,
      countryCode: r.countryCode,
      viewsUrl: r.viewsUrl,
      views: parseViews(r.viewsUrl),
      voiceCode: r.voiceCode,
      createdAt: r.createdAt ? r.createdAt.toISOString() : new Date().toISOString(),
    };
  }

  /** 列表：国家筛选 + 关键词 + 分页 */
  async list(params: {
    page?: number;
    pageSize?: number;
    countryCode?: string;
    keyword?: string;
  }): Promise<{ items: CharV2Item[]; total: number; page: number; pageSize: number }> {
    const page = params.page && params.page > 0 ? params.page : 1;
    const pageSize = params.pageSize && params.pageSize > 0 ? Math.min(params.pageSize, 200) : 20;
    const conds = [eq(char.isDeleted, false)];
    if (params.countryCode) conds.push(eq(char.countryCode, String(params.countryCode).trim()));
    if (params.keyword) {
      const kw = `%${params.keyword}%`;
      conds.push(or(ilike(char.charId, kw), ilike(char.displayName, kw))!);
    }
    const where = and(...conds);
    const rows = await this.db
      .select()
      .from(char)
      .where(where)
      .orderBy(asc(char.charId))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [{ value: total }] = await this.db.select({ value: count() }).from(char).where(where);
    return { items: rows.map((r) => this.map(r)), total: Number(total), page, pageSize };
  }

  async detail(charId: string): Promise<CharV2Item | null> {
    const [row] = await this.db
      .select()
      .from(char)
      .where(and(eq(char.charId, charId), eq(char.isDeleted, false)))
      .limit(1);
    return row ? this.map(row) : null;
  }

  /** 国家下拉 + 音色候选（供人物表单用，不新增字典表） */
  async meta() {
    const countries = await this.db
      .select({ code: country.countryCode, name: country.countryName, voiceCode: country.voiceCode })
      .from(country)
      .where(and(eq(country.isDeleted, false), eq(country.status, '启用')))
      .orderBy(asc(country.countryCode));
    const used = await this.db
      .select({ voiceCode: char.voiceCode })
      .from(char)
      .where(eq(char.isDeleted, false));
    const voices = Array.from(
      new Set(
        [
          ...countries.map((c) => c.voiceCode ?? ''),
          ...used.map((u) => u.voiceCode ?? ''),
        ].filter((x) => x.trim().length > 0),
      ),
    ).sort();
    return {
      countries: countries.map((c) => ({ value: c.code, label: c.name, voiceCode: c.voiceCode })),
      voices,
    };
  }

  async create(body: Record<string, unknown>) {
    const str = (k: string) => (body?.[k] === undefined || body?.[k] === null ? '' : String(body[k]).trim());
    const charId = str('charId');
    if (!charId) throw new BadRequestException('人物编号不能为空');
    const countryCode = str('countryCode');
    if (!countryCode) throw new BadRequestException('国家不能为空');
    const views = parseViews(body?.viewsUrl ?? body?.views);
    if (views.length === 0) throw new BadRequestException('三视图不能为空（至少 1 个图片地址）');
    const [exist] = await this.db
      .select({ id: char.charId })
      .from(char)
      .where(eq(char.charId, charId))
      .limit(1);
    if (exist) throw new BadRequestException(`人物编号已存在：${charId}`);
    const [ctry] = await this.db
      .select({ code: country.countryCode })
      .from(country)
      .where(eq(country.countryCode, countryCode))
      .limit(1);
    if (!ctry) throw new BadRequestException(`国家不存在：${countryCode}`);
    await this.db.insert(char).values({
      charId,
      displayName: str('displayName') || null,
      countryCode,
      viewsUrl: views.join(','),
      voiceCode: str('voiceCode') || null,
      createdAt: new Date(),
      isDeleted: false,
    });
    return this.detail(charId);
  }

  async update(charId: string, body: Record<string, unknown>) {
    const [row] = await this.db
      .select({ id: char.charId })
      .from(char)
      .where(and(eq(char.charId, charId), eq(char.isDeleted, false)))
      .limit(1);
    if (!row) throw new NotFoundException(`人物不存在：${charId}`);
    const patch: {
      displayName?: string | null;
      countryCode?: string;
      viewsUrl?: string;
      voiceCode?: string | null;
    } = {};
    if (body?.displayName !== undefined) {
      const v = String(body.displayName ?? '').trim();
      patch.displayName = v === '' ? null : v;
    }
    if (body?.countryCode !== undefined) {
      const code = String(body.countryCode ?? '').trim();
      if (!code) throw new BadRequestException('国家不能为空');
      const [ctry] = await this.db
        .select({ code: country.countryCode })
        .from(country)
        .where(eq(country.countryCode, code))
        .limit(1);
      if (!ctry) throw new BadRequestException(`国家不存在：${code}`);
      patch.countryCode = code;
    }
    if (body?.viewsUrl !== undefined || body?.views !== undefined) {
      const views = parseViews(body?.viewsUrl ?? body?.views);
      if (views.length === 0) throw new BadRequestException('三视图不能为空（至少 1 个图片地址）');
      patch.viewsUrl = views.join(',');
    }
    if (body?.voiceCode !== undefined) {
      const v = String(body.voiceCode ?? '').trim();
      patch.voiceCode = v === '' ? null : v;
    }
    if (Object.keys(patch).length === 0) throw new BadRequestException('没有可更新的字段');
    await this.db.update(char).set(patch).where(eq(char.charId, charId));
    return this.detail(charId);
  }

  /** 软删：仍被脚本引用时拒绝，避免脚本挂空人物 */
  async softDelete(charId: string, usedCount: number) {
    const [row] = await this.db
      .select({ id: char.charId })
      .from(char)
      .where(and(eq(char.charId, charId), eq(char.isDeleted, false)))
      .limit(1);
    if (!row) throw new NotFoundException(`人物不存在：${charId}`);
    if (usedCount > 0) {
      throw new BadRequestException(`该人物仍被 ${usedCount} 条脚本引用，不能删除；请先改脚本人物`);
    }
    await this.db.update(char).set({ isDeleted: true }).where(eq(char.charId, charId));
    return { charId, deleted: true };
  }

  /** 统计某人物被多少条有效脚本引用（供删除守卫） */
  async refCount(charId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(script)
      .where(and(eq(script.charId, charId), eq(script.isDeleted, false)));
    return Number(row?.n ?? 0);
  }
}
