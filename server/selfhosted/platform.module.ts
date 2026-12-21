/**
 * 自托管平台适配层
 *
 * 原来这些能力由 @lark-apaas/fullstack-nestjs-core / @lark-apaas/nestjs-authzpaas
 * 提供（依赖妙搭云平台）。这里用等价的本地实现替换，使同一份业务代码
 * 可以在自有服务器 + 自建 Postgres 上运行。
 */
import {
  DynamicModule,
  Global,
  Inject,
  Injectable,
  Module,
  Provider,
} from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { sql } from 'drizzle-orm';
import { AccountService, type AuthzAccount } from './account.service';
import { DRIZZLE_DATABASE, PERMISSION_RESOLVER } from './di-tokens';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import type { PostgresJsDatabase as DrizzlePgDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../database/schema';

/* ------------------------------------------------------------------ */
/* 数据库                                                              */
/* ------------------------------------------------------------------ */

export { DRIZZLE_DATABASE } from './di-tokens';

const connectionString =
  process.env.DATABASE_URL ||
  process.env.SUDA_DATABASE_URL ||
  process.env.PG_CONNECTION_STRING ||
  '';

if (!connectionString) {
  // 启动即失败，避免半死不活地跑起来再报错
  throw new Error('[selfhosted] 缺少 DATABASE_URL 环境变量');
}

const sqlClient = postgres(connectionString, {
  max: Number(process.env.PG_POOL_MAX || '10'),
  idle_timeout: 30,
  onnotice: () => undefined,
});

export const db = drizzle(sqlClient, { schema });

export type PostgresJsDatabase<
  TSchema extends Record<string, unknown> = typeof schema,
> = DrizzlePgDatabase<TSchema>;

/* ------------------------------------------------------------------ */
/* 类型（原平台导出的类型，业务代码只做标注用）                        */
/* ------------------------------------------------------------------ */

export interface PermissionPoint {
  id: string;
  action: string;
  subject: string;
  description?: string | null;
  [key: string]: unknown;
}

export interface IPermissionResolver {
  resolvePermissions(roleKeys: string[]): Promise<PermissionPoint[]>;
}

export type MemberType = string;

export interface MemberMutationData {
  userList?: Array<{ userID: string }>;
  departmentList?: Array<{ id: string }>;
  groupChatList?: Array<{ chatID: string }>;
  [key: string]: unknown;
}

/* ------------------------------------------------------------------ */
/* 装饰器：把所需登录态 / 权限点写入路由元数据，由全局 AuthzGuard 校验  */
/* ------------------------------------------------------------------ */

export const NEED_LOGIN_META = 'authz:need_login';
export const CAN_META = 'authz:can';

export function NeedLogin(): ClassDecorator & MethodDecorator {
  return ((target: any, propertyKey?: any, descriptor?: any) => {
    const ref = descriptor?.value ?? (propertyKey ? target?.[propertyKey] : target);
    if (ref) Reflect.defineMetadata(NEED_LOGIN_META, true, ref);
    return descriptor;
  }) as any;
}

export function Can(action: string, subject: string): ClassDecorator & MethodDecorator {
  return ((target: any, propertyKey?: any, descriptor?: any) => {
    const ref = descriptor?.value ?? (propertyKey ? target?.[propertyKey] : target);
    if (ref) Reflect.defineMetadata(CAN_META, { action, subject }, ref);
    return descriptor;
  }) as any;
}

/* ------------------------------------------------------------------ */
/* 请求级身份上下文（AsyncLocalStorage）                                */
/* ------------------------------------------------------------------ */

export interface RequestContext {
  userId: string;
  userName: string;
  /** 角色 key 列表；owner 同时保留兼容角色 'admin' */
  roles: string[];
  /** '*' 表示全权；否则为 `action:subject` 权限点列表 */
  permissions: string[];
  points: PermissionPoint[];
}

export const requestALS = new AsyncLocalStorage<RequestContext>();

/* ------------------------------------------------------------------ */
/* 用户与会话                                                          */
/* ------------------------------------------------------------------ */

const ADMIN_USER_ID = process.env.ADMIN_USER_ID || 'qemay-owner';
const ADMIN_USER_NAME = process.env.ADMIN_USER_NAME || '齐美管理员';
const SESSION_COOKIE = 'qm_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 天

function secret(): string {
  return process.env.AUTH_SECRET || 'qemay-local-dev-secret';
}

function sign(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('base64url');
}

/** 签发会话 token：payload 携带 userId 与过期时间，HMAC 签名 */
export function issueSessionToken(userId: string): string {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = `${userId}.${exp}`;
  return `${payload}.${sign(payload)}`;
}

/** 校验会话 token，返回解析出的 userId；失效/伪造返回 null */
export function verifySessionToken(token?: string | null): { userId: string } | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [userId, exp, sig] = parts;
  if (!userId) return null;
  if (!Number(exp) || Number(exp) < Date.now()) return null;
  const expected = sign(`${userId}.${exp}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { userId };
}

export const SESSION = {
  cookieName: SESSION_COOKIE,
  adminUserId: ADMIN_USER_ID,
  adminUserName: ADMIN_USER_NAME,
};

/** 根据账号 + 权限解析器构建请求上下文（owner 全权，其余按角色权限点） */
export async function buildRequestContext(
  account: AuthzAccount,
  resolver: IPermissionResolver,
): Promise<RequestContext> {
  const points = await resolver.resolvePermissions([account.roleKey]);
  const isOwner = account.roleKey === 'owner';
  return {
    userId: account.id,
    userName: account.name,
    roles: isOwner ? ['admin', 'owner'] : [account.roleKey],
    permissions: isOwner ? ['*'] : points.map((p) => `${p.action}:${p.subject}`),
    points,
  };
}

/* ------------------------------------------------------------------ */
/* 可注入服务                                                          */
/* ------------------------------------------------------------------ */

@Injectable()
export class PermissionService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    @Inject(PERMISSION_RESOLVER) private readonly resolver: IPermissionResolver,
  ) {}

  async getUserPermissions(
    _params: Record<string, unknown> = {},
  ): Promise<{ userId: string; roles: string[]; permissions: string[]; points: PermissionPoint[] }> {
    const ctx = requestALS.getStore();
    if (!ctx) {
      // 非 HTTP 上下文（调度器 / 启动任务）：保持既有管理员兜底，避免空权限误杀
      return { userId: ADMIN_USER_ID, roles: ['admin'], permissions: ['*'], points: [] };
    }
    return {
      userId: ctx.userId,
      roles: ctx.roles,
      permissions: ctx.permissions,
      points: ctx.points,
    };
  }

  async checkPermission(action: string, subject: string): Promise<boolean> {
    const ctx = requestALS.getStore();
    if (!ctx) return true;
    if (ctx.permissions.includes('*')) return true;
    return ctx.points.some((p) => p.action === action && p.subject === subject);
  }

  async hasPermission(action: string, subject: string): Promise<boolean> {
    return this.checkPermission(action, subject);
  }

  async getRoleList(): Promise<{ roles: Array<{ key: string; name: string }> }> {
    const rows = await this.db.execute(sql`SELECT biz_id, name FROM app.authz_role ORDER BY biz_id`);
    const list = rows as unknown as Array<{ biz_id: string; name: string }>;
    return { roles: list.map((r) => ({ key: r.biz_id, name: r.name })) };
  }
}

export interface FileUploadResult {
  downloadURL: string;
  file_path: string;
  filePath: string;
  fileName: string;
  size: number;
  contentType: string;
}

@Injectable()
export class FileService {
  private readonly root: string;

  constructor() {
    this.root = process.env.UPLOAD_DIR || join(process.cwd(), 'uploads');
    if (!existsSync(this.root)) mkdirSync(this.root, { recursive: true });
  }

  async upload(
    buffer: Buffer,
    options: { fileName?: string; contentType?: string; upsert?: boolean } = {},
  ): Promise<FileUploadResult> {
    const original = options.fileName || 'file.bin';
    const ext = original.includes('.') ? original.slice(original.lastIndexOf('.')) : '';
    const key = `${new Date().toISOString().slice(0, 10)}/${randomUUID()}${ext}`;
    const abs = join(this.root, key);
    mkdirSync(join(abs, '..'), { recursive: true });
    writeFileSync(abs, buffer);
    const url = `/uploads/${key}`;
    return {
      downloadURL: url,
      file_path: url,
      filePath: url,
      fileName: original,
      size: buffer.length,
      contentType: options.contentType || 'application/octet-stream',
    };
  }

  async delete(_key: string): Promise<boolean> {
    return true;
  }

  /** 兼容原对象存储签名接口：本地盘文件本来就是公开 URL */
  from(_bucket?: string) {
    return {
      createSignedUrl: async (filePath: string, _ttl?: number): Promise<string> => {
        if (!filePath) return '';
        if (filePath.startsWith('http')) return filePath;
        return `/uploads/${filePath.replace(/^\/+/, '')}`;
      },
    };
  }
}

@Injectable()
export class CapabilityService {
  async get(..._args: unknown[]): Promise<null> {
    return null;
  }
  async list(..._args: unknown[]): Promise<unknown[]> {
    return [];
  }
  async invoke(..._args: unknown[]): Promise<null> {
    return null;
  }

  /**
   * 原平台插件能力（image-to-json / text-to-json 等）。
   * 自托管模式下没有平台插件网关，这里明确抛错，让上层走统一 AI 服务。
   */
  load(_instanceId: string) {
    return {
      call: async (_method: string, _args?: unknown): Promise<unknown> => {
        throw new Error('平台插件能力在自托管环境不可用，请使用统一 AI 服务');
      },
    };
  }
}

@Injectable()
export class AuthNPaasService {
  async listUsersByIds(ids: string[]): Promise<
    Array<{ userId: string; name: { zh_cn: string; en_us: string }; email: string }>
  > {
    return (ids || []).map((userId) => ({
      userId,
      name: { zh_cn: ADMIN_USER_NAME, en_us: ADMIN_USER_NAME },
      email: process.env.ADMIN_EMAIL || '',
    }));
  }
}

@Injectable()
export class AuthorizationSDK {
  /** 角色与成员持久化在 app.authz_role / app.authz_role_member，重启不丢 */
  private ready: Promise<void> | null = null;

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  private ensureSchema(): Promise<void> {
    if (!this.ready) {
      this.ready = (async () => {
        await this.db.execute(sql`CREATE SCHEMA IF NOT EXISTS app`);
        await this.db.execute(sql`CREATE TABLE IF NOT EXISTS app.authz_role (
          biz_id varchar(64) PRIMARY KEY,
          name varchar(255) NOT NULL,
          description varchar(500),
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )`);
        await this.db.execute(sql`CREATE TABLE IF NOT EXISTS app.authz_role_member (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          role_biz_id varchar(64) NOT NULL REFERENCES app.authz_role(biz_id) ON DELETE CASCADE,
          user_id varchar(128) NOT NULL,
          user_name varchar(255),
          created_at timestamptz NOT NULL DEFAULT now(),
          UNIQUE (role_biz_id, user_id)
        )`);
        await this.db.execute(sql`INSERT INTO app.authz_role (biz_id, name, description)
          VALUES ('admin', '管理员', '拥有全部权限') ON CONFLICT (biz_id) DO NOTHING`);
      })();
    }
    return this.ready;
  }

  readonly rolesApi = {
    list: async () => {
      await this.ensureSchema();
      const rows = await this.db.execute(sql`SELECT biz_id, name, description, created_at FROM app.authz_role ORDER BY created_at`);
      const list = (rows as unknown as Array<{ biz_id: string; name: string; description: string | null; created_at: Date }>);
      // 前端 adaptRole 依赖 roleMembers 结构，这里补齐（成员按角色聚合）
      const memberRows = await this.db.execute(sql`SELECT role_biz_id, user_id, user_name FROM app.authz_role_member ORDER BY created_at`);
      const memberList = (memberRows as unknown as Array<{ role_biz_id: string; user_id: string; user_name: string | null }>);
      return {
        roles: list.map((r) => {
          const users = memberList
            .filter((m) => m.role_biz_id === r.biz_id)
            .map((m) => ({ userID: m.user_id, name: m.user_name ?? m.user_id }));
          return {
            bizID: r.biz_id,
            name: r.name,
            description: r.description ?? '',
            createdAt: new Date(r.created_at).getTime(),
            updatedAt: new Date(r.created_at).getTime(),
            memberCount: users.length,
            roleMembers: {
              userList: users,
              departmentList: [],
              groupChatList: [],
              allEmployees: false,
              public: false,
              presetGroup: { isContainsAdmin: r.biz_id === 'admin' },
            },
          };
        }),
      };
    },
    get: async (bizID: string) => {
      await this.ensureSchema();
      const rows = await this.db.execute(sql`SELECT biz_id, name, description FROM app.authz_role WHERE biz_id = ${bizID} LIMIT 1`);
      const r = (rows as unknown as Array<{ biz_id: string; name: string; description: string | null }>)[0];
      return r ? { role: { bizID: r.biz_id, name: r.name, description: r.description ?? '' } } : { role: null };
    },
    create: async (payload: { role: { bizID?: string; name: string; description?: string } }) => {
      await this.ensureSchema();
      const bizID = payload.role.bizID || randomUUID();
      await this.db.execute(sql`INSERT INTO app.authz_role (biz_id, name, description)
        VALUES (${bizID}, ${payload.role.name}, ${payload.role.description ?? ''})
        ON CONFLICT (biz_id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, updated_at = now()`);
      return { role: { bizID, name: payload.role.name, description: payload.role.description ?? '' } };
    },
    update: async (bizID: string, payload: { role: { name?: string; description?: string } }) => {
      await this.ensureSchema();
      await this.db.execute(sql`UPDATE app.authz_role SET
        name = COALESCE(${payload.role.name ?? null}, name),
        description = COALESCE(${payload.role.description ?? null}, description),
        updated_at = now() WHERE biz_id = ${bizID}`);
      const rows = await this.db.execute(sql`SELECT biz_id, name, description FROM app.authz_role WHERE biz_id = ${bizID} LIMIT 1`);
      const r = (rows as unknown as Array<{ biz_id: string; name: string; description: string | null }>)[0];
      return { role: r ? { bizID: r.biz_id, name: r.name, description: r.description ?? '' } : null };
    },
    delete: async (bizID: string) => {
      await this.ensureSchema();
      if (bizID === 'admin') return { success: false, message: '内置管理员角色不可删除' };
      await this.db.execute(sql`DELETE FROM app.authz_role WHERE biz_id = ${bizID}`);
      return { success: true };
    },
  };

  readonly members = {
    list: async (bizID: string, _query?: unknown) => {
      await this.ensureSchema();
      const rows = await this.db.execute(sql`SELECT user_id, user_name FROM app.authz_role_member WHERE role_biz_id = ${bizID} ORDER BY created_at`);
      const list = (rows as unknown as Array<{ user_id: string; user_name: string | null }>);
      return {
        members: list.map((m) => ({ userID: m.user_id, name: m.user_name ?? m.user_id })),
        total: list.length,
      };
    },
    add: async (bizID: string, payload: unknown) => {
      await this.ensureSchema();
      const p = (payload ?? {}) as { userList?: Array<{ userID?: string; id?: string; name?: string }>; members?: { userList?: Array<{ userID?: string; id?: string; name?: string }> } };
      const users = p.members?.userList ?? p.userList ?? [];
      for (const u of users) {
        const uid = u.userID || u.id;
        if (!uid) continue;
        await this.db.execute(sql`INSERT INTO app.authz_role_member (role_biz_id, user_id, user_name)
          VALUES (${bizID}, ${uid}, ${u.name ?? uid}) ON CONFLICT (role_biz_id, user_id) DO NOTHING`);
      }
      return { success: true, added: users.length };
    },
    remove: async (bizID: string, payload: unknown) => {
      await this.ensureSchema();
      const p = (payload ?? {}) as { userList?: Array<{ userID?: string; id?: string }>; members?: { userList?: Array<{ userID?: string; id?: string }> } };
      for (const u of (p.members?.userList ?? p.userList ?? [])) {
        const uid = u.userID || u.id;
        if (!uid) continue;
        await this.db.execute(sql`DELETE FROM app.authz_role_member WHERE role_biz_id = ${bizID} AND user_id = ${uid}`);
      }
      return { success: true };
    },
    clear: async (bizID: string) => {
      await this.ensureSchema();
      await this.db.execute(sql`DELETE FROM app.authz_role_member WHERE role_biz_id = ${bizID}`);
      return { success: true };
    },
  };

  readonly search = {
    search: async (payload: unknown) => {
      await this.ensureSchema();
      const p = (payload ?? {}) as { keyword?: string; query?: string };
      const kw = `%${(p.query ?? p.keyword ?? '').trim()}%`;
      const rows = await this.db.execute(sql`SELECT user_id, user_name FROM app.authz_role_member
        WHERE user_name ILIKE ${kw} OR user_id ILIKE ${kw} LIMIT 20`);
      const users = (rows as unknown as Array<{ user_id: string; user_name: string | null }>).map((u) => ({
        userID: u.user_id,
        name: u.user_name ?? u.user_id,
      }));
      if (users.length === 0) {
        // 自托管环境只有一个管理员账号，保证选择器不为空
        users.push({
          userID: process.env.ADMIN_USER_ID || 'qemay-owner',
          name: process.env.ADMIN_USER_NAME || '齐美管理员',
        });
      }
      return { users, total: users.length };
    },
  };

  /** 兼容业务代码里 this.authzSDK.roles.xxx 的写法 */
  get roles() {
    return this.rolesApi;
  }
}

/* ------------------------------------------------------------------ */
/* 认证控制器由 self-auth.ts 提供，这里只做模块装配                     */
/* ------------------------------------------------------------------ */

@Global()
@Module({})
export class PlatformModule {
  static forRoot(options: { authz?: any } = {}): DynamicModule {
    const resolver = options.authz?.permissionResolver;
    const providers: Provider[] = [
      { provide: DRIZZLE_DATABASE, useValue: db },
      PermissionService,
      FileService,
      CapabilityService,
      AuthNPaasService,
      AuthorizationSDK,
      AccountService,
    ];

    if (resolver) {
      providers.push({ provide: PERMISSION_RESOLVER, useClass: resolver });
    }

    return {
      module: PlatformModule,
      global: true,
      providers,
      exports: providers,
    };
  }
}

/* ------------------------------------------------------------------ */
/* configureApp：替代平台启动钩子                                      */
/* ------------------------------------------------------------------ */

/** 兼容“从仓库根启动”和“从 dist 启动”两种布局 */
export function resolveClientDirs(): { staticRoot: string; viewsDir: string } {
  const cwd = process.cwd();
  for (const base of [cwd, join(cwd, 'dist')]) {
    if (existsSync(join(base, 'client', 'assets'))) {
      return { staticRoot: join(base, 'client'), viewsDir: join(base, 'dist', 'client') };
    }
  }
  return { staticRoot: join(cwd, 'client'), viewsDir: join(cwd, 'dist', 'client') };
}

export async function configureApp(app: any, _options: Record<string, unknown> = {}): Promise<any> {
  const express = require('express');
  const { staticRoot, viewsDir } = resolveClientDirs();
  const uploadsDir = process.env.UPLOAD_DIR || join(process.cwd(), 'uploads');

  if (!existsSync(uploadsDir)) mkdirSync(uploadsDir, { recursive: true });

  app.setBaseViewsDir(viewsDir);
  app.use('/uploads', express.static(uploadsDir, { maxAge: '7d', fallthrough: true }));
  app.use(express.static(staticRoot, { index: false, maxAge: '1h' }));

  const { createSessionMiddleware } = require('./self-auth');
  const accountService = app.get(AccountService);
  const resolver = app.get(PERMISSION_RESOLVER) as IPermissionResolver;
  app.use(createSessionMiddleware({ accountService, resolver }));

  return app;
}