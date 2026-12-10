/**
 * 从接口错误中取出给用户看的文案（catch、toast.error、页面错误态统一用它）。
 *
 * 后端异常结构：{ error: { code, message, fieldErrors?: { 字段: ['错误'] } } }，顶层没有 message。
 * 读取顺序：error.response.data.error.message → 第一条 fieldErrors 文案 → 调用方兜底文案。
 * 不读 axios 的 error.message（它是 "Request failed with status code 400" 这类英文）。
 */
interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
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

const HTTP_STATUS_MESSAGES: Record<number, string> = {
  400: '请求参数错误，请检查输入内容',
  401: '登录已过期，请刷新页面或重新登录',
  403: '没有操作权限，请联系管理员',
  404: '资源不存在或已被删除',
  408: '请求超时，请稍后重试',
  409: '数据冲突，该记录可能已存在或状态已变更',
  413: '上传内容过大，请压缩后重试',
  422: '数据校验失败，请检查输入',
  429: '操作过于频繁，请稍后再试',
  500: '服务器内部错误，请稍后重试',
  502: '服务暂时不可用，请稍后重试',
  503: '服务维护中，请稍后再试',
  504: '服务器响应超时，请稍后重试',
};

function isNetworkError(err: AxiosLikeError): boolean {
  if (err.code === 'ECONNABORTED') return true;
  if (err.message?.toLowerCase().includes('timeout')) return true;
  if (err.message?.toLowerCase().includes('network error')) return true;
  if (err.request && !err.response) return true;
  return false;
}

export function getApiErrorMessage(
  error: unknown,
  fallback = '操作失败，请稍后重试',
): string {
  if (typeof error !== 'object' || error === null) return fallback;
  const err = error as AxiosLikeError;
  const body = err.response?.data;
  const detail = body?.error;

  if (typeof detail?.message === 'string' && detail.message.trim()) {
    return detail.message;
  }

  for (const messages of Object.values(detail?.fieldErrors ?? {})) {
    const first = Array.isArray(messages)
      ? messages.find((m) => typeof m === 'string' && m.trim())
      : undefined;
    if (first) return first;
  }

  if (err.response?.status) {
    const statusMsg = HTTP_STATUS_MESSAGES[err.response.status];
    if (statusMsg) return statusMsg;
  }

  if (isNetworkError(err)) {
    return '网络连接失败，请检查网络后重试';
  }

  return fallback;
}
