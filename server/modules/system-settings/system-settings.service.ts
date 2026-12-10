/**
 * SystemSettingsService — 系统设置服务
 * 提供读取/更新系统配置的方法，带内存缓存（TTL 5 分钟）
 */

import { Injectable, Inject, Logger, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { systemSettings } from '@server/database/schema';
import { eq } from 'drizzle-orm';

interface CacheEntry {
  value: string | number;
  valueType: string;
  description: string | null;
  expireAt: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 分钟

@Injectable()
export class SystemSettingsService {
  private readonly logger = new Logger(SystemSettingsService.name);
  private cache = new Map<string, CacheEntry>();
  private allCacheExpireAt = 0;
  private allCache: Record<string, string | number> | null = null;

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  /**
   * 将数据库字符串值按 valueType 转换为对应类型
   */
  private parseValue(value: string, valueType: string): string | number {
    switch (valueType) {
      case 'number':
        return Number(value);
      case 'boolean':
        return value === 'true' ? 1 : 0;
      case 'json':
      case 'string':
      default:
        return value;
    }
  }

  /**
   * 读取全部配置，按 valueType 转成对应类型
   */
  async getAllSettings(): Promise<Record<string, string | number>> {
    const now = Date.now();
    if (this.allCache && this.allCacheExpireAt > now) {
      return { ...this.allCache };
    }

    const rows = await this.db
      .select({
        settingKey: systemSettings.settingKey,
        settingValue: systemSettings.settingValue,
        valueType: systemSettings.valueType,
        description: systemSettings.description,
      })
      .from(systemSettings);

    const result: Record<string, string | number> = {};
    for (const row of rows) {
      const parsed = this.parseValue(row.settingValue, row.valueType);
      result[row.settingKey] = parsed;
      this.cache.set(row.settingKey, {
        value: parsed,
        valueType: row.valueType,
        description: row.description ?? null,
        expireAt: now + CACHE_TTL_MS,
      });
    }

    this.allCache = result;
    this.allCacheExpireAt = now + CACHE_TTL_MS;
    return { ...result };
  }

  /**
   * 读取单个配置
   */
  async getSetting(key: string): Promise<string | number | null> {
    const now = Date.now();
    const cached = this.cache.get(key);
    if (cached && cached.expireAt > now) {
      return cached.value;
    }

    const rows = await this.db
      .select({
        settingKey: systemSettings.settingKey,
        settingValue: systemSettings.settingValue,
        valueType: systemSettings.valueType,
        description: systemSettings.description,
      })
      .from(systemSettings)
      .where(eq(systemSettings.settingKey, key))
      .limit(1);

    if (rows.length === 0) {
      return null;
    }

    const row = rows[0];
    const parsed = this.parseValue(row.settingValue, row.valueType);
    this.cache.set(key, {
      value: parsed,
      valueType: row.valueType,
      description: row.description ?? null,
      expireAt: now + CACHE_TTL_MS,
    });
    return parsed;
  }

  /**
   * 读取数字配置，带默认值
   */
  async getNumberSetting(key: string, defaultValue: number): Promise<number> {
    const val = await this.getSetting(key);
    if (val === null) return defaultValue;
    const num = Number(val);
    return Number.isFinite(num) ? num : defaultValue;
  }

  /**
   * 更新配置，清缓存
   */
  async updateSetting(
    key: string,
    value: string | number,
    description?: string,
  ): Promise<void> {
    const existing = await this.db
      .select({ id: systemSettings.id })
      .from(systemSettings)
      .where(eq(systemSettings.settingKey, key))
      .limit(1);

    const valueType = typeof value === 'number' ? 'number' : 'string';
    const stringValue = String(value);

    if (existing.length > 0) {
      const patch: Partial<typeof systemSettings.$inferInsert> = {
        settingValue: stringValue,
        valueType,
      };
      if (description !== undefined) {
        patch.description = description;
      }
      await this.db
        .update(systemSettings)
        .set(patch)
        .where(eq(systemSettings.id, existing[0].id));
    } else {
      await this.db.insert(systemSettings).values({
        settingKey: key,
        settingValue: stringValue,
        valueType,
        description: description ?? null,
      });
    }

    // 清缓存
    this.cache.delete(key);
    this.allCache = null;
    this.allCacheExpireAt = 0;
  }

  /**
   * 获取全部配置的完整信息（含 valueType、description）
   */
  async getAllSettingItems(): Promise<
    Array<{
      key: string;
      value: string | number;
      valueType: string;
      description: string | null;
    }>
  > {
    const rows = await this.db
      .select({
        settingKey: systemSettings.settingKey,
        settingValue: systemSettings.settingValue,
        valueType: systemSettings.valueType,
        description: systemSettings.description,
      })
      .from(systemSettings)
      .orderBy(systemSettings.settingKey);

    // 刷新全量缓存
    const now = Date.now();
    const allMap: Record<string, string | number> = {};
    const items = rows.map((row) => {
      const parsed = this.parseValue(row.settingValue, row.valueType);
      allMap[row.settingKey] = parsed;
      this.cache.set(row.settingKey, {
        value: parsed,
        valueType: row.valueType,
        description: row.description ?? null,
        expireAt: now + CACHE_TTL_MS,
      });
      return {
        key: row.settingKey,
        value: parsed,
        valueType: row.valueType,
        description: row.description ?? null,
      };
    });

    this.allCache = allMap;
    this.allCacheExpireAt = now + CACHE_TTL_MS;
    return items;
  }
}
