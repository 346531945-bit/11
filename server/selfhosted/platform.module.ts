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
  Injectable,
  Module,
  Provider,
} from '@nestjs/common';
import { createHmac, randomUUID } from 'crypto';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import type { PostgresJsDatabase as DrizzlePgDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../database/schema';

/* ------------------------------------------------------------------ */
/* 数据库                                                              */
/* ------------------------------------------------------------------ */

export const DRIZZLE_DATABASE = 'DRIZZLE_DATABASE';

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
/* 装饰器：本地单管理员模式下不做校验，保留调用链                      */
/* ------------------------------------------------------------------ */

export function NeedLogin(): any {
  return (..._a: any[]) => undefined;
}

export function Can(..._args: unknown[]): any {
  return (..._a: any[]) => undefined;
}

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

export function issueSessionToken(): string {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = `${ADMIN_USER_ID}.${exp}`;
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token?: string | null): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [userId, exp, sig] = parts;
  if (userId !== ADMIN_USER_ID) return false;
  if (!Number(exp) || Number(exp) < Date.now()) return false;
  const expected = sign(`${userId}.${exp}`);
  return expected === sig;
}

export const SESSION = {
  cookieName: SESSION_COOKIE,
  adminUserId: ADMIN_USER_ID,
  adminUserName: ADMIN_USER_NAME,
};

/* ------------------------------------------------------------------ */
/* 可注入服务                                                          */
/* ------------------------------------------------------------------ */

@Injectable()
export class PermissionService {
  async getUserPermissions(
    _params: Record<string, unknown> = {},
  ): Promise<{ userId: string; roles: string[]; permissions: string[]; points: PermissionPoint[] }> {
    return {
      userId: ADMIN_USER_ID,
      roles: ['admin'],
      permissions: ['*'],
      points: [],
    };
  }

  async checkPermission(..._args: unknown[]): Promise<boolean> {
    return true;
  }

  async hasPermission(..._args: unknown[]): Promise<boolean> {
    return true;
  }

  async getRoleList(): Promise<{ roles: Array<{ key: string; name: string }> }> {
    return { roles: [{ key: 'admin', name: '管理员' }] };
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
  private roleStore = new Map<string, { bizID: string; name: string; description?: string }>([
    ['admin', { bizID: 'admin', name: '管理员', description: '拥有全部权限' }],
  ]);

  readonly rolesApi = {
    list: async () => ({ roles: Array.from(this.roleStore.values()) }),
    get: async (bizID: string) => ({ role: this.roleStore.get(bizID) ?? null }),
    create: async (payload: { role: { bizID?: string; name: string; description?: string } }) => {
      const bizID = payload.role.bizID || randomUUID();
      const role = { bizID, name: payload.role.name, description: payload.role.description };
      this.roleStore.set(bizID, role);
      return { role };
    },
    update: async (bizID: string, payload: { role: { name?: string; description?: string } }) => {
      const current = this.roleStore.get(bizID);
      if (!current) return { role: null };
      const role = { ...current, ...payload.role };
      this.roleStore.set(bizID, role);
      return { role };
    },
    delete: async (bizID: string) => {
      this.roleStore.delete(bizID);
      return { success: true };
    },
  };

  readonly members = {
    list: async (_bizID: string, _query?: unknown) => ({ members: [], total: 0 }),
    add: async (_bizID: string, _payload: unknown) => ({ success: true }),
    remove: async (_bizID: string, _payload: unknown) => ({ success: true }),
    clear: async (_bizID: string) => ({ success: true }),
  };

  readonly search = {
    search: async (_payload: unknown) => ({ users: [], total: 0 }),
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
    const providers: Provider[] = [
      { provide: DRIZZLE_DATABASE, useValue: db },
      PermissionService,
      FileService,
      CapabilityService,
      AuthNPaasService,
      AuthorizationSDK,
    ];

    const resolver = options.authz?.permissionResolver;
    if (resolver) {
      providers.push(resolver as Provider);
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

  const { sessionMiddleware } = require('./self-auth');
  app.use(sessionMiddleware);

  return app;
}