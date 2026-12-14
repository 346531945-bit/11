import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './auth';

/**
 * 自托管 AppContainer：替代 @lark-apaas/client-toolkit 的 AppContainer。
 * 原实现会拉起 slardar 埋点、performance.iife、collect.js、miaoda-inspector，
 * 并请求 mon.zijieapi.com / feishucdn，国内网络下拖慢首屏 1 秒以上。
 * 这里只保留 QueryClient + 权限上下文，权限接口走本地兼容层。
 */

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

interface AppContainerProps {
  children: React.ReactNode;
  enableAuth?: boolean;
  disableToaster?: boolean;
  defaultTheme?: string;
}

const AppContainer: React.FC<AppContainerProps> = ({ children }) => {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
};

export default AppContainer;
export { AppContainer };