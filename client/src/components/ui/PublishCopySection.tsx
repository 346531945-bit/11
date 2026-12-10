import React, { useState } from 'react';
import { Copy, Check, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@client/src/components/ui/button';
import { Badge } from '@client/src/components/ui/badge';
import { Skeleton } from '@client/src/components/ui/skeleton';

export interface PublishCopyData {
  publishTitle?: string;
  publishCaption?: string;
  publishHashtags?: string[];
  publishGenStatus?: 'idle' | 'generating' | 'success' | 'failed';
  publishGenError?: string;
}

export interface PublishCopySectionProps {
  data: PublishCopyData;
  onGenerate: () => void;
  generating?: boolean;
  title?: string;
  emptyHint?: string;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
}

const STATUS_LABEL: Record<string, string> = {
  idle: '待生成',
  generating: '生成中',
  success: '已生成',
  failed: '生成失败',
};

const STATUS_VARIANT: Record<string, 'muted' | 'info' | 'success' | 'destructive'> = {
  idle: 'muted',
  generating: 'info',
  success: 'success',
  failed: 'destructive',
};

function useCopy(): (text: string, label?: string) => void {
  return (text: string, label = '内容') => {
    if (!text) {
      toast.error('无内容可复制');
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => {
        toast.success(`${label}已复制`);
      })
      .catch(() => {
        toast.error('复制失败，请手动选择复制');
      });
  };
}

function CopyButton({
  text,
  label,
  disabled,
}: {
  text: string;
  label: string;
  disabled?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const copy = useCopy();

  const handleClick = () => {
    if (disabled || copied) return;
    copy(text, label);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleClick}
      disabled={disabled || !text}
      aria-label={`复制${label}`}
    >
      {copied ? (
        <>
          <Check className="w-3.5 h-3.5" />
          已复制
        </>
      ) : (
        <>
          <Copy className="w-3.5 h-3.5" />
          复制
        </>
      )}
    </Button>
  );
}

const PublishCopySection: React.FC<PublishCopySectionProps> = ({
  data,
  onGenerate,
  generating = false,
  title = '发布素材',
  emptyHint = '尚未生成发布素材',
  loading = false,
  error,
  onRetry,
}) => {
  const status = generating ? 'generating' : data.publishGenStatus || 'idle';
  const hasContent =
    !!data.publishTitle ||
    !!data.publishCaption ||
    (data.publishHashtags && data.publishHashtags.length > 0);

  const hashtagsText = (data.publishHashtags || [])
    .map((t) => (t.startsWith('#') ? t : `#${t}`))
    .join(' ');

  return (
    <div className="bg-card border border-border rounded-2xl p-6 shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap mb-5">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="text-xl font-semibold tracking-tight">{title}</h3>
          <Badge variant={STATUS_VARIANT[status] || 'muted'}>
            {STATUS_LABEL[status] || '待生成'}
          </Badge>
        </div>
        <Button
          onClick={onGenerate}
          disabled={generating}
          size="sm"
        >
          {generating ? (
            <>
              <Sparkles className="w-3.5 h-3.5 animate-pulse" />
              生成中...
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              {hasContent ? '重新生成' : '生成发布素材'}
            </>
          )}
        </Button>
      </div>

      {/* Loading */}
      {loading && (
        <div className="space-y-4">
          <div>
            <Skeleton className="h-4 w-20 mb-2" />
            <Skeleton className="h-9 w-full rounded-md" />
          </div>
          <div>
            <Skeleton className="h-4 w-20 mb-2" />
            <Skeleton className="h-24 w-full rounded-md" />
          </div>
          <div>
            <Skeleton className="h-4 w-24 mb-2" />
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-6 w-20 rounded-full" />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <div className="p-4 rounded-md border border-destructive/30 bg-destructive/10 text-destructive text-sm">
          <div className="font-medium mb-1">加载失败</div>
          <div className="text-xs mb-2">{error}</div>
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              重试
            </Button>
          )}
        </div>
      )}

      {/* Empty */}
      {!loading && !error && !hasContent && status !== 'generating' && status !== 'failed' && (
        <div className="py-8 text-center border border-dashed border-border rounded-md bg-muted/20">
          <div className="text-sm text-muted-foreground mb-3">{emptyHint}</div>
          <Button variant="outline" size="sm" onClick={onGenerate} disabled={generating}>
            <Sparkles className="w-3.5 h-3.5" />
            生成发布素材
          </Button>
        </div>
      )}

      {/* Failed */}
      {!loading && !error && status === 'failed' && (
        <div className="py-6 px-4 rounded-md border border-destructive/30 bg-destructive/10 text-destructive text-sm">
          <div className="font-medium mb-1">生成失败</div>
          <div className="text-xs mb-3">
            {data.publishGenError || '未知错误，请重试'}
          </div>
          <Button variant="outline" size="sm" onClick={onGenerate} disabled={generating}>
            <Sparkles className="w-3.5 h-3.5" />
            重新生成
          </Button>
        </div>
      )}

      {/* Content */}
      {!loading && !error && hasContent && (
        <div className="space-y-5">
          {/* 发布标题 */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-medium text-foreground">发布标题</div>
              <CopyButton text={data.publishTitle || ''} label="发布标题" />
            </div>
            <div className="bg-muted/30 border border-border rounded-md px-4 py-3 text-sm text-foreground break-words">
              {data.publishTitle || <span className="text-muted-foreground italic">—</span>}
            </div>
          </div>

          {/* 发布文案 */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-medium text-foreground">发布文案</div>
              <CopyButton text={data.publishCaption || ''} label="发布文案" />
            </div>
            <div className="bg-muted/30 border border-border rounded-md px-4 py-3 text-sm text-foreground whitespace-pre-wrap break-words min-h-[80px] leading-relaxed">
              {data.publishCaption || <span className="text-muted-foreground italic">—</span>}
            </div>
          </div>

          {/* 话题标签 */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-medium text-foreground">
                话题标签
                {data.publishHashtags && data.publishHashtags.length > 0 && (
                  <span className="text-xs text-muted-foreground ml-2 font-normal">
                    共 {data.publishHashtags.length} 个
                  </span>
                )}
              </div>
              <CopyButton text={hashtagsText} label="话题标签" />
            </div>
            <div className="bg-muted/30 border border-border rounded-md px-4 py-3 min-h-[52px]">
              {(data.publishHashtags && data.publishHashtags.length > 0) ? (
                <div className="flex flex-wrap gap-2">
                  {data.publishHashtags.map((tag: string, i: number) => (
                    <Badge
                      key={i}
                      variant="secondary"
                      className="rounded-full font-mono text-xs"
                    >
                      {tag.startsWith('#') ? tag : `#${tag}`}
                    </Badge>
                  ))}
                </div>
              ) : (
                <span className="text-sm text-muted-foreground italic">暂无标签</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Generating but no content yet */}
      {!loading && !error && !hasContent && status === 'generating' && (
        <div className="py-8 text-center border border-dashed border-border rounded-md bg-muted/20">
          <Sparkles className="w-6 h-6 text-primary mx-auto mb-2 animate-pulse" />
          <div className="text-sm text-muted-foreground">正在生成发布素材，请稍候...</div>
        </div>
      )}
    </div>
  );
};

export default PublishCopySection;
