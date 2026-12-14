import { toast } from 'sonner';

/**
 * 自托管替代 @lark-apaas/client-toolkit 桶导出。
 * 原桶导出会把 AppContainer / runtime / slardar / observable 一并打进首屏，
 * 这里只提供页面实际用到的 showConfirm（sonner 确认条 + Promise）。
 */

export function showConfirm(message: string, options?: { title?: string }): Promise<boolean> {
  return new Promise((resolve) => {
    const settle = (value: boolean) => resolve(value);
    const id = toast(message, {
      description: options?.title ?? '此操作不可撤销',
      duration: 8000,
      action: {
        label: '确认',
        onClick: () => {
          toast.dismiss(id);
          settle(true);
        },
      },
      cancel: {
        label: '取消',
        onClick: () => {
          toast.dismiss(id);
          settle(false);
        },
      },
      onDismiss: () => settle(false),
      onAutoClose: () => settle(false),
    });
  });
}

export { toast };
