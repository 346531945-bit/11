import path from 'path';
import { defineConfig } from '@lark-apaas/coding-preset-vite-react';

const src = (p: string) => path.resolve(__dirname, p);

export default defineConfig({
  resolve: {
    // 用正则做精确匹配，避免 @lark-apaas/client-toolkit/lib/xxx 这类子路径被前缀改写
    alias: [
      { find: '@', replacement: src('client/src') },
      { find: /^@lark-apaas\/client-toolkit$/, replacement: src('client/src/selfhosted/toolkit.ts') },
      {
        find: /^@lark-apaas\/client-toolkit\/components\/AppContainer$/,
        replacement: src('client/src/selfhosted/AppContainer.tsx'),
      },
      {
        find: /^@lark-apaas\/client-toolkit\/utils\/getAxiosForBackend$/,
        replacement: src('client/src/selfhosted/http.ts'),
      },
      {
        find: /^@lark-apaas\/client-toolkit\/auth$/,
        replacement: src('client/src/selfhosted/auth.tsx'),
      },
      {
        find: /^@lark-apaas\/client-toolkit\/logger$/,
        replacement: src('client/src/selfhosted/logger.ts'),
      },
    ],
  },
  build: {
    sourcemap: false,
  },
});
