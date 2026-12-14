import path from 'path';
import { defineConfig } from '@lark-apaas/coding-preset-vite-react';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'client/src'),
      // 自托管替代：绕开原 AppContainer 拉起的 slardar / performance / collect 等外部埋点
      '@lark-apaas/client-toolkit/components/AppContainer': path.resolve(
        __dirname,
        'client/src/selfhosted/AppContainer.tsx',
      ),
    },
  },
  build: {
    sourcemap: false,
  },
});
