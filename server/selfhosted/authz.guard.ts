/**
 * 全局鉴权守卫：登录态 + 真实权限点校验。
 *
 * - 白名单：/api/auth/*、/health、/api/health、/uploads/*、/api/debug/*、非 API 静态资源。
 * - 权限判定优先取控制器上声明的 @Can(action, subject)；未声明则按「路径 → subject」
 *   映射 + HTTP method → action 推导。
 * - owner（permissions=['*']）全权；其余角色按其权限点集合校验，不通过直接写 403 响应：
 *   HTTP 403 + `{"code":403,"message":"..."}`。
 */
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { CAN_META, requestALS } from './platform.module';

const WHITELIST_PREFIXES = [
  '/api/auth/',
  '/health',
  '/api/health',
  '/uploads/',
  '/api/debug/',
];

const SUBJECT_ROUTES: Array<[RegExp, string]> = [
  [/^\/api\/v2\/products/, 'Product'],
  [/^\/api\/products/, 'Product'],
  [/^\/api\/categories/, 'Product'],
  [/^\/api\/product-image-sets/, 'ProductImageSet'],
  [/^\/api\/v2\/scripts/, 'Script'],
  [/^\/api\/scripts/, 'Script'],
  [/^\/api\/characters-v2/, 'Character'],
  [/^\/api\/characters/, 'Character'],
  [/^\/api\/flow\/runs/, 'VideoProduction'],
  [/^\/api\/video-tasks/, 'VideoProduction'],
  [/^\/api\/final-videos/, 'FinalVideo'],
  [/^\/api\/consistency-check/, 'Consistency'],
  [/^\/api\/hook-tests/, 'HookTest'],
  [/^\/api\/viral-recreation/, 'ViralRecreation'],
  [/^\/api\/creative-tracking/, 'CreativeTracking'],
  [/^\/api\/skills/, 'Skill'],
  [/^\/api\/errors/, 'Error'],
  [/^\/api\/operation-logs/, 'OperationLog'],
  [/^\/api\/api-configs/, 'ApiConfig'],
  [/^\/api\/v2\/model-config/, 'ApiConfig'],
  [/^\/api\/prompt-templates/, 'ApiConfig'],
  [/^\/api\/permissions/, 'Permission'],
  [/^\/api\/overview/, 'Overview'],
];

function methodToAction(method: string): string {
  switch ((method || '').toUpperCase()) {
    case 'GET':
      return 'read';
    case 'POST':
      return 'create';
    case 'PATCH':
    case 'PUT':
      return 'update';
    case 'DELETE':
      return 'delete';
    default:
      return 'read';
  }
}

function matchSubject(path: string): string | null {
  for (const [re, subject] of SUBJECT_ROUTES) {
    if (re.test(path)) return subject;
  }
  return null;
}

@Injectable()
export class AuthzGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse<Response>();
    const path: string = req.path || '/';

    if (WHITELIST_PREFIXES.some((p) => path.startsWith(p))) return true;
    // 非 API 静态资源（前端页面 / 静态文件）由前端路由守卫控制
    if (!path.startsWith('/api/')) return true;

    const ctx = requestALS.getStore();
    if (!ctx) {
      if (!res.headersSent) {
        res.status(401).json({ code: 401, message: '未登录或登录已过期' });
      }
      return false;
    }

    const canMeta =
      (Reflect.getMetadata(CAN_META, context.getHandler()) as
        | { action: string; subject: string }
        | undefined) ??
      (Reflect.getMetadata(CAN_META, context.getClass()) as
        | { action: string; subject: string }
        | undefined);
    const action = canMeta?.action ?? methodToAction(req.method);
    const subject = canMeta?.subject ?? matchSubject(path);

    // 未映射的业务接口：仅要求登录，不做细粒度拦截
    if (!subject) return true;

    if (ctx.permissions.includes('*')) return true;

    const ok = ctx.points.some((p) => p.action === action && p.subject === subject);
    if (!ok) {
      if (!res.headersSent) {
        res.status(403).json({ code: 403, message: `无权限访问 ${subject} ${action}` });
      }
      return false;
    }
    return true;
  }
}
