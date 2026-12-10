import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { productImageSets as api } from '@client/src/api';
import type { ProductImageTemplateDef } from '@shared/api.interface';
import TemplateCard from './TemplateCard';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { Button } from '@client/src/components/ui/button';
import { AlertTriangle } from 'lucide-react';

export interface TemplateSelectorProps {
  productCode: string;
  selectedIds: string[];
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClear: () => void;
  onPreview?: (template: ProductImageTemplateDef) => void;
}

const TemplateSelector: React.FC<TemplateSelectorProps> = ({
  productCode,
  selectedIds,
  onToggle,
  onSelectAll,
  onClear,
  onPreview,
}) => {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['productImageTemplates', productCode],
    queryFn: () => api.getTemplatesByProduct(productCode),
    enabled: !!productCode,
  });

  const templates: ProductImageTemplateDef[] = data?.templates ?? [];
  const categoryLabel = data?.categoryLabel || '通用版式';
  const isGeneric = data?.isGeneric ?? false;

  // 骨架屏
  const renderSkeleton = () => (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-border overflow-hidden">
          <Skeleton className="aspect-[9/16] w-full" />
          <div className="p-3 space-y-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* 顶部工具条 */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium">
            {categoryLabel} · 共 {templates.length || 5} 张
          </span>
          {isGeneric && (
            <span className="inline-flex items-center gap-1 text-xs bg-amber-100 text-amber-800 rounded-full px-2 py-0.5">
              <AlertTriangle className="w-3 h-3" />
              通用版式
            </span>
          )}
          <span className="text-xs text-muted-foreground">
            已选 {selectedIds.length} 张
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onSelectAll}
            disabled={isLoading || templates.length === 0}
          >
            全选
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClear}
            disabled={isLoading || selectedIds.length === 0}
          >
            清空
          </Button>
        </div>
      </div>

      {/* 模板卡片网格 */}
      {isLoading ? (
        renderSkeleton()
      ) : isError ? (
        <div className="text-center py-12 text-muted-foreground text-sm border border-dashed border-border rounded-xl">
          模板加载失败，请稍后重试
        </div>
      ) : templates.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground text-sm border border-dashed border-border rounded-xl">
          暂无可用模板
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {templates.map((tpl) => (
            <TemplateCard
              key={tpl.id}
              template={tpl}
              selected={selectedIds.includes(tpl.id)}
              onToggle={onToggle}
              onPreview={onPreview}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default TemplateSelector;
