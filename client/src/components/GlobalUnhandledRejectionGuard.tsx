import { useEffect } from 'react';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { createError } from '@client/src/api/errors';

/**
 * 全局未捕获错误防御
 *
 * 捕获未处理的 Promise rejection 和全局 runtime 错误，
 * 并上报到错误记忆库以便排查。
 *
 * 处理策略：
 * - reason 为 null/undefined：降级为 warn，记录调用栈辅助排查
 * - HTTP/网络类 axios 错误：降级为 warn，交由业务侧处理
 * - 其他错误：error 级别记录 + 上报错误记忆库
 */
const GlobalUnhandledRejectionGuard: React.FC = () => {
  useEffect(() => {
    const reportFrontendError = (
      code: string,
      message: string,
      stack: string | undefined,
    ): void => {
      void createError({
        code,
        type: 'frontend_runtime',
        description: `message=${message}\nstack=${stack ?? ''}`.slice(0, 2000),
        relatedProduct: '',
        occurrenceCount: 1,
        scope: 'client',
      }).catch((err: unknown) => {
        logger.warn('上报前端运行时错误失败', err);
      });
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;

      if (reason === null || reason === undefined) {
        event.preventDefault();
        const stack = new Error().stack;
        logger.warn(
          '[UnhandledRejection] rejection reason 为 null/undefined，已降级处理',
          { stack },
        );
        return;
      }

      if (typeof reason === 'object' && reason !== null) {
        const err = reason as {
          message?: string;
          status?: number;
          code?: string;
          isAxiosError?: boolean;
          response?: { status?: number };
          name?: string;
        };

        const status = err.response?.status ?? err.status;
        const code = err.code;

        if (
          err.isAxiosError ||
          (status !== undefined && status >= 400) ||
          code === 'ERR_CANCELED' ||
          code === 'ECONNABORTED' ||
          code === 'ERR_NETWORK' ||
          err.name === 'AxiosError' ||
          /Request failed with status code/.test(err.message ?? '')
        ) {
          event.preventDefault();
          logger.warn(
            `[UnhandledRejection] HTTP/网络错误已拦截，交由业务侧处理: ` +
            `status=${status ?? '-'} code=${code ?? '-'} message=${err.message ?? '-'}`,
          );
          return;
        }
      }

      event.preventDefault();
      const message =
        reason instanceof Error ? reason.message : String(reason);
      const stackTrace =
        reason instanceof Error ? reason.stack : new Error().stack;

      logger.error('[UnhandledRejection] 未捕获的 Promise 拒绝:', reason);
      reportFrontendError('unhandled_promise_rejection', message, stackTrace);
    };

    const BENIGN_ERROR_PATTERNS = [
      /ResizeObserver loop/,
      /Script error\./,
      /Non-Error promise rejection captured/,
      /SSE connection/,
      /EventSource/,
      /NetworkError/,
      /Failed to fetch/,
      /Load failed/,
    ];

    const isBenignError = (msg: string): boolean =>
      BENIGN_ERROR_PATTERNS.some((pattern) => pattern.test(msg));

    const handleError = (event: ErrorEvent) => {
      event.preventDefault();
      const rawMessage = event.message || '';
      if (isBenignError(rawMessage)) {
        logger.warn('[GlobalError] 良性运行时错误已忽略:', rawMessage || 'unknown');
        return;
      }
      const message = rawMessage || 'unknown runtime error';
      const errorObj = event.error;
      const stack = errorObj instanceof Error ? errorObj.stack : undefined;
      const logPayload =
        errorObj instanceof Error && errorObj.message
          ? errorObj
          : { message, stack, source: event.filename, line: event.lineno, col: event.colno };
      logger.error('[GlobalError] 未捕获的运行时错误:', logPayload);
      reportFrontendError('global_runtime_error', message, stack);
    };

    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    window.addEventListener('error', handleError);

    return () => {
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
      window.removeEventListener('error', handleError);
    };
  }, []);

  return null;
};

export default GlobalUnhandledRejectionGuard;
