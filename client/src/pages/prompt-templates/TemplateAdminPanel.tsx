import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { resolveAppUrl } from '@lark-apaas/client-toolkit/utils/resolveAppUrl';
import { ImageOff, Edit3 } from 'lucide-react';

import {
  Card,
  CardContent,
  CardFooter,
} from '@client/src/components/ui/card';
import { Button } from '@client/src/components/ui/button';
import { Badge } from '@client/src/components/ui/badge';
import { Switch } from '@client/src/components/ui/switch';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@client/src/components/ui/tabs';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import {
  getAdminTemplates,
  updateTemplateDef,
} from '@client/src/api/product-image-sets';
import type { ProductImageTemplateDef } from '@shared/api.interface';
import TemplateEditDrawer from './TemplateEditDrawer';
import { Image } from '@client/src/components/ui/image';

const CATEGORIES = [
  { key: 'general', label: '通用' },
  { key: 'slimming_top', label: '塑身衣' },
  { key: 'slimming_pants', label: '塑身裤' },
  { key: 'waist_trainer', label: '收腹带' },
  { key: 'tummy_tucker', label: '收腹内裤' },
] as const;

const TemplateAdminPanel: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedCategory, setSelectedCategory] = useState<string>(CATEGORIES[0].key);
  const [editingTemplate, setEditingTemplate] = useState<ProductImageTemplateDef | null>(null);

  const { data: templateGroup, isLoading } = useQuery({
    queryKey: ['admin-templates', selectedCategory],
    queryFn: () => getAdminTemplates(selectedCategory),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isEnabled }: { id: string; isEnabled: boolean }) =>
      updateTemplateDef(id, { isEnabled }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-templates', selectedCategory] });
      toast.success('已更新启用状态');
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
      logger.error('更新模板状态失败', err);
    },
    retry: false,
  });

  const handleToggleEnabled = (tpl: ProductImageTemplateDef) => {
    toggleMutation.mutate({ id: tpl.id, isEnabled: !tpl.isEnabled });
  };

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-semibold tracking-tight mb-1">套图模板管理</h2>
        <p className="text-sm text-muted-foreground">
          管理 5 张创意图的版式模板、Prompt 与卖点配置
        </p>
      </div>

      <Tabs value={selectedCategory} onValueChange={setSelectedCategory} className="mb-6">
        <TabsList>
          {CATEGORIES.map((cat) => (
            <TabsTrigger key={cat.key} value={cat.key}>
              {cat.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {CATEGORIES.map((cat) => (
          <TabsContent key={cat.key} value={cat.key}>
            {isLoading ? (
              <TemplateGridSkeleton />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" data-ai-section-type="card-list">
                {templateGroup?.templates.map((tpl: ProductImageTemplateDef) => (
                  <TemplateCard
                    key={tpl.id}
                    template={tpl}
                    onToggle={() => handleToggleEnabled(tpl)}
                    onEdit={() => setEditingTemplate(tpl)}
                  />
                ))}
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>

      <TemplateEditDrawer
        template={editingTemplate}
        onClose={() => setEditingTemplate(null)}
      />
    </div>
  );
};

interface TemplateCardProps {
  template: ProductImageTemplateDef;
  onToggle: () => void;
  onEdit: () => void;
}

const TemplateCard: React.FC<TemplateCardProps> = ({ template, onToggle, onEdit }) => {
  const [imgError, setImgError] = useState(false);
  const hasSample = template.sampleImageUrl && !imgError;

  return (
    <Card className="overflow-hidden flex flex-col hover:shadow-md transition-shadow">
      {/* 缩略图区：9:16 比例 */}
      <div className="relative w-full bg-surface flex items-center justify-center overflow-hidden" style={{ aspectRatio: '9/16' }}>
        {hasSample ? (
          <Image
            src={resolveAppUrl(template.sampleImageUrl)}
            alt={template.name}
            className="w-full h-full object-contain"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <ImageOff className="w-8 h-8 opacity-40" />
            <span className="text-xs">无样图</span>
          </div>
        )}
        {!template.isEnabled && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
            <Badge variant="outline" className="bg-white/90">已禁用</Badge>
          </div>
        )}
      </div>

      <CardContent className="pt-4 flex-1">
        <div className="flex items-start justify-between mb-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-medium truncate">{template.name}</h3>
            <p className="text-xs text-muted-foreground font-mono truncate mt-0.5">
              {template.templateKey}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mb-3">
          <Badge variant="secondary">{template.layoutType}</Badge>
          <Badge variant="outline">v{template.version}</Badge>
        </div>

        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>排序: {template.sortOrder}</span>
          <span>{template.designPrincipleRefs?.length ?? 0} 条原则</span>
        </div>
      </CardContent>

      <CardFooter className="flex items-center justify-between pt-0 border-t border-border mt-2 py-3">
        <div className="flex items-center gap-2">
          <Switch
            checked={template.isEnabled}
            onCheckedChange={onToggle}
            aria-label={`启用${template.name}模板`}
          />
          <span className="text-xs text-muted-foreground">
            {template.isEnabled ? '已启用' : '已禁用'}
          </span>
        </div>
        <Button variant="secondary" size="sm" onClick={onEdit}>
          <Edit3 className="w-4 h-4 mr-1" />
          编辑
        </Button>
      </CardFooter>
    </Card>
  );
};

const TemplateGridSkeleton: React.FC = () => (
  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
    {Array.from({ length: 5 }).map((_, i) => (
      <Card key={i} className="overflow-hidden">
        <Skeleton className="w-full" style={{ aspectRatio: '9/16' }} />
        <div className="p-4 space-y-2">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <div className="flex gap-2 pt-2">
            <Skeleton className="h-5 w-16 rounded-full" />
            <Skeleton className="h-5 w-12 rounded-full" />
          </div>
        </div>
      </Card>
    ))}
  </div>
);

export default TemplateAdminPanel;
