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
  updateProductV2,
  listProductImages,
  addProductImage,
  updateProductImage,
  deleteProductImage,
  type ProductV2Detail,
  type ProductImageItem,
} from '@client/src/api/products-v2';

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
  videoScore: number;
  visualScore: number;
  costPrice: string;
  salePrice: string;
  status: string;
}

const toForm = (p: ProductV2Detail): FormState => ({
  productName: p.productName,
  categoryCode: p.categoryCode,
  description: p.description,
  audience: p.audience,
  painPoint: p.painPoint,
  sp1Core: p.sellingPoints[0] ?? '',
  sp2Function: p.sellingPoints[1] ?? '',
  sp3Compare: p.sellingPoints[2] ?? '',
  sp4Detail: p.sellingPoints[3] ?? '',
  sp5Scene: p.sellingPoints[4] ?? '',
  forbidden: p.forbidden,
  material: p.material ?? '',
  videoScore: p.videoScore,
  visualScore: p.visualScore,
  costPrice: p.costPrice === null ? '' : String(p.costPrice),
  salePrice: p.salePrice === null || p.salePrice === undefined ? '' : String(p.salePrice),
  status: p.status,
});

const Field: React.FC<{
  label: string;
  value: string | number;
  onChange: (v: string) => void;
  hint?: string;
  type?: string;
  rows?: number;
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

const ProductDetailPage: React.FC = () => {
  const { sku = '' } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState<ProductV2Detail | null>(null);
  const [images, setImages] = useState<ProductImageItem[]>([]);
  const [form, setForm] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newUrl, setNewUrl] = useState('');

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
        videoScore: Number(form.videoScore),
        visualScore: Number(form.visualScore),
        costPrice: form.costPrice === '' ? null : Number(form.costPrice),
        salePrice: form.salePrice === '' ? null : Number(form.salePrice),
        status: form.status,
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

  const add = async () => {
    if (!newUrl.trim()) return;
    try {
      refreshImages(await addProductImage(sku, newUrl.trim()));
      setNewUrl('');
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
          返回产品库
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
            <Button variant="outline" onClick={() => navigate('/products')}>
              <ArrowLeft className="h-4 w-4" />
              返回
            </Button>
            <Button onClick={() => void save()} disabled={!dirty || saving}>
              <Save className="h-4 w-4" />
              {saving ? '保存中' : '保存'}
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Tag color="blue">状态 {product.status}</Tag>
        <Tag color="green">视频分 {product.videoScore}</Tag>
        <Tag color="yellow">视觉分 {product.visualScore}</Tag>
        <Tag color="gray">图片 {images.length} 张</Tag>
        {dirty && <Tag color="red">有未保存修改</Tag>}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">基础信息</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Field label="产品名称" value={form.productName} onChange={(v) => set('productName', v)} />
          <Field label="类目编码" value={form.categoryCode} onChange={(v) => set('categoryCode', v)} />
          <Field label="状态" value={form.status} onChange={(v) => set('status', v)} hint="active / draft / offline" />
          <Field label="人群" value={form.audience} onChange={(v) => set('audience', v)} />
          <Field label="痛点" value={form.painPoint} onChange={(v) => set('painPoint', v)} />
          <Field label="材质" value={form.material} onChange={(v) => set('material', v)} />
          <Field label="成本价" value={form.costPrice} onChange={(v) => set('costPrice', v)} type="number" />
          <Field label="售价" value={form.salePrice} onChange={(v) => set('salePrice', v)} type="number" />
          <Field
            label="视频评分（0-10）"
            value={form.videoScore}
            onChange={(v) => set('videoScore', v)}
            type="number"
          />
          <div className="md:col-span-3">
            <label className="text-xs text-muted-foreground">产品描述</label>
            <textarea
              value={form.description}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => set('description', e.target.value)}
              className="mt-1 w-full min-h-[64px] rounded-md border border-input bg-background px-3 py-2 text-xs"
            />
          </div>
          <div className="md:col-span-3">
            <label className="text-xs text-muted-foreground">禁用词</label>
            <textarea
              value={form.forbidden}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => set('forbidden', e.target.value)}
              className="mt-1 w-full min-h-[48px] rounded-md border border-input bg-background px-3 py-2 text-xs"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">五档卖点</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="S1 核心卖点" value={form.sp1Core} onChange={(v) => set('sp1Core', v)} />
          <Field label="S2 功能卖点" value={form.sp2Function} onChange={(v) => set('sp2Function', v)} />
          <Field label="S3 对比卖点" value={form.sp3Compare} onChange={(v) => set('sp3Compare', v)} />
          <Field label="S4 细节卖点" value={form.sp4Detail} onChange={(v) => set('sp4Detail', v)} />
          <Field label="S5 场景卖点" value={form.sp5Scene} onChange={(v) => set('sp5Scene', v)} />
        </CardContent>
      </Card>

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
    </div>
  );
};

export default ProductDetailPage;