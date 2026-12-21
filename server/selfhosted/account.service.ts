/**
 * 身份账号服务：登录用户 → 角色映射的持久化存储。
 *
 * - 表：app.authz_account（id / account / name / password_hash / role_key / status / ...）
 * - 密码使用 scrypt + 随机 salt 哈希存储，库内不存明文。
 * - seed 为幂等 upsert：可重复执行，已存在账号只更新哈希/角色/名称。
 * - 同时把账号同步进 app.authz_role_member（role_biz_id = role_key），
 *   与既有角色成员体系保持一致。
 */
import { Injectable, Inject, Logger, OnModuleInit } from '@nestjs/common';
import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { sql } from 'drizzle-orm';
import { DRIZZLE_DATABASE } from './di-tokens';
import type { PostgresJsDatabase } from './platform.module';

const SCRYPT_KEYLEN = 64;

export interface AuthzAccount {
  id: string;
  account: string;
  name: string;
  roleKey: string;
  status: string;
  isDeleted: boolean;
}

interface SeedAccount {
  id: string;
  account: string;
  name: string;
  /** 默认 seed 密码；可用环境变量覆盖（仅启动期读取，不落库） */
  password: string;
  roleKey: string;
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = (stored || '').split(':');
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(hash, 'hex');
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

/**
 * 内置 seed 账号。密码默认值仅用于自托管初始化，生产可通过环境变量覆盖：
 * OWNER_PASSWORD / OPERATOR_PASSWORD / PURCHASER_PASSWORD。
 */
const DEFAULT_SEEDS: SeedAccount[] = [
  {
    id: 'qemay-owner',
    account: 'admin@qemay.top',
    name: '齐美管理员',
    password: process.env.OWNER_PASSWORD || 'Qemay@2026#Shop',
    roleKey: 'owner',
  },
  {
    id: 'qemay-operator',
    account: 'operator@qemay.top',
    name: '运营专员',
    password: process.env.OPERATOR_PASSWORD || 'Qemay@2026#Op',
    roleKey: 'operator',
  },
  {
    id: 'qemay-purchaser',
    account: 'purchaser@qemay.top',
    name: '采购发货',
    password: process.env.PURCHASER_PASSWORD || 'Qemay@2026#Pur',
    roleKey: 'purchaser',
  },
];

@Injectable()
export class AccountService implements OnModuleInit {
  private readonly logger = new Logger(AccountService.name);
  private ready: Promise<void> | null = null;

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  onModuleInit(): Promise<void> {
    return this.bootstrap().catch((err: unknown) => {
      this.logger.error(
        '身份账号初始化失败',
        err instanceof Error ? err.stack : String(err),
      );
    });
  }

  private async bootstrap(): Promise<void> {
    await this.ensureSchema();
    await this.seedAccounts();
  }

  private async ensureSchema(): Promise<void> {
    await this.db.execute(sql`CREATE SCHEMA IF NOT EXISTS app`);
    await this.db.execute(sql`CREATE TABLE IF NOT EXISTS app.authz_account (
      id varchar(64) PRIMARY KEY,
      account varchar(255) NOT NULL UNIQUE,
      name varchar(255) NOT NULL,
      password_hash varchar(255) NOT NULL,
      role_key varchar(64) NOT NULL,
      status varchar(32) NOT NULL DEFAULT 'active',
      created_at timestamptz NOT NULL DEFAULT now(),
      is_deleted boolean NOT NULL DEFAULT false
    )`);
  }

  private async seedAccounts(): Promise<void> {
    for (const seed of DEFAULT_SEEDS) {
      const passwordHash = hashPassword(seed.password);
      await this.db.execute(sql`
        INSERT INTO app.authz_account (id, account, name, password_hash, role_key, status, is_deleted)
        VALUES (${seed.id}, ${seed.account}, ${seed.name}, ${passwordHash}, ${seed.roleKey}, 'active', false)
        ON CONFLICT (account) DO UPDATE SET
          id = EXCLUDED.id,
          name = EXCLUDED.name,
          password_hash = EXCLUDED.password_hash,
          role_key = EXCLUDED.role_key,
          status = 'active',
          is_deleted = false
      `);
      // 同步角色成员（幂等，不覆盖已有成员关系）
      await this.db.execute(sql`
        INSERT INTO app.authz_role_member (role_biz_id, user_id, user_name)
        VALUES (${seed.roleKey}, ${seed.id}, ${seed.name})
        ON CONFLICT (role_biz_id, user_id) DO NOTHING
      `);
    }
    this.logger.log(`身份账号 seed 完成：${DEFAULT_SEEDS.map((s) => s.account).join(', ')}`);
  }

  /** 按登录账号（邮箱）查找可用账号 */
  async findByAccount(account: string): Promise<AuthzAccount | null> {
    const rows = await this.db.execute(sql`
      SELECT id, account, name, role_key, status, is_deleted
      FROM app.authz_account
      WHERE account = ${account} AND is_deleted = false
      LIMIT 1
    `);
    const list = rows as unknown as Array<{
      id: string;
      account: string;
      name: string;
      role_key: string;
      status: string;
      is_deleted: boolean;
    }>;
    const row = list[0];
    if (!row) return null;
    return {
      id: row.id,
      account: row.account,
      name: row.name,
      roleKey: row.role_key,
      status: row.status,
      isDeleted: row.is_deleted,
    };
  }

  /** 按会话 token 中的 userId 查找可用账号 */
  async findById(userId: string): Promise<AuthzAccount | null> {
    const rows = await this.db.execute(sql`
      SELECT id, account, name, role_key, status, is_deleted
      FROM app.authz_account
      WHERE id = ${userId} AND is_deleted = false
      LIMIT 1
    `);
    const list = rows as unknown as Array<{
      id: string;
      account: string;
      name: string;
      role_key: string;
      status: string;
      is_deleted: boolean;
    }>;
    const row = list[0];
    if (!row) return null;
    return {
      id: row.id,
      account: row.account,
      name: row.name,
      roleKey: row.role_key,
      status: row.status,
      isDeleted: row.is_deleted,
    };
  }

  /** 校验密码（恒定时间比较），成功返回账号，失败返回 null */
  async verify(account: string, password: string): Promise<AuthzAccount | null> {
    const rows = await this.db.execute(sql`
      SELECT id, account, name, role_key, status, is_deleted, password_hash
      FROM app.authz_account
      WHERE account = ${account} AND is_deleted = false
      LIMIT 1
    `);
    const list = rows as unknown as Array<{
      id: string;
      account: string;
      name: string;
      role_key: string;
      status: string;
      is_deleted: boolean;
      password_hash: string;
    }>;
    const row = list[0];
    if (!row || !verifyPassword(password, row.password_hash)) return null;
    return {
      id: row.id,
      account: row.account,
      name: row.name,
      roleKey: row.role_key,
      status: row.status,
      isDeleted: row.is_deleted,
    };
  }
}
