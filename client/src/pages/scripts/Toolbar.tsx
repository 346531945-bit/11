import React from 'react';
import { Sparkles, Wand2, GitBranch } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@client/src/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import {
  SCRIPT_SOURCES,
  SCRIPT_SOURCE_LABELS,
  SCRIPT_QUALITIES,
  SCRIPT_QUALITY_LABELS,
  MARKETS,
  MARKET_LABELS,
} from '@shared/api.interface';
import { HOOK_TYPES, DURATION_RANGES } from './scripts-types';

export interface ToolbarProps {
  filterSource: string;
  onFilterSourceChange: (val: string) => void;
  filterCategory: string;
  onFilterCategoryChange: (val: string) => void;
  filterMarket: string;
  onFilterMarketChange: (val: string) => void;
  filterHookType: string;
  onFilterHookTypeChange: (val: string) => void;
  filterDurationRange: string;
  onFilterDurationRangeChange: (val: string) => void;
  filterQuality: string;
  onFilterQualityChange: (val: string) => void;
  filterKeyword: string;
  onFilterKeywordChange: (val: string) => void;
  categories: Array<{ id: string; name: string }>;
  categoriesLoading: boolean;
  resultCount: number;
  onReset: () => void;
  onCreateClick: () => void;
  fillTranslationLoading: boolean;
  onFillTranslation: () => void;
  batchLocalizeLoading: boolean;
  onBatchLocalize: () => void;
  onFissionClick: () => void;
  fissionDisabled?: boolean;
}

const Toolbar: React.FC<ToolbarProps> = ({
  filterSource,
  onFilterSourceChange,
  filterCategory,
  onFilterCategoryChange,
  filterMarket,
  onFilterMarketChange,
  filterHookType,
  onFilterHookTypeChange,
  filterDurationRange,
  onFilterDurationRangeChange,
  filterQuality,
  onFilterQualityChange,
  filterKeyword,
  onFilterKeywordChange,
  categories,
  categoriesLoading,
  resultCount,
  onReset,
  onCreateClick,
  fillTranslationLoading,
  onFillTranslation,
  batchLocalizeLoading,
  onBatchLocalize,
  onFissionClick,
  fissionDisabled = false,
}) => {
  return (
    <div className="bg-card border border-border rounded-lg p-4 mb-4">
      <div className="flex flex-wrap items-end gap-3">
        {/* 来源 */}
        <div className="flex flex-col gap-1.5 min-w-[140px] flex-1">
          <label className="text-xs text-muted-foreground">来源</label>
          <Select value={filterSource} onValueChange={onFilterSourceChange}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="全部" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">全部</SelectItem>
              {SCRIPT_SOURCES.map((src) => (
                <SelectItem key={src} value={src}>
                  {SCRIPT_SOURCE_LABELS[src]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* 适配类目 */}
        <div className="flex flex-col gap-1.5 min-w-[160px] flex-1">
          <label className="text-xs text-muted-foreground">适配类目</label>
          <Select value={filterCategory} onValueChange={onFilterCategoryChange}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="全部" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">全部</SelectItem>
              {categoriesLoading ? (
                <SelectItem value="" disabled>加载中...</SelectItem>
              ) : (
                categories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.name}>
                    {cat.name}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>

        {/* 语言/市场 */}
        <div className="flex flex-col gap-1.5 min-w-[140px] flex-1">
          <label className="text-xs text-muted-foreground">语言/市场</label>
          <Select value={filterMarket} onValueChange={onFilterMarketChange}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="全部" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">全部</SelectItem>
              {MARKETS.map((m) => (
                <SelectItem key={m} value={m}>
                  {MARKET_LABELS[m]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* 钩子类型 */}
        <div className="flex flex-col gap-1.5 min-w-[160px] flex-1">
          <label className="text-xs text-muted-foreground">钩子类型</label>
          <Select value={filterHookType} onValueChange={onFilterHookTypeChange}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="全部" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">全部</SelectItem>
              {HOOK_TYPES.map((ht) => (
                <SelectItem key={ht} value={ht}>
                  {ht}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* 时长区间 */}
        <div className="flex flex-col gap-1.5 min-w-[140px] flex-1">
          <label className="text-xs text-muted-foreground">时长区间</label>
          <Select value={filterDurationRange} onValueChange={onFilterDurationRangeChange}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="全部" />
            </SelectTrigger>
            <SelectContent>
              {DURATION_RANGES.map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* 质量等级 */}
        <div className="flex flex-col gap-1.5 min-w-[140px] flex-1">
          <label className="text-xs text-muted-foreground">质量等级</label>
          <Select value={filterQuality} onValueChange={onFilterQualityChange}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="全部" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">全部</SelectItem>
              {SCRIPT_QUALITIES.map((q) => (
                <SelectItem key={q} value={q}>
                  {SCRIPT_QUALITY_LABELS[q]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* 关键词搜索 */}
        <div className="flex flex-col gap-1.5 min-w-[180px] flex-1 md:flex-2">
          <label className="text-xs text-muted-foreground">关键词搜索</label>
          <input
            type="text"
            value={filterKeyword}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              onFilterKeywordChange(e.target.value)
            }
            placeholder="搜索脚本编号、类目..."
            className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none transition-colors h-9"
          />
        </div>

        {/* 重置按钮 */}
        <button
          onClick={onReset}
          className="h-9 px-4 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors whitespace-nowrap"
        >
          重置
        </button>

        {/* 补全中文翻译按钮 */}
        <Button
          variant="outline"
          size="sm"
          onClick={onFillTranslation}
          disabled={fillTranslationLoading}
          className="whitespace-nowrap"
        >
          <Sparkles className="w-4 h-4 mr-1.5" />
          {fillTranslationLoading ? '补全中...' : '补全中文翻译'}
        </Button>

        {/* 批量生成越南语 */}
        <Button
          variant="outline"
          size="sm"
          onClick={onBatchLocalize}
          disabled={batchLocalizeLoading}
          className="whitespace-nowrap"
        >
          <Wand2 className="w-4 h-4 mr-1.5" />
          批量生成越南语
        </Button>

        {/* 脚本裂变 */}
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            toast.info('该功能尚未接入模型，敬请期待');
          }}
          disabled={true}
          className="whitespace-nowrap opacity-60"
          title="规划中·暂未启用"
        >
          <GitBranch className="w-4 h-4 mr-1.5" />
          脚本裂变
          <span className="ml-1.5 text-[10px] font-mono text-muted-foreground">
            规划中
          </span>
        </Button>

        {/* 结果数 */}
        <div className="ml-auto text-sm text-muted-foreground whitespace-nowrap">
          共 <span className="text-foreground font-medium">{resultCount}</span> 条
        </div>
      </div>
    </div>
  );
};

export default Toolbar;
