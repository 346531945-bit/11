import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable, throwError } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { OperationLogService } from './operation-log.service';
import type { Request } from 'express';

const MODULE_MAP: Record<string, string> = {
  'api/products': '产品库',
  'api/categories': '品类管理',
  'api/characters': '人物形象库',
  'api/scripts': '脚本库',
  'api/skills': '技能库',
  'api/api-configs': 'API授权',
  'api/task-bindings': '任务绑定',
  'api/video-tasks': '视频任务',
  'api/final-videos': '成片管理',
  'api/hook-tests': '开头脚本测试',
  'api/consistency-check': '一致性校验',
  'api/errors': '错误记忆库',
  'api/viral-recreation': '爆款复刻',
  'api/permissions': '权限管理',
  'api/role_manager': '角色管理',
  'api/operation-logs': '操作日志',
  'api/overview': '总览',
  'api/cost-stats': '成本统计',
};

const ACTION_MAP: Record<string, string> = {
  POST: '创建',
  PATCH: '更新',
  PUT: '更新',
  DELETE: '删除',
};

const WRITE_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

@Injectable()
export class OperationLogInterceptor implements NestInterceptor {
  private readonly logger = new Logger(OperationLogInterceptor.name);

  constructor(private readonly operationLogService: OperationLogService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request>();
    const method = req.method;

    if (!WRITE_METHODS.has(method)) {
      return next.handle();
    }

    const path = req.path.replace(/^\/+/, '').replace(/\/+$/, '');
    const moduleName = this.matchModule(path);
    if (!moduleName) {
      return next.handle();
    }

    const action = ACTION_MAP[method] || method;
    const userId = req.userContext?.userId;
    const detail = this.buildDetail(req, path);

    return next.handle().pipe(
      tap((data: unknown) => {
        const targetInfo = this.extractTarget(data, req);
        void this.operationLogService.create({
          module: moduleName,
          action,
          targetType: targetInfo.type,
          targetCode: targetInfo.code,
          targetName: targetInfo.name,
          detail,
          status: 'success',
          operatorId: userId,
        });
      }),
      catchError((err: unknown) => {
        const errorMessage = err instanceof Error ? err.message : String(err);
        void this.operationLogService.create({
          module: moduleName,
          action,
          detail,
          status: 'failed',
          errorMessage,
          operatorId: userId,
        });
        return throwError(() => err);
      }),
    );
  }

  private matchModule(path: string): string | null {
    const segments = path.split('/');
    let key = segments.slice(0, 2).join('/');
    if (MODULE_MAP[key]) return MODULE_MAP[key];
    key = segments.slice(0, 3).join('/');
    if (MODULE_MAP[key]) return MODULE_MAP[key];
    return null;
  }

  private buildDetail(req: Request, path: string): string {
    const url = `${req.method} ${path}`;
    let bodySummary = '';
    if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
      const keys = Object.keys(req.body as Record<string, unknown>).slice(0, 10).join(', ');
      bodySummary = `\n请求字段: ${keys}`;
    }
    return url + bodySummary;
  }

  private extractTarget(
    data: unknown,
    req: Request,
  ): { type: string; code: string; name: string } {
    if (!data || typeof data !== 'object') {
      return { type: '', code: '', name: '' };
    }
    const obj = data as Record<string, unknown>;
    const id = (obj.id as string) || '';
    const code = (obj.code as string) || (obj.taskNo as string) || '';
    const name = (obj.name as string) || (obj.productName as string) || '';
    const type = this.getTargetType(req.path);
    return { type, code, name: name || code || id };
  }

  private getTargetType(path: string): string {
    if (path.includes('products')) return '产品';
    if (path.includes('characters')) return '人物形象';
    if (path.includes('scripts')) return '脚本';
    if (path.includes('video-tasks')) return '视频任务';
    if (path.includes('final-videos')) return '成片';
    if (path.includes('api-configs')) return 'API配置';
    if (path.includes('hook-tests')) return '开头测试';
    if (path.includes('skills')) return '技能';
    if (path.includes('categories')) return '品类';
    if (path.includes('errors')) return '错误记忆';
    return '';
  }
}
