import React, { useState, useMemo, useEffect } from 'react';
import { useMarket } from '@client/src/hooks/useMarket';
import { Sparkles, X, AlertCircle, CheckCircle2 } from 'lucide-react';
import Tag from '@client/src/components/ui/Tag';
import { inputClass, labelClass, selectClass } from './scripts-types';
import { fissionScript } from '@client/src/api/scripts';
import type { ScriptListItem, FissionVariantDimension } from '@shared/api.interface';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';

interface FissionDialogProps {
  open: boolean;
  onClose: () => void;
  selectedScripts: ScriptListItem[];
  categories: { id: string; name: string; code?: string }[];
  onSuccess?: () => void;
}

const FISSION_DIMENSIONS = [
  { value: 'selling_points', label: '卖点角度' },
  { value: 'hook_type', label: '钩子类型' },
  { value: 'scene', label: '场景' },
] as const;

const MARKET_OPTIONS = [
  { value: 'vn', label: '越南语' },
  { value: 'th', label: '泰语' },
  { value: 'id', label: '印尼语' },
  { value: 'en', label: '英语' },
];

const FissionDialog: React.FC<FissionDialogProps> = ({
  open,
  onClose,
  selectedScripts,
  categories,
  onSuccess,
}) => {
  const [targetCategory, setTargetCategory] = useState<string>('');
  const [variantCount, setVariantCount] = useState<number>(3);
  const { market: globalMarket } = useMarket();
  const [market, setMarket] = useState<string>(globalMarket);

  useEffect(() => {
    if (open) {
      setMarket(globalMarket);
    }
  }, [open, globalMarket]);
  const [variantDimension, setVariantDimension] = useState<string>('selling_points');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [result, setResult] = useState<{
    submitted: number;
    skipped: number;
    skippedReasons: Array<{ scriptId: string; scriptCode: string; reason: string }>;
    draftIds: string[];
    dryRun?: boolean;
  } | null>(null);

  const canSubmit = useMemo(() => {
    return selectedScripts.length > 0 && targetCategory && variantCount >= 1 && variantCount <= 20;
  }, [selectedScripts, targetCategory, variantCount]);

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setResult(null);
    try {
      const res = await fissionScript({
        scriptIds: selectedScripts.map((s: ScriptListItem) => s.id),
        targetCategory,
        variantsPerScript: variantCount,
        market,
        variantDimensions: [variantDimension as FissionVariantDimension],
        dryRun: true,
      });
      setResult({
        submitted: res.submitted,
        skipped: res.skipped,
        skippedReasons: res.skippedReasons,
        draftIds: res.draftIds,
        dryRun: res.dryRun,
      });
      toast.success(`裂变预览完成：${res.submitted} 条草稿将生成，${res.skipped} 条跳过`);
      onSuccess?.();
    } catch (error: unknown) {
      logger.error('脚本裂变失败', error);
      const err = error as { response?: { data?: { error?: { message?: string } } } };
      toast.error(err.response?.data?.error?.message || '脚本裂变失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (submitting) return;
    setResult(null);
    onClose();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-background shadow-lg border border-border">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="size-5" />
            </div>
            <div>
              <h3 className="text-lg font-semibold tracking-tight text-foreground flex items-center gap-2">
                脚本裂变
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-secondary text-muted-foreground">
                  规划中
                </span>
              </h3>
              <p className="text-xs text-muted-foreground">
                基于母本脚本跨类目改写为变体草稿（暂未启用）
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            disabled={submitting}
            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50"
            aria-label="关闭"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5 max-h-[65vh] overflow-y-auto relative">
          {/* 规划中提示 */}
          <div className="flex items-start gap-2 p-3 rounded-md bg-muted/50 border border-border">
            <AlertCircle className="size-4 text-muted-foreground shrink-0 mt-0.5" />
            <div className="text-xs text-muted-foreground space-y-1">
              <p className="font-medium text-foreground">规划中·暂未启用</p>
              <p>该功能尚未接入模型，界面为预发布预览，正式上线后可使用。</p>
            </div>
          </div>

          <div className="opacity-60 pointer-events-none select-none">
          {/* 已选母本 */}
          <div>
            <label className={labelClass}>
              已选母本脚本 <span className="text-foreground font-medium">{selectedScripts.length}</span> 条
            </label>
            <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto p-2 bg-surface/50 rounded-md border border-border">
              {selectedScripts.length === 0 ? (
                <span className="text-xs text-muted-foreground">请先在列表中勾选母本脚本</span>
              ) : (
                selectedScripts.map((s: ScriptListItem) => (
                  <div
                    key={s.id}
                    className="flex items-center gap-1.5 px-2 py-1 bg-background border border-border rounded-md text-xs"
                  >
                    <span className="font-mono text-foreground">{s.code}</span>
                    <span className="text-muted-foreground truncate max-w-[120px]">{s.title || s.category}</span>
                    <Tag color="gray" className="!text-[10px] !py-0 !px-1.5">
                      {s.category}
                    </Tag>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 目标类目 */}
          <div>
            <label className={labelClass}>目标类目 <span className="text-red-500">*</span></label>
            <select
              className={selectClass}
              value={targetCategory}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setTargetCategory(e.target.value)}
            >
              <option value="">请选择目标类目</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* 变体数 */}
            <div>
              <label className={labelClass}>每个母本变体数 <span className="text-red-500">*</span></label>
              <input
                type="number"
                min={1}
                max={20}
                className={inputClass}
                value={variantCount}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setVariantCount(Number(e.target.value))}
              />
            </div>
            {/* 市场 */}
            <div>
              <label className={labelClass}>目标市场</label>
              <select
                className={selectClass}
                value={market}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setMarket(e.target.value)}
              >
                {MARKET_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
            {/* 裂变维度 */}
            <div>
              <label className={labelClass}>裂变维度</label>
              <select
                className={selectClass}
                value={variantDimension}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setVariantDimension(e.target.value)}
              >
                {FISSION_DIMENSIONS.map((d) => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* 提示 */}
          <div className="flex items-start gap-2 p-3 rounded-md bg-muted/50 border border-border">
            <AlertCircle className="size-4 text-tag-yellow shrink-0 mt-0.5" />
            <div className="text-xs text-muted-foreground space-y-1">
              <p>裂变产物默认草稿态，不直接发布；可在列表中筛选「草稿」查看。</p>
              <p>当前为接口空跑校验模式（dryRun），不触发付费 AI 生成，仅验证链路。</p>
              <p>不兼容的钩子类型会自动跳过，详见裂变结果。</p>
            </div>
          </div>

          {/* 结果 */}
          {result && (
            <div className="border border-border rounded-lg p-4 bg-surface/30 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-medium text-foreground">裂变预览结果</h4>
                <div className="flex gap-2 text-xs">
                  <Tag color="green">将生成 {result.submitted} 条</Tag>
                  <Tag color="gray">跳过 {result.skipped} 条</Tag>
                </div>
              </div>
              {result.skippedReasons.length > 0 && (
                <div className="max-h-40 overflow-y-auto space-y-1.5">
                  <p className="text-xs text-muted-foreground">跳过明细：</p>
                  {result.skippedReasons.map((item, idx: number) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 text-xs py-1.5 px-2 rounded-md bg-background border border-border"
                    >
                      <AlertCircle className="size-3.5 text-tag-yellow shrink-0" />
                      <span className="font-mono text-foreground">{item.scriptCode}</span>
                      <span className="text-muted-foreground ml-auto truncate">{item.reason}</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-muted-foreground">
                * 以上为 dry-run 预览。确认数量后切换为正式生成模式即可批量产出。
              </p>
            </div>
          )}
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-border">
          <button
            onClick={handleClose}
            className="px-4 py-2 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
          >
            关闭
          </button>
          <button
            onClick={() => toast.info('该功能尚未接入模型，敬请期待')}
            disabled={true}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-primary text-primary-foreground opacity-50 cursor-not-allowed"
          >
            <Sparkles className="size-4" />
            开始裂变（空跑）
          </button>
        </div>
      </div>
    </div>
  );
};

export default FissionDialog;
