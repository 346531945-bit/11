import React from 'react';
import { Check, Eye } from 'lucide-react';
import { resolveAppUrl } from '@lark-apaas/client-toolkit/utils/resolveAppUrl';
import type { ProductImageTemplateDef } from '@shared/api.interface';
import { Image } from '@client/src/components/ui/image';
import { Button } from '@client/src/components/ui/button';

export interface TemplateCardProps {
  template: ProductImageTemplateDef;
  selected: boolean;
  onToggle: (id: string) => void;
  onPreview?: (template: ProductImageTemplateDef) => void;
}

const TemplateCard: React.FC<TemplateCardProps> = ({
  template,
  selected,
  onToggle,
  onPreview,
}) => {
  const handleCardClick = (e: React.MouseEvent) => {
    // 避免点击预览按钮时触发选中
    const target = e.target as HTMLElement;
    if (target.closest('[data-preview-btn]')) return;
    onToggle(template.id);
  };

  return (
    <div
      onClick={handleCardClick}
      className={`relative rounded-2xl border bg-card shadow-sm cursor-pointer transition-all duration-200 flex flex-col overflow-hidden ${
        selected
          ? 'ring-2 ring-primary border-primary opacity-100'
          : 'border-border opacity-80 hover:opacity-100 hover:border-foreground/30'
      }`}
      role="button"
      aria-pressed={selected}
      aria-label={`模板 ${template.name}，${selected ? '已选中' : '未选中'}`}
    >
      {/* 左上角选中角标 */}
      <div
        className={`absolute top-3 left-3 z-10 w-6 h-6 rounded-full flex items-center justify-center transition-all ${
          selected
            ? 'bg-primary text-primary-foreground'
            : 'bg-white/80 border border-border text-transparent'
        }`}
      >
        <Check className="w-4 h-4" />
      </div>

      {/* 预览按钮 */}
      {onPreview && (
        <Button
          size="sm"
          variant="secondary"
          className="absolute top-3 right-3 z-10 h-7 px-2 gap-1 text-xs"
          data-preview-btn
          onClick={(e) => {
            e.stopPropagation();
            onPreview(template);
          }}
          aria-label={`预览模板 ${template.name}`}
        >
          <Eye className="w-3.5 h-3.5" />
          预览
        </Button>
      )}

      {/* SVG 样图缩略区 —— 9:16 */}
      <div className="relative w-full aspect-[9/16] bg-white border-b border-border overflow-hidden">
        {template.sampleImageUrl ? (
          <Image
            src={resolveAppUrl(template.sampleImageUrl)}
            alt={template.name}
            className="w-full h-full object-contain"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground text-xs">
            暂无样图
          </div>
        )}
      </div>

      {/* 信息区 */}
      <div className="p-3 flex flex-col gap-2 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-base font-medium truncate">
            {template.name}
          </span>
          <span className="text-xs bg-secondary rounded-full px-2 py-0.5 flex-shrink-0 text-secondary-foreground">
            {template.purpose || template.layoutType || '版式'}
          </span>
        </div>

        {/* 卖点列表 */}
        {template.sellingPoints && template.sellingPoints.length > 0 && (
          <div className="space-y-1">
            {template.sellingPoints.slice(0, 3).map((sp, idx) => (
              <div
                key={idx}
                className="text-xs text-muted-foreground flex items-start gap-1.5"
              >
                <span className="text-primary flex-shrink-0 mt-0.5">•</span>
                <span className="truncate">{sp.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default TemplateCard;
