import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@client/src/components/ui/button';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
  EmptyMedia,
} from '@client/src/components/ui/empty';
import { getApiErrorMessage } from '@client/src/lib/api-error';

interface QueryErrorStateProps {
  error: unknown;
  onRetry?: () => void;
  title?: string;
  description?: string;
  compact?: boolean;
}

/**
 * 接口查询失败的友好错误态。
 * - 默认模式：用 Empty 容器居中展示（用于整页/大区块）
 * - compact 模式：行内小尺寸（用于小组件/行内嵌入）
 */
const QueryErrorState: React.FC<QueryErrorStateProps> = ({
  error,
  onRetry,
  title = '加载失败',
  description,
  compact = false,
}) => {
  const desc = description ?? getApiErrorMessage(error, '请检查网络连接后重试');

  if (compact) {
    return (
      <div
        data-slot="query-error-state"
        className="flex items-center gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm"
      >
        <AlertCircle
          className="h-4 w-4 shrink-0 text-destructive"
          aria-hidden="true"
        />
        <span className="flex-1 text-destructive/90">{desc}</span>
        {onRetry && (
          <Button
            size="sm"
            variant="ghost"
            onClick={onRetry}
            className="h-7 gap-1 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            重试
          </Button>
        )}
      </div>
    );
  }

  return (
    <Empty data-slot="query-error-state" className="min-h-[400px]">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <AlertCircle className="size-6 text-destructive" />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{desc}</EmptyDescription>
      </EmptyHeader>
      {onRetry && (
        <EmptyContent>
          <Button onClick={onRetry}>
            <RefreshCw className="mr-2 size-4" />
            点击重试
          </Button>
        </EmptyContent>
      )}
    </Empty>
  );
};

export { QueryErrorState };
