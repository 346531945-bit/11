import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import { Button } from '@client/src/components/ui/button';
import { Badge } from '@client/src/components/ui/badge';
import { Switch } from '@client/src/components/ui/switch';
import { Textarea } from '@client/src/components/ui/textarea';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@client/src/components/ui/dialog';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@client/src/components/ui/tabs';
import { toast } from 'sonner';
import {
  Sparkles,
  RefreshCw,
  Edit3,
  Eye,
  ChevronDown,
  ChevronUp,
  Tag,
} from 'lucide-react';
import {
  type PromptTemplate,
  listTemplates,
  updateTemplate,
  createTemplate,
  resetTemplate,
  previewTemplate,
} from '@client/src/api/prompt-templates';
import { getAllCategories } from '@client/src/api/categories';
import type { Category } from '@shared/api.interface';
import TemplateAdminPanel from './TemplateAdminPanel';

const SCENE = 'product_image_set';

const TEMPLATE_DEFS = [
  { key: 'main_hero', name: '主图首图', description: '产品主视觉，突出产品全貌与品牌感' },
  { key: 'material_detail', name: '材质细节特写', description: '产品材质、做工、细节放大展示' },
  { key: 'daily_outfit', name: '日常穿搭场景', description: '真实场景中的使用/穿搭效果' },
  { key: 'before_after', name: '前后对比图', description: '使用前后效果对比展示' },
  { key: 'selling_point', name: '卖点功能图', description: '突出核心卖点与产品功能' },
];

const PLACEHOLDERS = [
  { key: '{{productName}}', desc: '产品名称' },
  { key: '{{characterPrefix}}', desc: '人物描述前缀' },
  { key: '{{marketStyle}}', desc: '市场风格描述' },
  { key: '{{description}}', desc: '产品描述' },
  { key: '{{material}}', desc: '材质成分' },
  { key: '{{keyStructure}}', desc: '核心结构' },
  { key: '{{usageScenario}}', desc: '使用场景' },
  { key: '{{beforeAfter}}', desc: '前后对比描述' },
  { key: '{{uniqueSellingPoint}}', desc: '独特卖点' },
  { key: '{{colorVariants}}', desc: '颜色款式' },
];

const DEMO_PRODUCT = {
  productName: '高腰收腹提臀裤',
  characterPrefix: '人物设定：25-30岁越南女性，微胖身材\n\n',
  marketStyle: '越南电商风格，明亮自然',
  description: '高腰设计，收腹提臀，塑形美体',
  material: '75% 锦纶 + 25% 氨纶',
  keyStructure: '高腰+收腹带+提臀杯',
  usageScenario: '日常穿搭、运动健身、产后恢复',
  beforeAfter: '穿前腹部突出，穿后小腹平坦腰线明显',
  uniqueSellingPoint: '无痕不卷边，全天舒适',
  colorVariants: '黑色/肤色/咖色',
};

const GLOBAL_CATEGORY = '__global__';

type TemplateRow = {
  key: string;
  category: string;
  productCode: string | null;
  market: string | null;
  template: PromptTemplate | null;
  source: 'product' | 'category' | 'global' | 'builtin';
  effectiveFrom?: string;
};

const PromptTemplatesPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedCategory, setSelectedCategory] = useState<string>(GLOBAL_CATEGORY);
  const [editingTemplate, setEditingTemplate] = useState<PromptTemplate | null>(null);
  const [editingMeta, setEditingMeta] = useState<{ templateKey: string; category: string; productCode: string | null } | null>(null);
  const [expandedKey, setExpandedKey] = useState<string>('main_hero');

  const { data: categories, isLoading: catsLoading } = useQuery<Category[]>({
    queryKey: ['categories-all'],
    queryFn: () => getAllCategories().then(r => r.items),
  });

  const { data: templates, isLoading } = useQuery({
    queryKey: ['prompt-templates', SCENE],
    queryFn: () => listTemplates({ scene: SCENE }),
  });

  const rowsByKey = useMemo(() => {
    const map = new Map<string, Map<string, PromptTemplate>>();
    templates?.forEach((t) => {
      const catKey = t.category || GLOBAL_CATEGORY;
      if (!map.has(t.templateKey)) map.set(t.templateKey, new Map());
      map.get(t.templateKey)!.set(catKey, t);
    });
    return map;
  }, [templates]);

  const productTemplates = useMemo(() => {
    const byKey = new Map<string, PromptTemplate[]>();
    templates?.forEach((t) => {
      if (t.productCode) {
        const list = byKey.get(t.templateKey) ?? [];
        list.push(t);
        byKey.set(t.templateKey, list);
      }
    });
    return byKey;
  }, [templates]);

  const getRowStatus = (key: string, cat: string) => {
    const tplMap = rowsByKey.get(key);
    const t = tplMap?.get(cat);
    if (!t) return { type: 'fallback', label: cat === GLOBAL_CATEGORY ? '内置模板' : '沿用上级' };
    if (!t.isEnabled) return { type: 'disabled', label: '已禁用' };
    return { type: 'custom', label: `v${t.version}` };
  };

  const handleToggleEnabled = (template: PromptTemplate) => {
    updateMutation.mutate({ id: template.id, dto: { isEnabled: !template.isEnabled } });
  };

  const handleEdit = (key: string, cat: string) => {
    const tplMap = rowsByKey.get(key);
    const t = tplMap?.get(cat);
    if (t) {
      setEditingTemplate(t);
    } else {
      setEditingMeta({ templateKey: key, category: cat === GLOBAL_CATEGORY ? '' : cat, productCode: null });
      setEditingTemplate({
        id: '',
        code: '',
        scene: SCENE,
        templateKey: key,
        name: TEMPLATE_DEFS.find((d) => d.key === key)?.name || key,
        promptTemplate: '',
        isEnabled: true,
        isBuiltin: false,
        version: 1,
        createdAt: '',
        updatedAt: '',
        category: cat === GLOBAL_CATEGORY ? null : cat,
        productCode: null,
        market: null,
      });
    }
  };

  const updateMutation = useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: any }) => updateTemplate(id, dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['prompt-templates', SCENE] });
      toast.success('模板已更新');
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
    },
    retry: false,
  });

  const createMutation = useMutation({
    mutationFn: (dto: any) => createTemplate(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['prompt-templates', SCENE] });
      toast.success('模板已创建');
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
    },
    retry: false,
  });

  const resetMutation = useMutation({
    mutationFn: (id: string) => resetTemplate(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['prompt-templates', SCENE] });
      toast.success('已恢复为内置模板');
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
    },
    retry: false,
  });

  if (isLoading || catsLoading) {
    return (
      <div className="p-6 md:p-8">
        <div className="h-10 w-64 rounded bg-secondary mb-2 animate-pulse" />
        <div className="h-4 w-96 rounded bg-secondary mb-8 animate-pulse" />
        <div className="space-y-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-card border border-border animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8">
      <div className="mb-6">
        <h1 className="text-3xl md:text-4xl font-semibold tracking-tight leading-tight mb-2">
          模板管理
        </h1>
        <p className="text-sm text-muted-foreground">
          管理文案模板与套图模板，文案模板支持按产品 &gt; 类目 &gt; 全局三级回退；套图模板管理 5 张创意图的版式、Prompt 与卖点配置。
        </p>
      </div>

      <Tabs defaultValue="copy" className="w-full">
        <TabsList className="mb-6">
          <TabsTrigger value="copy">文案模板</TabsTrigger>
          <TabsTrigger value="sets">套图模板</TabsTrigger>
        </TabsList>

        <TabsContent value="copy">
          <div className="flex items-center gap-3 mb-6">
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">查看类目</Label>
          <Select value={selectedCategory} onValueChange={setSelectedCategory}>
            <SelectTrigger className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={GLOBAL_CATEGORY}>全局模板（兜底）</SelectItem>
              {categories?.map((c) => (
                <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex-1" />
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary" className="font-mono">产品级</Badge>
          <span>›</span>
          <Badge variant="secondary" className="font-mono">类目级</Badge>
          <span>›</span>
          <Badge variant="secondary" className="font-mono">全局</Badge>
          <span>›</span>
          <Badge variant="outline" className="font-mono">内置</Badge>
        </div>
      </div>

          <div className="space-y-4">
        {TEMPLATE_DEFS.map((def) => {
          const status = getRowStatus(def.key, selectedCategory);
          const expanded = expandedKey === def.key;
          const tplMap = rowsByKey.get(def.key);
          const currentTpl = tplMap?.get(selectedCategory);
          const productTpls = productTemplates.get(def.key) ?? [];

          return (
            <Card key={def.key} className="overflow-hidden">
              <CardHeader className="py-4 cursor-pointer" onClick={() => setExpandedKey(expanded ? '' : def.key)}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-primary/5 flex items-center justify-center">
                      <Sparkles className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <CardTitle className="text-lg">{def.name}</CardTitle>
                      <CardDescription className="text-xs">{def.description}</CardDescription>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge
                      variant={
                        status.type === 'custom'
                          ? 'default'
                          : status.type === 'disabled'
                            ? 'outline'
                            : 'secondary'
                      }
                      className="shrink-0"
                    >
                      {status.label}
                    </Badge>
                    {currentTpl && (
                      <Switch
                        checked={currentTpl.isEnabled}
                        onCheckedChange={() => handleToggleEnabled(currentTpl)}
                        aria-label={`启用${def.name}模板`}
                        onClick={(e) => e.stopPropagation()}
                      />
                    )}
                    {expanded ? (
                      <ChevronUp className="w-5 h-5 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-muted-foreground" />
                    )}
                  </div>
                </div>
              </CardHeader>
              {expanded && (
                <CardContent className="pt-0 pb-4 border-t border-border">
                  <div className="mt-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-medium text-muted-foreground">
                        {selectedCategory === GLOBAL_CATEGORY ? '全局模板' : `${selectedCategory} 类目模板`}
                      </Label>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleEdit(def.key, selectedCategory)}
                        >
                          <Edit3 className="w-4 h-4 mr-1" />
                          {currentTpl ? '编辑' : '自定义'}
                        </Button>
                        {currentTpl && !currentTpl.isBuiltin && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => resetMutation.mutate(currentTpl.id)}
                          >
                            <RefreshCw className="w-4 h-4 mr-1" />
                            恢复默认
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="p-4 rounded-lg bg-muted/50 text-sm font-mono whitespace-pre-wrap text-muted-foreground max-h-40 overflow-y-auto">
                      {currentTpl?.promptTemplate || '（使用上级/内置模板）'}
                    </div>

                    {productTpls.length > 0 && (
                      <div className="mt-4 pt-4 border-t border-border">
                        <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                          <Tag className="w-3 h-3" />
                          产品级自定义覆盖（{productTpls.length}）
                        </Label>
                        <div className="mt-2 space-y-2">
                          {productTpls.map((pt) => (
                            <div key={pt.id} className="flex items-center justify-between p-2 rounded-lg bg-muted/30">
                              <div className="flex items-center gap-2">
                                <code className="text-xs font-mono text-primary">{pt.productCode}</code>
                                <Badge variant="default" className="text-xs">产品级</Badge>
                                {!pt.isEnabled && <Badge variant="outline" className="text-xs">已禁用</Badge>}
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditingMeta({ templateKey: def.key, category: pt.category ?? '', productCode: pt.productCode ?? null });
                                  setEditingTemplate(pt);
                                }}
                              >
                                <Edit3 className="w-3 h-3 mr-1" />
                                编辑
                              </Button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </CardContent>
              )}
            </Card>
            );
          })}
          </div>

          <Card className="mt-8">
            <CardHeader>
              <CardTitle className="text-lg">占位符说明</CardTitle>
              <CardDescription>
                在模板中使用以下占位符，生成时会自动替换为产品对应字段的值
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                {PLACEHOLDERS.map((p) => (
                  <div key={p.key} className="p-3 rounded-lg bg-muted/50">
                    <code className="text-xs font-mono text-primary">{p.key}</code>
                    <p className="text-xs text-muted-foreground mt-1">{p.desc}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <EditDialog
            template={editingTemplate}
            meta={editingMeta}
            categories={categories ?? []}
            onClose={() => {
              setEditingTemplate(null);
              setEditingMeta(null);
            }}
            onSaved={() => {
              setEditingTemplate(null);
              setEditingMeta(null);
              queryClient.invalidateQueries({ queryKey: ['prompt-templates', SCENE] });
            }}
          />
        </TabsContent>

        <TabsContent value="sets">
          <TemplateAdminPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
};

interface EditDialogProps {
  template: PromptTemplate | null;
  meta: { templateKey: string; category: string; productCode: string | null } | null;
  categories: Category[];
  onClose: () => void;
  onSaved: () => void;
}

const EditDialog: React.FC<EditDialogProps> = ({ template, meta, categories, onClose, onSaved }) => {
  const [activeTab, setActiveTab] = useState('edit');
  const [form, setForm] = useState({
    name: '',
    promptTemplate: '',
    negativePrompt: '',
    extraNegative: '',
    isEnabled: true,
    category: '',
    productCode: '',
    market: '',
  });
  const [preview, setPreview] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);

  React.useEffect(() => {
    if (template) {
      setForm({
        name: template.name,
        promptTemplate: template.promptTemplate || '',
        negativePrompt: template.negativePrompt || '',
        extraNegative: template.extraNegative || '',
        isEnabled: template.isEnabled,
        category: template.category ?? '',
        productCode: template.productCode ?? '',
        market: template.market ?? '',
      });
      setActiveTab('edit');
      setPreview('');
    }
  }, [template]);

  const isNew = !template?.id;

  const saveMutation = useMutation({
    mutationFn: () => {
      const dto = { ...form };
      if (dto.category === '') delete dto.category;
      if (dto.productCode === '') delete dto.productCode;
      if (dto.market === '') delete dto.market;
      if (template?.id) {
        return updateTemplate(template.id, dto);
      }
      return createTemplate({
        code: `custom_${meta?.templateKey}_${Date.now()}`,
        scene: SCENE,
        templateKey: meta!.templateKey,
        ...dto,
      });
    },
    onSuccess: () => {
      toast.success('模板已保存');
      onSaved();
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
    },
    retry: false,
  });

  const handlePreview = async () => {
    setPreviewLoading(true);
    try {
      const res = await previewTemplate({
        promptTemplate: form.promptTemplate,
        ...DEMO_PRODUCT,
      });
      setPreview(res.preview);
    } catch (err) {
      logger.error('预览失败', err);
      toast.error(getApiErrorMessage(err));
    } finally {
      setPreviewLoading(false);
    }
  };

  return (
    <Dialog open={!!template} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{isNew ? '新建 Prompt 模板' : '编辑 Prompt 模板'}</DialogTitle>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 overflow-hidden flex flex-col">
          <TabsList>
            <TabsTrigger value="edit">编辑</TabsTrigger>
            <TabsTrigger value="preview">预览替换</TabsTrigger>
            <TabsTrigger value="negative">负面词</TabsTrigger>
          </TabsList>

          <TabsContent value="edit" className="flex-1 overflow-y-auto space-y-4 mt-4">
            <div className="space-y-2">
              <Label htmlFor="name">模板名称</Label>
              <Input
                id="name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>

            {isNew && (
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs">类目</Label>
                  <Select
                    value={form.category || GLOBAL_CATEGORY}
                    onValueChange={(v) => setForm({ ...form, category: v === GLOBAL_CATEGORY ? '' : v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={GLOBAL_CATEGORY}>全局（兜底）</SelectItem>
                      {categories.map((c) => (
                        <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">产品编号（可选，产品级覆盖）</Label>
                  <Input
                    value={form.productCode}
                    onChange={(e) => setForm({ ...form, productCode: e.target.value })}
                    placeholder="留空=类目级/全局"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">市场（可选）</Label>
                  <Input
                    value={form.market}
                    onChange={(e) => setForm({ ...form, market: e.target.value })}
                    placeholder="留空=全局市场"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="prompt">Prompt 模板</Label>
                <span className="text-xs text-muted-foreground">
                  支持占位符：{'{{productName}}'}、{'{{description}}'} 等
                </span>
              </div>
              <Textarea
                id="prompt"
                value={form.promptTemplate}
                onChange={(e) => setForm({ ...form, promptTemplate: e.target.value })}
                className="min-h-[260px] font-mono text-sm"
                placeholder="请输入 Prompt 模板，使用 {{变量名}} 插入产品字段..."
              />
            </div>
          </TabsContent>

          <TabsContent value="preview" className="flex-1 overflow-y-auto mt-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  使用示例产品数据预览占位符替换效果
                </p>
                <Button variant="secondary" size="sm" onClick={handlePreview} disabled={previewLoading}>
                  {previewLoading ? '生成中...' : '生成预览'}
                </Button>
              </div>
              <div className="p-4 rounded-lg bg-muted/50 text-sm whitespace-pre-wrap min-h-[260px] font-mono">
                {preview || '点击「生成预览」查看替换效果'}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="negative" className="flex-1 overflow-y-auto space-y-4 mt-4">
            <div className="space-y-2">
              <Label htmlFor="negative">负面词（全局）</Label>
              <Textarea
                id="negative"
                value={form.negativePrompt}
                onChange={(e) => setForm({ ...form, negativePrompt: e.target.value })}
                className="min-h-[100px] font-mono text-sm"
                placeholder="全局负面词，留空使用内置负面词..."
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="extraNegative">额外负面词（追加）</Label>
              <Textarea
                id="extraNegative"
                value={form.extraNegative}
                onChange={(e) => setForm({ ...form, extraNegative: e.target.value })}
                className="min-h-[80px] font-mono text-sm"
                placeholder="本模板额外追加的负面词..."
              />
              <p className="text-xs text-muted-foreground">
                最终负面词 = 全局负面词 + 额外负面词（留空使用内置默认）
              </p>
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <div className="flex items-center gap-3 mr-auto">
            <Switch
              id="enabled"
              checked={form.isEnabled}
              onCheckedChange={(checked) => setForm({ ...form, isEnabled: checked })}
            />
            <Label htmlFor="enabled">启用此模板</Label>
          </div>
          <Button variant="outline" onClick={onClose}>取消</Button>
          <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default PromptTemplatesPage;
