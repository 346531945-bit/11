import React, { useState, useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import { resolveAppUrl } from '@lark-apaas/client-toolkit/utils/resolveAppUrl';
import { Sparkles, Loader2, RefreshCw } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@client/src/components/ui/sheet';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Image } from '@client/src/components/ui/image';
import { productImageSets as api } from '@client/src/api';
import { MARKET_LABELS, MARKETS } from '@shared/api.interface';
import type {
  ProductImageTemplateDef,
  TemplatePreviewResponse,
} from '@shared/api.interface';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';

export interface TemplatePreviewDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template: ProductImageTemplateDef | null;
  defaultProductCode?: string;
  defaultMarket?: string;
  defaultCharacterId?: string;
}

const TemplatePreviewDrawer: React.FC<TemplatePreviewDrawerProps> = ({
  open,
  onOpenChange,
  template,
  defaultProductCode = '',
  defaultMarket = 'vn',
  defaultCharacterId = '',
}) => {
  const [productCode, setProductCode] = useState<string>(defaultProductCode);
  const [market, setMarket] = useState<string>(defaultMarket);
  const [characterId, setCharacterId] = useState<string>(defaultCharacterId);

  // 打开时同步默认值
  useEffect(() => {
    if (open) {
      setProductCode(defaultProductCode);
      setMarket(defaultMarket);
      setCharacterId(defaultCharacterId);
    }
  }, [open, defaultProductCode, defaultMarket, defaultCharacterId]);

  const previewMutation = useMutation({
    mutationFn: (params: {
      productCode: string;
      templateId: string;
      market?: string;
      characterId?: string;
    }) => api.previewTemplate(params),
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '预览生成失败'));
      logger.error('模板预览失败', error);
    },
    retry: false,
  });

  const previewResult: TemplatePreviewResponse | null = previewMutation.data ?? null;

  const handlePreview = () => {
    if (!template) return;
    if (!productCode.trim()) {
      toast.error('请输入产品编号');
      return;
    }
    previewMutation.mutate({
      productCode: productCode.trim(),
      templateId: template.id,
      market: market || undefined,
      characterId: characterId || undefined,
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[90vw] sm:max-w-[800px] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>模板预览</SheetTitle>
          <SheetDescription>
            输入产品信息，实时查看 prompt 渲染效果
          </SheetDescription>
        </SheetHeader>

        {template && (
          <div className="mt-6 space-y-6">
            {/* 参数输入区 */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">
                  产品编号
                </label>
                <Input
                  value={productCode}
                  onChange={(e) => setProductCode(e.target.value)}
                  placeholder="输入产品编号"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">
                  市场
                </label>
                <Select value={market} onValueChange={setMarket}>
                  <SelectTrigger>
                    <SelectValue placeholder="选择市场" />
                  </SelectTrigger>
                  <SelectContent>
                    {MARKETS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {MARKET_LABELS[m]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">
                  人物ID（可选）
                </label>
                <Input
                  value={characterId}
                  onChange={(e) => setCharacterId(e.target.value)}
                  placeholder="character id"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                onClick={handlePreview}
                disabled={previewMutation.isPending || !productCode.trim()}
              >
                {previewMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    生成中...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    生成预览
                  </>
                )}
              </Button>
            </div>

            {/* 主内容：左图右信息 */}
            <div className="flex flex-col md:flex-row gap-6">
              {/* 左侧 SVG 大图 */}
              <div className="w-full md:w-1/2">
                <div className="aspect-[9/16] w-full rounded-xl border border-border bg-white overflow-hidden">
                  {template.sampleImageUrl ? (
                    <Image
                      src={resolveAppUrl(template.sampleImageUrl)}
                      alt={template.name}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-muted-foreground text-sm">
                      暂无样图
                    </div>
                  )}
                </div>
                <div className="mt-3">
                  <h3 className="font-medium text-base">{template.name}</h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    {template.purpose || template.layoutType} · 比例 {template.aspectRatio}
                  </p>
                </div>
              </div>

              {/* 右侧信息 */}
              <div className="flex-1 space-y-4">
                {/* Prompt 渲染结果 */}
                <div className="rounded-xl border border-border p-4 bg-card">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium">渲染 Prompt</span>
                    {previewResult && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handlePreview}
                        className="h-7 px-2 gap-1 text-xs"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        刷新
                      </Button>
                    )}
                  </div>
                  {previewMutation.isPending ? (
                    <div className="space-y-2">
                      <div className="h-3 w-full bg-secondary rounded animate-pulse" />
                      <div className="h-3 w-5/6 bg-secondary rounded animate-pulse" />
                      <div className="h-3 w-4/6 bg-secondary rounded animate-pulse" />
                    </div>
                  ) : previewResult ? (
                    <div className="space-y-3">
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">正向 Prompt</p>
                        <p className="text-xs leading-relaxed text-foreground bg-muted/50 rounded-md p-2 max-h-32 overflow-y-auto">
                          {previewResult.prompt}
                        </p>
                      </div>
                      {previewResult.negativePrompt && (
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">负向词</p>
                          <p className="text-xs leading-relaxed text-destructive/80 bg-muted/50 rounded-md p-2 max-h-24 overflow-y-auto">
                            {previewResult.negativePrompt}
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      点击「生成预览」查看渲染结果
                    </p>
                  )}
                </div>

                {/* 版式区域列表 */}
                <div className="rounded-xl border border-border p-4 bg-card">
                  <span className="text-sm font-medium">版式区域</span>
                  <div className="mt-2 space-y-1.5">
                    {template.layoutRegions?.length ? (
                      template.layoutRegions.map((region, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between text-xs py-1 border-b border-border/50 last:border-0"
                        >
                          <span className="font-medium">{region.name}</span>
                          <span className="text-muted-foreground">
                            {region.type} · {region.contentHint}
                          </span>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-muted-foreground">暂未配置区域</p>
                    )}
                  </div>
                </div>

                {/* 文字区列表 */}
                <div className="rounded-xl border border-border p-4 bg-card">
                  <span className="text-sm font-medium">文字区</span>
                  <div className="mt-2 space-y-1.5">
                    {template.textZones?.length ? (
                      template.textZones.map((zone, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between text-xs py-1 border-b border-border/50 last:border-0"
                        >
                          <span className="font-medium">{zone.name}</span>
                          <span className="text-muted-foreground">
                            最多 {zone.maxChars} 字 · {zone.align}
                          </span>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-muted-foreground">暂未配置文字区</p>
                    )}
                  </div>
                </div>

                {/* 卖点列表 */}
                <div className="rounded-xl border border-border p-4 bg-card">
                  <span className="text-sm font-medium">卖点标签</span>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {template.sellingPoints?.length ? (
                      template.sellingPoints.map((sp, idx) => (
                        <span
                          key={idx}
                          className="text-xs bg-secondary rounded-full px-2 py-0.5 text-secondary-foreground"
                        >
                          {sp.label}
                        </span>
                      ))
                    ) : (
                      <p className="text-xs text-muted-foreground">暂未配置卖点</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};

export default TemplatePreviewDrawer;
