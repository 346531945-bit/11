import React, { useState, useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getDataloom } from '@lark-apaas/client-toolkit/dataloom';
import { getDefaultBucketId } from '@lark-apaas/client-toolkit/tools/storage';
import { Copy, Eye, RefreshCw, Upload, Trash2, Plus, X } from 'lucide-react';

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
} from '@client/src/components/ui/sheet';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Textarea } from '@client/src/components/ui/textarea';
import { Label } from '@client/src/components/ui/label';
import { Switch } from '@client/src/components/ui/switch';
import { Checkbox } from '@client/src/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@client/src/components/ui/accordion';
import { Badge } from '@client/src/components/ui/badge';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import type {
  ProductImageTemplateDef,
  SellingPointItem,
  TextPolicy,
  AbVariant,
} from '@shared/api.interface';
import {
  updateTemplateDef,
  resetTemplateDef,
  previewTemplatePrompt,
} from '@client/src/api/product-image-sets';
import { showConfirm } from '@lark-apaas/client-toolkit';
import { Image as UIImage } from '@client/src/components/ui/image';

const DESIGN_PRINCIPLES = [
  { key: 'clear_goal', label: '目标清晰' },
  { key: 'product_focus', label: '产品为主' },
  { key: 'selling_point', label: '卖点突出' },
  { key: 'visual_hierarchy', label: '视觉层级' },
  { key: 'emotional_resonance', label: '情感共鸣' },
  { key: 'color_style', label: '色彩风格' },
  { key: 'differentiation', label: '差异化' },
  { key: 'test_optimize', label: '测试优化' },
] as const;

const LANGUAGE_OPTIONS = [
  { value: 'auto', label: '自动' },
  { value: 'vi', label: '越南语' },
  { value: 'zh', label: '中文' },
  { value: 'en', label: '英语' },
  { value: 'th', label: '泰语' },
  { value: 'id', label: '印尼语' },
] as const;

const CONTRAST_OPTIONS = [
  { value: 'dark_on_light', label: '深色字浅色底' },
  { value: 'light_on_dark', label: '浅色字深色底' },
  { value: 'outline', label: '描边字' },
] as const;

const PROMPT_FORBIDDEN_PATTERNS = [
  /不出现文字/i,
  /no text/i,
  /no words/i,
  /without text/i,
  /文字不出?现/i,
];

interface TemplateEditDrawerProps {
  template: ProductImageTemplateDef | null;
  onClose: () => void;
}

const TemplateEditDrawer: React.FC<TemplateEditDrawerProps> = ({ template, onClose }) => {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<Partial<ProductImageTemplateDef>>({});
  const [showPreview, setShowPreview] = useState(false);
  const [previewText, setPreviewText] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (template) {
      setForm({
        name: template.name,
        version: template.version,
        sortOrder: template.sortOrder,
        isEnabled: template.isEnabled,
        promptTemplate: template.promptTemplate,
        negativePrompt: template.negativePrompt,
        sampleImageUrl: template.sampleImageUrl,
        sellingPoints: template.sellingPoints ? [...template.sellingPoints] : [],
        designPrincipleRefs: template.designPrincipleRefs ? [...template.designPrincipleRefs] : [],
        textPolicy: template.textPolicy ? { ...template.textPolicy } : undefined,
        abVariants: template.abVariants ? template.abVariants.map((v) => ({ ...v })) : [],
      });
      setShowPreview(false);
      setPreviewText('');
    }
  }, [template]);

  const updateTextPolicy = (patch: Partial<TextPolicy>) => {
    setForm((prev) => ({
      ...prev,
      textPolicy: {
        ...(prev.textPolicy ?? {
          language: 'auto',
          maxCharsPerLine: 12,
          minFontSizeRatio: 0.6,
          contrast: 'dark_on_light',
          mixedLang: false,
          safeMarginPercent: 5,
        }),
        ...patch,
      },
    }));
  };

  const addSellingPoint = () => {
    const current = form.sellingPoints ?? [];
    if (current.length >= 8) {
      toast.warning('最多添加 8 个卖点');
      return;
    }
    setForm({ ...form, sellingPoints: [...current, { label: '', value: '' }] });
  };

  const updateSellingPoint = (idx: number, field: 'label' | 'value', value: string) => {
    const current = form.sellingPoints ?? [];
    const next = [...current];
    next[idx] = { ...next[idx], [field]: value };
    setForm({ ...form, sellingPoints: next });
  };

  const removeSellingPoint = (idx: number) => {
    const current = form.sellingPoints ?? [];
    setForm({ ...form, sellingPoints: current.filter((_, i) => i !== idx) });
  };

  const togglePrinciple = (key: string) => {
    const current = form.designPrincipleRefs ?? [];
    const next = current.includes(key)
      ? current.filter((k) => k !== key)
      : [...current, key];
    setForm({ ...form, designPrincipleRefs: next });
  };

  const updateAbVariant = (idx: number, patch: Partial<AbVariant>) => {
    const current = form.abVariants ?? [];
    // Ensure at least idx + 1 variants exist
    const next = [...current];
    while (next.length <= idx) {
      next.push({ variantKey: `v${next.length + 1}`, title: '', subtitle: '' });
    }
    next[idx] = { ...next[idx], ...patch };
    setForm({ ...form, abVariants: next });
  };

  const validatePrompt = (text: string): boolean => {
    const lower = text.toLowerCase();
    return !PROMPT_FORBIDDEN_PATTERNS.some((re) => re.test(lower));
  };

  const handleUploadSample = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !template) return;
    e.target.value = '';

    // Load image to check aspect ratio
    const img = new Image();
    img.src = URL.createObjectURL(file);
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve();
    });

    const ratio = img.naturalWidth / img.naturalHeight;
    const isNineSixteen = Math.abs(ratio - 9 / 16) <= 0.05;

    setUploading(true);
    try {
      const dataloom = await getDataloom();
      const result = await dataloom
        .storage.from(getDefaultBucketId())
        .uploadFile(file);
      if (result.error) throw result.error;

      const url = result.data.download_url;
      await updateTemplateDef(template.id, { sampleImageUrl: url });
      setForm((prev) => ({ ...prev, sampleImageUrl: url }));
      queryClient.invalidateQueries({ queryKey: ['admin-templates', template.category] });
      toast.success('样图已上传');

      if (!isNineSixteen) {
        toast.warning('图片比例非 9:16，已保存但建议替换');
      }
    } catch (err) {
      logger.error('样图上传失败', err);
      toast.error(getApiErrorMessage(err));
    } finally {
      setUploading(false);
      URL.revokeObjectURL(img.src);
    }
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!template) throw new Error('模板不存在');
      if (!form.name?.trim()) throw new Error('模板名称不能为空');
      if (!form.promptTemplate?.trim()) throw new Error('Prompt 模板不能为空');
      if (!validatePrompt(form.promptTemplate)) {
        throw new Error('Prompt 不得包含"不出现文字"、"no text"等字样');
      }
      return updateTemplateDef(template.id, form);
    },
    onSuccess: () => {
      toast.success('模板已保存');
      queryClient.invalidateQueries({ queryKey: ['admin-templates'] });
      onClose();
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
    },
    retry: false,
  });

  const resetMutation = useMutation({
    mutationFn: () => {
      if (!template) throw new Error('模板不存在');
      return resetTemplateDef(template.id);
    },
    onSuccess: () => {
      toast.success('已恢复为出厂模板');
      queryClient.invalidateQueries({ queryKey: ['admin-templates'] });
      onClose();
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
    },
    retry: false,
  });

  const handlePreview = async () => {
    if (!template) return;
    setPreviewLoading(true);
    try {
      const res = await previewTemplatePrompt(template.id);
      setPreviewText(res.prompt);
      setShowPreview(true);
    } catch (err) {
      logger.error('预览 Prompt 失败', err);
      toast.error(getApiErrorMessage(err));
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCopyPreview = async () => {
    try {
      await navigator.clipboard.writeText(previewText);
      toast.success('已复制到剪贴板');
    } catch {
      toast.error('复制失败');
    }
  };

  const handleReset = async () => {
    if (!await showConfirm('确定要将此模板恢复为出厂默认值吗？此操作不可撤销。')) return;
    resetMutation.mutate();
  };

  const promptInvalid = form.promptTemplate && !validatePrompt(form.promptTemplate);

  if (!template) return null;

  return (
    <Sheet open={!!template} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full sm:max-w-[800px] p-0 gap-0">
        <SheetHeader className="px-6 py-4 border-b border-border flex-row items-center justify-between space-y-0">
          <div>
            <SheetTitle className="text-lg">编辑套图模板</SheetTitle>
            <p className="text-xs text-muted-foreground mt-1 font-mono">
              {template.templateKey}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handlePreview}
              disabled={previewLoading}
            >
              <Eye className="w-4 h-4 mr-1" />
              预览 Prompt
            </Button>
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-hidden flex">
          <div className={`flex-1 overflow-y-auto transition-all ${showPreview ? 'hidden md:block md:w-1/2' : ''}`}>
            <div className="p-6 space-y-6">
              {/* 基础信息 */}
              <section className="space-y-4">
                <h3 className="text-base font-semibold">基础信息</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2 col-span-2">
                    <Label htmlFor="tpl-name">模板名称 <span className="text-destructive">*</span></Label>
                    <Input
                      id="tpl-name"
                      value={form.name ?? ''}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="tpl-version">版本号</Label>
                    <Input
                      id="tpl-version"
                      type="number"
                      value={form.version ?? 1}
                      onChange={(e) => setForm({ ...form, version: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="tpl-sort">排序</Label>
                    <Input
                      id="tpl-sort"
                      type="number"
                      value={form.sortOrder ?? 0}
                      onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between p-3 rounded-lg bg-muted/30">
                  <div className="flex items-center gap-3">
                    <Switch
                      id="tpl-enabled"
                      checked={form.isEnabled ?? true}
                      onCheckedChange={(checked) => setForm({ ...form, isEnabled: checked })}
                    />
                    <Label htmlFor="tpl-enabled">启用此模板</Label>
                  </div>
                  <Badge variant="outline">
                    版式: {template.layoutType}
                  </Badge>
                </div>

                <div className="space-y-2">
                  <Label>样图（9:16）</Label>
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-28 rounded-md bg-surface flex items-center justify-center overflow-hidden border border-border">
                      {form.sampleImageUrl ? (
                        <UIImage
                          src={form.sampleImageUrl}
                          alt="样图"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="text-xs text-muted-foreground">无</span>
                      )}
                    </div>
                    <div className="flex flex-col gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                      >
                        <Upload className="w-4 h-4 mr-1" />
                        {uploading ? '上传中...' : '上传样图'}
                      </Button>
                      <span className="text-xs text-muted-foreground">
                        建议比例 9:16
                      </span>
                    </div>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleUploadSample}
                  />
                </div>
              </section>

              {/* 版式与 Prompt */}
              <section className="space-y-4">
                <h3 className="text-base font-semibold">版式与 Prompt</h3>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="tpl-prompt">Prompt 模板 <span className="text-destructive">*</span></Label>
                    {promptInvalid && (
                      <span className="text-xs text-destructive">包含禁用关键词</span>
                    )}
                  </div>
                  <Textarea
                    id="tpl-prompt"
                    value={form.promptTemplate ?? ''}
                    onChange={(e) => setForm({ ...form, promptTemplate: e.target.value })}
                    className="min-h-[200px] font-mono text-sm"
                    placeholder="请输入图片生成 Prompt 模板..."
                  />
                  <p className="text-xs text-muted-foreground">
                    提示：不得包含"不出现文字"、"no text"等字样（文字通过后期合成叠加）
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="tpl-negative">负面词</Label>
                  <Textarea
                    id="tpl-negative"
                    value={form.negativePrompt ?? ''}
                    onChange={(e) => setForm({ ...form, negativePrompt: e.target.value })}
                    className="min-h-[80px] font-mono text-sm"
                    placeholder="负面提示词..."
                  />
                </div>
              </section>

              {/* 文字策略 */}
              <section className="space-y-4">
                <h3 className="text-base font-semibold">文字策略</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>语言</Label>
                    <Select
                      value={form.textPolicy?.language ?? 'auto'}
                      onValueChange={(v) => updateTextPolicy({ language: v as TextPolicy['language'] })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LANGUAGE_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>每行最大字数</Label>
                    <Input
                      type="number"
                      value={form.textPolicy?.maxCharsPerLine ?? 12}
                      onChange={(e) => updateTextPolicy({ maxCharsPerLine: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>最小字号比例</Label>
                    <Input
                      type="number"
                      step="0.1"
                      value={form.textPolicy?.minFontSizeRatio ?? 0.6}
                      onChange={(e) => updateTextPolicy({ minFontSizeRatio: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>对比度模式</Label>
                    <Select
                      value={form.textPolicy?.contrast ?? 'dark_on_light'}
                      onValueChange={(v) => updateTextPolicy({ contrast: v as TextPolicy['contrast'] })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CONTRAST_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>安全边距 %</Label>
                    <Input
                      type="number"
                      value={form.textPolicy?.safeMarginPercent ?? 5}
                      onChange={(e) => updateTextPolicy({ safeMarginPercent: Number(e.target.value) })}
                    />
                  </div>
                  <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 h-full">
                    <Checkbox
                      id="mixed-lang"
                      checked={form.textPolicy?.mixedLang ?? false}
                      onCheckedChange={(checked) => updateTextPolicy({ mixedLang: !!checked })}
                    />
                    <Label htmlFor="mixed-lang">混合语言</Label>
                  </div>
                </div>
              </section>

              {/* 卖点配置 */}
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold">
                    卖点配置 <span className="text-xs text-muted-foreground font-normal">({form.sellingPoints?.length ?? 0}/8)</span>
                  </h3>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={addSellingPoint}
                    disabled={(form.sellingPoints?.length ?? 0) >= 8}
                  >
                    <Plus className="w-4 h-4 mr-1" />
                    添加卖点
                  </Button>
                </div>
                <div className="space-y-2">
                  {(form.sellingPoints ?? []).map((sp: SellingPointItem, idx: number) => (
                    <div key={idx} className="flex items-center gap-2">
                      <Input
                        placeholder="标签（如 HOT / NEW）"
                        value={sp.label}
                        onChange={(e) => updateSellingPoint(idx, 'label', e.target.value)}
                        className="w-28"
                      />
                      <Input
                        placeholder="卖点文案"
                        value={sp.value}
                        onChange={(e) => updateSellingPoint(idx, 'value', e.target.value)}
                        className="flex-1"
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => removeSellingPoint(idx)}
                        aria-label={`删除第${idx + 1}个卖点`}
                      >
                        <Trash2 className="w-4 h-4 text-muted-foreground" />
                      </Button>
                    </div>
                  ))}
                  {(form.sellingPoints?.length ?? 0) === 0 && (
                    <div className="text-sm text-muted-foreground py-4 text-center border border-dashed border-border rounded-lg">
                      暂无卖点配置，点击上方按钮添加
                    </div>
                  )}
                </div>
              </section>

              {/* 设计原则引用 */}
              <section className="space-y-4">
                <h3 className="text-base font-semibold">设计原则引用</h3>
                <div className="grid grid-cols-2 gap-3">
                  {DESIGN_PRINCIPLES.map((p) => {
                    const checked = (form.designPrincipleRefs ?? []).includes(p.key);
                    return (
                      <label
                        key={p.key}
                        className="flex items-center gap-2 p-2 rounded-md hover:bg-muted/30 cursor-pointer"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => togglePrinciple(p.key)}
                        />
                        <span className="text-sm">{p.label}</span>
                      </label>
                    );
                  })}
                </div>
              </section>

              {/* AB 变体 */}
              <section className="space-y-4">
                <h3 className="text-base font-semibold">AB 变体</h3>
                <Accordion type="multiple" className="w-full">
                  {[0, 1].map((idx) => {
                    const variant = form.abVariants?.[idx];
                    const variantKey = variant?.variantKey ?? `v${idx + 1}`;
                    return (
                      <AccordionItem key={idx} value={`variant-${idx}`}>
                        <AccordionTrigger>
                          <span className="font-mono text-sm">{variantKey.toUpperCase()} 变体</span>
                          <span className="text-xs text-muted-foreground ml-2 font-normal">
                            {variant?.title || variant?.subtitle ? '已配置' : '未配置'}
                          </span>
                        </AccordionTrigger>
                        <AccordionContent>
                          <div className="space-y-3 pt-2">
                            <div className="space-y-2">
                              <Label>主标题</Label>
                              <Input
                                value={variant?.title ?? ''}
                                onChange={(e) => updateAbVariant(idx, { title: e.target.value })}
                                placeholder="留空表示不启用该变体"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>副标题</Label>
                              <Input
                                value={variant?.subtitle ?? ''}
                                onChange={(e) => updateAbVariant(idx, { subtitle: e.target.value })}
                                placeholder="留空表示不启用该变体"
                              />
                            </div>
                            <p className="text-xs text-muted-foreground">
                              标题和副标题均为空时，该变体不启用
                            </p>
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}
                </Accordion>
              </section>
            </div>
          </div>

          {/* 预览面板 */}
          {showPreview && (
            <div className="hidden md:flex md:w-1/2 flex-col border-l border-border">
              <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                <span className="text-sm font-medium">Prompt 预览</span>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="sm" onClick={handleCopyPreview}>
                    <Copy className="w-4 h-4 mr-1" />
                    复制
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => setShowPreview(false)} aria-label="关闭预览">
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              </div>
              <div className="flex-1 overflow-auto p-4">
                <pre className="text-xs font-mono whitespace-pre-wrap text-foreground leading-relaxed">
                  {previewText || '暂无内容'}
                </pre>
              </div>
            </div>
          )}
        </div>

        <SheetFooter className="flex-row items-center justify-between gap-2 px-6 py-4 border-t border-border">
          <div>
            <Button
              variant="ghost"
              onClick={handleReset}
              disabled={resetMutation.isPending}
            >
              <RefreshCw className="w-4 h-4 mr-1" />
              恢复默认
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              取消
            </Button>
            <Button
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending || !!promptInvalid}
            >
              保存
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
};

export default TemplateEditDrawer;
