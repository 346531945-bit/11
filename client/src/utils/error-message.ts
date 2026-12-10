import { toast } from 'sonner';

/**
 * 统一的错误信息提取与展示工具。
 *
 * 后端异常结构：{ error: { code, message, traceId?, fieldErrors?: { 字段: ['错误'] } } }
 * 读取顺序：error.response.data.error.message → 第一条 fieldErrors 文案 → 按状态码映射 → 兜底文案。
 */

interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    traceId?: string;
    fieldErrors?: Record<string, string[] | undefined>;
  };
}

interface AxiosLikeError {
  response?: {
    status?: number;
    data?: ApiErrorBody;
  };
  request?: unknown;
  message?: string;
  code?: string;
  isAxiosError?: boolean;
}

export interface ExtractedError {
  message: string;
  traceId?: string;
  status?: number;
}

const STATUS_MESSAGES: Record<number, string> = {
  408: '请求超时，请稍后重试',
  413: '上传内容过大，请压缩后重试',
  422: '数据校验失败，请检查输入',
  429: '操作过于频繁，请稍后重试',
  500: '服务异常，请稍后重试',
  502: '服务暂时不可用，请稍后重试',
  503: '数据库服务繁忙，已为你保留内容，请稍后点重试',
  504: 'AI 服务商响应超时，可换备选模型重试',
};

function isNetworkError(err: AxiosLikeError): boolean {
  if (err.code === 'ECONNABORTED') return true;
  if (err.message?.toLowerCase().includes('timeout')) return true;
  if (err.message?.toLowerCase().includes('network error')) return true;
  if (err.request && !err.response) return true;
  return false;
}

/**
 * 从任意错误对象中提取用户可读的错误信息、traceId 和 HTTP 状态码。
 *
 * 规则：
 * - 400 / 409 / 403 / 404：直接用后端返回的 error.message
 * - 503：「数据库服务繁忙，已为你保留内容，请稍后点重试」
 * - 504：「AI 服务商响应超时，可换备选模型重试」
 * - 其他 5xx：「服务异常，请稍后重试」
 * - 网络错误（无 response）：「网络连接失败，请检查网络后重试」
 */
export function extractErrorMessage(
  error: unknown,
  fallback = '操作失败，请稍后重试',
): ExtractedError {
  if (typeof error !== 'object' || error === null) {
    return { message: fallback };
  }

  const err = error as AxiosLikeError;
  const status = err.response?.status;
  const body = err.response?.data;
  const detail = body?.error;
  const traceId = detail?.traceId;

  // 后端返回的业务错误信息优先（400/403/404/409 等直接用后端 message）
  if (typeof detail?.message === 'string' && detail.message.trim()) {
    return { message: detail.message, traceId, status };
  }

  // 第一条字段校验错误
  for (const messages of Object.values(detail?.fieldErrors ?? {})) {
    const first = Array.isArray(messages)
      ? messages.find(
          (m: string | undefined): m is string =>
            typeof m === 'string' && m.trim().length > 0,
        )
      : undefined;
    if (first) return { message: first, traceId, status };
  }

  // 按状态码映射
  if (status !== undefined) {
    const statusMsg = STATUS_MESSAGES[status];
    if (statusMsg) return { message: statusMsg, traceId, status };

    // 其他 5xx 统一兜底
    if (status >= 500 && status < 600) {
      return { message: '服务异常，请稍后重试', traceId, status };
    }
  }

  // 网络错误
  if (isNetworkError(err)) {
    return { message: '网络连接失败，请检查网络后重试', status };
  }

  return { message: fallback, traceId, status };
}

/**
 * 统一用 sonner toast.error 展示错误信息。
 * traceId 以描述形式显示，便于复制排查。
 */
export function toastError(error: unknown, fallback?: string): void {
  const { message, traceId } = extractErrorMessage(error, fallback);
  if (traceId) {
    toast.error(message, {
      description: `traceId: ${traceId}（可复制用于排查）`,
    });
  } else {
    toast.error(message);
  }
}
