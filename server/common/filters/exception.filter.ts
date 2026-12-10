import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { BusinessException } from '../interfaces/exception.interface';
import { HTTP_STATUS_TO_RESPONSE_CODE_MAP, ResponseCode } from '../constants/api_response_code';
import { ApiErrorResponse } from '../interfaces/api_response.interface';

import {
  extractPostgresErrorCode,
  extractPostgresConstraint,
  extractPostgresColumn,
  extractPostgresDetail,
  extractPostgresTable,
  PG_FOREIGN_KEY_VIOLATION,
  PG_UNIQUE_VIOLATION,
  PG_NOT_NULL_VIOLATION,
  PG_STRING_DATA_RIGHT_TRUNCATION,
} from '../utils/postgres-error';

// 全局异常过滤器，用于捕获所有未处理的异常
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('GlobalExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    // 如果响应头已发送，则不处理
    if (response.headersSent) {
      return;
    }

    let errorResponse: Omit<ApiErrorResponse, 'httpStatus'>;
    let httpStatus: HttpStatus;

    if (exception instanceof BusinessException) {
      // 业务异常
      httpStatus = exception.httpStatus;
      errorResponse = {
        error: {
          code: exception.code,
          message: exception.message,
          details: exception.details,
          fieldErrors: exception.fieldErrors,
          timestamp: Date.now(),
        },
      };
    } else if (exception instanceof HttpException) {
      // HTTP异常
      httpStatus = exception.getStatus() as HttpStatus;
      const exceptionResponse = exception.getResponse();

      errorResponse = {
        error: {
          code: HTTP_STATUS_TO_RESPONSE_CODE_MAP[httpStatus],
          message: typeof exceptionResponse === 'string' ? exceptionResponse : exception.message,
          details: typeof exceptionResponse === 'object' ? JSON.stringify(exceptionResponse) : undefined,
          timestamp: Date.now(),
        },
      };
    } else if (
      typeof exception === 'object' &&
      exception !== null &&
      (exception as { code?: unknown }).code === '22P02'
    ) {
      // Postgres invalid_text_representation：路径/查询参数与列类型不匹配（最常见是非法 UUID）
      // 与「合法 UUID 但记录不存在」走同一条 not-found 语义，避免 500 噪声
      httpStatus = HttpStatus.NOT_FOUND;
      errorResponse = {
        error: {
          code: ResponseCode.NOT_FOUND,
          message: '资源不存在',
          timestamp: Date.now(),
        },
      };
    } else if (extractPostgresErrorCode(exception) === PG_FOREIGN_KEY_VIOLATION) {
      // Postgres 外键约束冲突：根据 detail 判断方向给出更友好文案
      const detail = extractPostgresDetail(exception);
      httpStatus = HttpStatus.BAD_REQUEST;
      let message = '关联数据不合法，请检查引用的记录是否存在';
      if (detail) {
        // 删除/更新时被其他表引用：detail 通常含 "is still referenced" / "referenced table"
        const isReferencedBy =
          /is still referenced/i.test(detail) || /referenced table/i.test(detail);
        if (isReferencedBy) {
          message = '关联记录不存在，无法删除或修改';
        } else if (detail.length < 200) {
          message = `关联数据不合法：${detail}`;
        }
      }
      errorResponse = {
        error: {
          code: ResponseCode.BAD_REQUEST,
          message,
          timestamp: Date.now(),
        },
      };
    } else if (extractPostgresErrorCode(exception) === PG_UNIQUE_VIOLATION) {
      // Postgres 唯一约束冲突：重复提交/唯一字段重复
      const constraint = extractPostgresConstraint(exception);
      const detail = extractPostgresDetail(exception);
      httpStatus = HttpStatus.CONFLICT;
      const suffix = constraint
        ? `（冲突约束：${constraint}）`
        : detail && detail.length < 200
          ? `（${detail}）`
          : '';
      errorResponse = {
        error: {
          code: ResponseCode.CONFLICT,
          message: `记录已存在（可能重复提交）${suffix}`,
          timestamp: Date.now(),
        },
      };
    } else if (extractPostgresErrorCode(exception) === PG_NOT_NULL_VIOLATION) {
      // Postgres 非空约束：缺少必填字段
      const column = extractPostgresColumn(exception);
      const table = extractPostgresTable(exception);
      const detail = extractPostgresDetail(exception);
      this.logger.error(
        `[PG_NOT_NULL] table=${table || 'unknown'} column=${column || 'unknown'} detail=${detail || 'none'}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
      httpStatus = HttpStatus.BAD_REQUEST;
      errorResponse = {
        error: {
          code: ResponseCode.BAD_REQUEST,
          message: column ? `缺少必填字段：${column}` : '缺少必填字段',
          timestamp: Date.now(),
        },
      };
    } else if (extractPostgresErrorCode(exception) === PG_STRING_DATA_RIGHT_TRUNCATION) {
      // Postgres 字符串超长：字段内容超过长度限制
      const column = extractPostgresColumn(exception);
      const detail = extractPostgresDetail(exception);
      httpStatus = HttpStatus.BAD_REQUEST;
      let message = '字段内容过长';
      if (column) message += `：${column}`;
      // 尝试从 detail 中提取上限值（如 "varying(255)"）
      if (detail) {
        const match = detail.match(/\((\d+)\)/);
        if (match) message += `（上限 ${match[1]} 字符）`;
      }
      errorResponse = {
        error: {
          code: ResponseCode.BAD_REQUEST,
          message,
          timestamp: Date.now(),
        },
      };
    } else if (extractPostgresErrorCode(exception) === '42501') {
      // 权限不足 / RLS 拒绝
      httpStatus = HttpStatus.FORBIDDEN;
      errorResponse = {
        error: {
          code: ResponseCode.FORBIDDEN,
          message: '无操作权限',
          timestamp: Date.now(),
        },
      };
    } else if (extractPostgresErrorCode(exception) === '53300') {
      // 数据库连接数已满
      httpStatus = HttpStatus.SERVICE_UNAVAILABLE;
      errorResponse = {
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: '数据库服务繁忙，请稍后重试',
          timestamp: Date.now(),
        },
      };
    } else if (extractPostgresErrorCode(exception) === '42703') {
      // 列不存在
      this.logger.error(
        '数据库列不存在，请检查表结构同步',
        (exception as Error)?.stack ?? String(exception),
      );
      httpStatus = HttpStatus.INTERNAL_SERVER_ERROR;
      errorResponse = {
        error: {
          code: ResponseCode.INTERNAL_ERROR,
          message: '数据结构异常，请联系管理员',
          timestamp: Date.now(),
        },
      };
    } else if (extractPostgresErrorCode(exception) === 'XX000') {
      // Postgres internal_error：连接读取超时、连接槽位耗尽等数据库侧内部故障
      // 统一返回 503 提示用户稍后重试，避免笼统"服务器内部错误"造成困惑
      httpStatus = HttpStatus.SERVICE_UNAVAILABLE;
      errorResponse = {
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: '数据库服务繁忙，请稍后重试',
          timestamp: Date.now(),
        },
      };
    } else if (isAxiosTimeoutError(exception)) {
      // Axios 超时：AI 服务商响应超时
      httpStatus = HttpStatus.GATEWAY_TIMEOUT;
      errorResponse = {
        error: {
          code: ResponseCode.GATEWAY_TIMEOUT,
          message: 'AI 服务商响应超时，请重试或换备选模型',
          timestamp: Date.now(),
        },
      };
    } else if (isFileSystemError(exception)) {
      // 文件系统错误：ENOENT / EACCES / ENOSPC 等
      const err = exception as NodeJS.ErrnoException;
      this.logger.error(
        `服务器文件处理失败：code=${err.code} path=${err.path ?? 'N/A'}`,
        err.stack ?? String(exception),
      );
      httpStatus = HttpStatus.INTERNAL_SERVER_ERROR;
      errorResponse = {
        error: {
          code: ResponseCode.INTERNAL_ERROR,
          message: '服务器文件处理失败（渲染或上传环境异常）',
          timestamp: Date.now(),
        },
      };
    } else {
      // 未知异常：服务端记录完整堆栈 + cause 链，便于定位数据库等底层原始错误
      const causeInfo: string[] = [];
      let cur: unknown = exception;
      for (let d = 0; d < 5 && cur && typeof cur === 'object'; d += 1) {
        const c = cur as { code?: unknown; message?: unknown; detail?: unknown; table?: unknown; column?: unknown; cause?: unknown };
        if (c.code || c.message || c.detail || c.table || c.column) {
          causeInfo.push(`  [depth=${d}] code=${String(c.code ?? 'N/A')} message=${String(c.message ?? 'N/A').slice(0, 200)} detail=${String(c.detail ?? 'N/A').slice(0, 200)} table=${String(c.table ?? 'N/A')} column=${String(c.column ?? 'N/A')}`);
        }
        cur = c.cause;
      }
      this.logger.error(
        `Unhandled exception\nCause chain:\n${causeInfo.join('\n')}`,
        (exception as Error)?.stack ?? String(exception),
      );
      httpStatus = HttpStatus.INTERNAL_SERVER_ERROR;
      errorResponse = {
        error: {
          code: ResponseCode.INTERNAL_ERROR,
          message: '服务器内部错误',
          timestamp: Date.now(),
        },
      };
    }

    response.status(httpStatus).json(errorResponse);
  }
}

/** 判断是否为 Axios 超时错误 */
function isAxiosTimeoutError(exception: unknown): boolean {
  if (typeof exception !== 'object' || exception === null) return false;
  const err = exception as Record<string, unknown>;
  if (err.isAxiosError !== true) return false;
  const code = typeof err.code === 'string' ? err.code : '';
  const message = typeof err.message === 'string' ? err.message : '';
  return (
    code === 'ECONNABORTED' ||
    code === 'ETIMEDOUT' ||
    /timeout of/i.test(message) ||
    /timed out/i.test(message)
  );
}

/** 判断是否为文件系统相关错误（ENOENT / EACCES / ENOSPC 等） */
function isFileSystemError(exception: unknown): boolean {
  if (typeof exception !== 'object' || exception === null) return false;
  const code = (exception as { code?: unknown }).code;
  if (typeof code !== 'string') return false;
  return code === 'ENOENT' || code === 'EACCES' || code === 'ENOSPC';
}
