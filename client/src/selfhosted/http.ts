import axios from 'axios';

/**
 * 自托管 HTTP 客户端：替代 @lark-apaas/client-toolkit 的 getAxiosForBackend。
 * 原实现会加载 slardar 埋点与 observable-web（首屏额外 ~100KB + 外部请求上报），
 * 这里只保留同源 baseURL 与登录失效跳转。
 */

let axiosInstance: ReturnType<typeof axios.create> | null = null;

export function getAxiosForBackend() {
  if (!axiosInstance) {
    axiosInstance = axios.create({ baseURL: '/' });
    axiosInstance.interceptors.response.use(null, (err) => {
      const url = err?.response?.headers?.['x-login-url'];
      if (url) {
        window.location.href = url;
      }
      return Promise.reject(err);
    });
  }
  return axiosInstance;
}

export const axiosForBackend = getAxiosForBackend();
export default axiosForBackend;