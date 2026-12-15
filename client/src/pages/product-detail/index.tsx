import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Save, Star, Trash2, Plus, ChevronUp, ChevronDown } from 'lucide-react';
import PageHeader from '@client/src/components/ui/PageHeader';
import Tag from '@client/src/components/ui/Tag';
import { Card, CardContent, CardHeader, CardTitle } from '@client/src/components/ui/card';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import {
  getProductV2,
  listProductCategoriesV2,
  updateProductV2,
  listProductImages,
  addProductImage,
  updateProductImage,
  deleteProductImage,
  type ProductV2Detail,
  type ProductImageItem,
  type ProductCategoryV2,
} from '@client/src/api/products-v2';

/**
 * P-03 产品详情：20 个可编辑业务项（货号为主键不在此编辑）+ 产品图子表（9 列）。
 * 视觉冲击评分按 12/14 指令删除；不设状态、不做到手价与毛利。
 * 短视频潜力评分 1–10、可空、默认 5。
 */
const USAGE_TAGS = ['三视图', '正面', '侧面', '背面', '平铺', '细节', '上身', '场景', '尺寸表'];
const SUB_TAGS = ['蕾丝边', '腰头', '缝线', '网眼'];
const selectClass =
  'mt-1 w-full h-7 rounded border border-input bg-background px-1 text-[11px] text-foreground';
interface FormState {
  productName: string;
  categoryCode: string;
  description: string;
  audience: string;
  painPoint: string;
  sp1Core: string;
  sp2Function: string;
  sp3Compare: string;
  sp4Detail: string;
  sp5Scene: string;
  forbidden: string;
  material: string;
  specText: string;
  functionDesc: string;
  sceneText: string;
  usageText: string;
  styleTags: string;
  hookType: string;
  costPrice: string;
  videoScore: number | null;
}

const toForm = (p: ProductV2Detail): FormState => ({
  productName: p.productName ?? '',
  categoryCode: p.categoryCode ?? '',
  description: p.description ?? '',
  audience: p.audience ?? '',
  painPoint: p.painPoint ?? '',
  sp1Core: p.sp1Core ?? p.sellingPoints?.[0] ?? '',
  sp2Function: p.sp2Function ?? p.sellingPoints?.[1] ?? '',
  sp3Compare: p.sp3Compare ?? p.sellingPoints?.[2] ?? '',
  sp4Detail: p.sp4Detail ?? p.sellingPoints?.[3] ?? '',
  sp5Scene: p.sp5Scene ?? p.sellingPoints?.[4] ?? '',
  forbidden: p.forbidden ?? '',
  material: p.material ?? '',
  specText: p.specText ?? '',
  functionDesc: p.functionDesc ?? '',
  sceneText: p.sceneText ?? '',
  usageText: p.usageText ?? '',
  styleTags: (p.styleTags ?? []).join('、'),
  hookType: p.hookType ?? '',
  costPrice: p.costPrice === null || p.costPrice === undefined ? '' : String(p.costPrice),
  videoScore: p.videoScore === null || p.videoScore === undefined ? null : Number(p.videoScore),
});

const Field: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  type?: string;
}> = ({ label, value, onChange, hint, type = 'text' }) => (
  <div>
    <label className="text-xs text-muted-foreground">{label}</label>
    <Input
      type={type}
      value={value}
      onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
      className="mt-1 h-8 text-xs"
    />
    {hint && <p className="text-[11px] text-muted-foreground/70 mt-0.5">{hint}</p>}
  </div>
);

const TextArea: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  hint?: string;
}> = ({ label, value, onChange, rows = 3, hint }) => (
  <div>
    <label className="text-xs text-muted-foreground">{label}</label>
    <textarea
      value={value}
      onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)}
      rows={rows}
      className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
    />
    {hint && <p className="text-[11px] text-muted-foreground/70 mt-0.5">{hint}</p>}
  </div>
);

/** 1–10 分可编辑控件（可空；默认 5） */
const ScorePicker: React.FC<{
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  hint?: string;
}> = ({ label, value, onChange, hint }) => (
  <div>
    <label className="text-xs text-muted-foreground">{label}</label>
    <div className="mt-1 flex items-center gap-1">
      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onChange(n)}
          aria-label={`评 ${n} 分`}
          className={`h-8 w-8 rounded border text-xs tabular-nums transition-colors ${
            value === n
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-background text-muted-foreground hover:border-primary'
          }`}
        >
          {n}
        </button>
      ))}
      <button
        type="button"
        onClick={() => onChange(null)}
        className={`ml-2 h-8 rounded border px-2 text-[11px] ${
          value === null ? 'border-primary text-primary' : 'border-input text-muted-foreground'
        }`}
      >
        空
      </button>
    </div>
    {hint && <p className="text-[11px] text-muted-foreground/70 mt-0.5">{hint}</p>}
  </div>
);

const ProductDetailPage: React.FC = () => {
  const { sku = '' } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState<ProductV2Detail | null>(null);
  const [images, setImages] = useState<ProductImageItem[]>([]);
  const [form, setForm] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newUrl, setNewUrl] = useState('');
  const [newUsage, setNewUsage] = useState('');
  const [newSub, setNewSub] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, imgs] = await Promise.all([getProductV2(sku), listProductImages(sku)]);
      setProduct(p);
      setForm(toForm(p));
      setImages(imgs);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '加载产品失败');
    } finally {
      setLoading(false);
    }
  }, [sku]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = useMemo(() => {
    if (!product || !form) return false;
    return JSON.stringify(toForm(product)) !== JSON.stringify(form);
  }, [product, form]);

  // 类目下拉：仅「启用」类目；历史类目不在列表时补只读项，避免下拉空白
  const [categories, setCategories] = useState<ProductCategoryV2[]>([]);
  useEffect(() => {
    void listProductCategoriesV2(true)
      .then((list) => setCategories(list.filter((c) => c.status === '启用')))
      .catch(() => setCategories([]));
  }, []);
  const categoryOptions = useMemo(() => {
    const code = form?.categoryCode ?? '';
    if (code && !categories.some((c) => c.code === code)) {
      return [{ code, name: `${code}（历史类目·只读）`, status: '停用', productCount: 0 } as ProductCategoryV2, ...categories];
    }
    return categories;
  }, [categories, form?.categoryCode]);

  // 未保存离开提示：① 关闭/刷新标签页 ② 点「返回列表」
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);
  const leaveToList = () => {
    if (dirty && !window.confirm('有未保存的修改，确定离开吗？')) return;
    navigate('/products');
  };

  const set = (key: keyof FormState, value: string) =>
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const updated = await updateProductV2(sku, {
        productName: form.productName,
        categoryCode: form.categoryCode,
        description: form.description,
        audience: form.audience,
        painPoint: form.painPoint,
        sp1Core: form.sp1Core,
        sp2Function: form.sp2Function,
        sp3Compare: form.sp3Compare,
        sp4Detail: form.sp4Detail,
        sp5Scene: form.sp5Scene,
        forbidden: form.forbidden,
        material: form.material,
        specText: form.specText,
        functionDesc: form.functionDesc,
        sceneText: form.sceneText,
        usageText: form.usageText,
        styleTags: form.styleTags
          .split(/[、,;，；|/]+/)
          .map((t) => t.trim())
          .filter((t) => t.length > 0),
        hookType: form.hookType,
        costPrice: form.costPrice === '' ? null : Number(form.costPrice),
        videoScore: form.videoScore,
      });
      setProduct(updated);
      setForm(toForm(updated));
      toast.success('已保存');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const refreshImages = (list: ProductImageItem[]) => {
    setImages(list);
    setProduct((prev) => (prev ? { ...prev, imageCount: list.length } : prev));
  };

  const setMain = async (id: string) => {
    try {
      refreshImages(await updateProductImage(sku, id, { isMain: true }));
      toast.success('已设为主图');
    } catch {
      toast.error('设置主图失败');
    }
  };

  const move = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= images.length) return;
    const a = images[idx];
    const b = images[target];
    try {
      await updateProductImage(sku, a.id, { seq: b.seq });
      refreshImages(await updateProductImage(sku, b.id, { seq: a.seq }));
    } catch {
      toast.error('排序失败');
    }
  };

  const remove = async (id: string) => {
    try {
      refreshImages(await deleteProductImage(sku, id));
      toast.success('已删除');
    } catch {
      toast.error('删除失败');
    }
  };

  const setTag = async (id: string, patch: { usageTag?: string | null; subTag?: string | null }) => {
    try {
      refreshImages(await updateProductImage(sku, id, patch));
    } catch {
      toast.error('标签保存失败');
    }
  };

  const add = async () => {
    if (!newUrl.trim()) return;
    try {
      refreshImages(
        await addProductImage(sku, newUrl.trim(), {
          usageTag: newUsage || null,
          subTag: newUsage === '细节' ? newSub || null : null,
        }),
      );
      setNewUrl('');
      setNewUsage('');
      setNewSub('');
      toast.success('已添加');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '添加失败');
    }
  };

  if (loading) {
    return <div className="p-6 text-sm text-muted-foreground">加载中...</div>;
  }
  if (!product || !form) {
    return (
      <div className="p-6 space-y-3">
        <p className="text-sm text-muted-foreground">没有找到货号 {sku} 的产品</p>
        <Button variant="outline" onClick={() => navigate('/products')}>
          返回列表
        </Button>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-5">
      <PageHeader
        title={product.productName}
        description={`货号 ${product.sku} · 类目 ${product.categoryCode}`}
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={leaveToList}>
              <ArrowLeft className="h-4 w-4" />
              返回列表
            </Button>
            <Button onClick={() => void save()} disabled={!dirty || saving}>
              <Save className="h-4 w-4" />
              {saving ? '保存中' : '保存'}
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Tag color="green">潜力评分 {form.videoScore === null ? '空' : form.videoScore}</Tag>
        <Tag color="gray">产品图 {images.length} 张</Tag>
        {dirty && <Tag color="red">有未保存修改</Tag>}
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <CardTitle className="text-base">产品图（{images.length}）</CardTitle>
            <div className="flex items-center gap-2">
              <Input
                value={newUrl}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewUrl(e.target.value)}
                placeholder="粘贴图片地址，如 /uploads/xxx.png"
                className="h-8 w-72 text-xs font-mono"
              />
              <select
                value={newUsage}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setNewUsage(e.target.value)}
                className="h-8 rounded border border-input bg-background px-1 text-[11px]"
              >
                <option value="">用途标签</option>
                {USAGE_TAGS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                value={newSub}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setNewSub(e.target.value)}
                className="h-8 rounded border border-input bg-background px-1 text-[11px]"
              >
                <option value="">二级标签</option>
                {SUB_TAGS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <Button size="sm" variant="outline" onClick={() => void add()} className="h-8 text-xs">
                <Plus className="h-3 w-3" />
                添加
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {images.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">还没有产品图</p>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {images.map((img, idx) => (
                <div key={img.id} className="rounded-lg border border-border overflow-hidden group">
                  <div className="relative aspect-square bg-muted">
                    <img src={img.url} alt={`图 ${img.seq}`} className="w-full h-full object-cover" />
                    {img.isMain && (
                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-primary text-primary-foreground text-[10px]">
                        主图
                      </span>
                    )}
                  </div>
                  <div className="px-1 pt-1 space-y-1">
                    <select
                      value={img.usageTag ?? ''}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        void setTag(img.id, { usageTag: e.target.value || null })
                      }
                      className={selectClass}
                      aria-label="用途标签"
                    >
                      <option value="">用途标签（空）</option>
                      {USAGE_TAGS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <select
                      value={img.subTag ?? ''}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        void setTag(img.id, { subTag: e.target.value || null })
                      }
                      className={selectClass}
                      aria-label="二级标签"
                    >
                      <option value="">二级标签（空）</option>
                      {SUB_TAGS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between px-1 py-1">
                    <span className="text-[10px] text-muted-foreground">#{img.seq}</span>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => void setMain(img.id)}
                        title="设为主图"
                        className="p-1 text-muted-foreground hover:text-primary"
                      >
                        <Star className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void move(idx, -1)}
                        title="前移"
                        className="p-1 text-muted-foreground hover:text-foreground"
                      >
                        <ChevronUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void move(idx, 1)}
                        title="后移"
                        className="p-1 text-muted-foreground hover:text-foreground"
                      >
                        <ChevronDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void remove(img.id)}
                        title="删除"
                        className="p-1 text-muted-foreground hover:text-red-500"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">基础信息</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Field label="品名" value={form.productName} onChange={(v) => set('productName', v)} />
          <div>
            <label className="text-xs text-muted-foreground">类目</label>
            <select
              value={form.categoryCode}
              onChange={(e) => set('categoryCode', e.target.value)}
              className={selectClass}
            >
              <option value="">请选择类目</option>
              {categoryOptions.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-muted-foreground/70 mt-0.5">保存后脚本类目派生随之变化</p>
          </div>
          <Field label="成本（元）" value={form.costPrice} onChange={(v) => set('costPrice', v)} type="number" />
          <Field label="目标人群" value={form.audience} onChange={(v) => set('audience', v)} />
          <Field label="人群痛点" value={form.painPoint} onChange={(v) => set('painPoint', v)} />
          <Field label="材质" value={form.material} onChange={(v) => set('material', v)} />
          <Field
            label="尺寸/规格/重量"
            value={form.specText}
            onChange={(v) => set('specText', v)}
            hint="尺码、规格、克重写在同一字段"
          />
          <Field
            label="功能"
            value={form.functionDesc}
            onChange={(v) => set('functionDesc', v)}
            hint="产品起什么作用；与卖点②（对外那句话）不写重"
          />
          <Field
            label="推荐场景"
            value={form.sceneText}
            onChange={(v) => set('sceneText', v)}
            hint="家居 / 卧室 / 试衣间 / 街拍"
          />
          <Field
            label="钩子类型"
            value={form.hookType}
            onChange={(v) => set('hookType', v)}
            hint="效果展示开场 / 痛点开场 / 对比开场"
          />
          <Field
            label="风格标签"
            value={form.styleTags}
            onChange={(v) => set('styleTags', v)}
            hint="多个用「、」分隔，如 轻奢、日常"
          />
          <ScorePicker
            label="短视频潜力评分（1–10）"
            value={form.videoScore}
            onChange={(v) => setForm((prev) => (prev ? { ...prev, videoScore: v } : prev))}
            hint="越高越适合拍视频；可留空"
          />
          <div className="md:col-span-3">
            <TextArea
              label="使用方法"
              value={form.usageText}
              onChange={(v) => set('usageText', v)}
              hint="怎么穿、怎么用"
            />
          </div>
          <div className="md:col-span-3">
            <TextArea label="产品描述" value={form.description} onChange={(v) => set('description', v)} />
          </div>
          <div className="md:col-span-3">
            <TextArea
              label="禁忌事项"
              value={form.forbidden}
              onChange={(v) => set('forbidden', v)}
              rows={2}
              hint="不能出现什么，写入负面提示词"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">五档卖点</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="① 核心卖点" value={form.sp1Core} onChange={(v) => set('sp1Core', v)} />
          <Field label="② 功能卖点" value={form.sp2Function} onChange={(v) => set('sp2Function', v)} />
          <Field label="③ 对比卖点" value={form.sp3Compare} onChange={(v) => set('sp3Compare', v)} />
          <Field label="④ 细节卖点" value={form.sp4Detail} onChange={(v) => set('sp4Detail', v)} />
          <Field label="⑤ 场景卖点" value={form.sp5Scene} onChange={(v) => set('sp5Scene', v)} />
        </CardContent>
      </Card>
    </div>
  );
};

export default ProductDetailPage;
