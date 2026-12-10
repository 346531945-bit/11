import React from 'react';
import { Globe, Film, Target, Tag as TagIcon, ExternalLink, Sparkles, Loader2, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react';
import type { Script, ScriptListItem, Product } from '@shared/api.interface';
import { MARKET_LABELS } from '@shared/api.interface';
import Tag from '@client/src/components/ui/Tag';
import Image from '@client/src/components/ui/image';
import { sourceColor, qualityColor, sourceLabel, qualityLabel } from '../flow-utils';
import { Button } from '@client/src/components/ui/button';
import { Badge } from '@client/src/components/ui/badge';

interface Step3ScriptSelectProps {
  scripts: ScriptListItem[];
  loading: boolean;
  selectedId: string | null;
  onSelect: (script: Script | ScriptListItem | null) => void;
  selectedProduct: Product | null;
  scriptsFallback: boolean;
  products: Product[];
  matchLoading?: boolean;
  matchResult?: { matched: boolean; script?: Script; reason?: string } | null;
  onRematch?: () => void;
}

const Step3ScriptSelect: React.FC<Step3ScriptSelectProps> = ({
  scripts,
  loading,
  selectedId,
  onSelect,
  selectedProduct,
  scriptsFallback,
  products,
  matchLoading = false,
  matchResult = null,
  onRematch,
}) => {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        <div className="flex items-center gap-3">
          <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span>匹配脚本中...</span>
        </div>
      </div>
    );
  }

  if (scripts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-4">
        <div className="text-5xl">📭</div>
        <p className="text-base font-medium text-foreground">
          {scriptsFallback ? '暂无匹配脚本' : '暂无匹配脚本'}
        </p>
        <p className="text-sm text-center max-w-md">
          {scriptsFallback
            ? '当前产品类目「' + (selectedProduct?.category || '') + '」暂无匹配脚本，也暂无全市场兜底脚本可用。'
            : '当前产品类目「' + (selectedProduct?.category || '') + '」暂无可用脚本。请先前往脚本库创建脚本，或使用 AI 生成新脚本。'}
        </p>
        <div className="flex items-center gap-3 mt-2">
          <button
            type="button"
            onClick={() => {
              window.open('/scripts', '_blank');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-primary-foreground bg-primary rounded-md hover:opacity-90 transition-opacity"
          >
            <Sparkles className="w-4 h-4" />
            去脚本库创建
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          创建完成后返回本页面即可选择对应脚本
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* AI 自动匹配状态 */}
      {matchLoading && (
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-5 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto mb-3" />
          <h3 className="text-base font-semibold text-foreground mb-1">
            AI 正在为你匹配最优脚本...
          </h3>
          <p className="text-sm text-muted-foreground">
            基于产品信息和市场特点，智能推荐最合适的脚本结构
          </p>
        </div>
      )}

      {/* 匹配成功结果 */}
      {!matchLoading && matchResult?.matched && matchResult.script && !selectedId && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-5">
          <div className="flex items-start justify-between mb-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-green-400 flex-shrink-0" />
              <h3 className="text-base font-semibold text-foreground">AI 已为你匹配最优脚本</h3>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={onRematch}
              className="gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              重新匹配
            </Button>
          </div>
          <div className="bg-background/50 rounded-lg p-4 border border-border">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-semibold text-foreground mb-1">
                  {matchResult.script.title || matchResult.script.code}
                </h4>
                <div className="flex flex-wrap gap-2 mb-2">
                  {matchResult.script.hookType && (
                    <Badge variant="outline" className="text-[10px] bg-primary/5">
                      {matchResult.script.hookType}
                    </Badge>
                  )}
                  {matchResult.script.quality && (
                    <Badge variant="outline" className="text-[10px] bg-blue-500/10 text-blue-400 border-blue-500/30">
                      {matchResult.script.quality}
                    </Badge>
                  )}
                  {matchResult.script.masterStructure?.shotCount != null && (
                    <Badge variant="secondary" className="text-[10px]">
                      {matchResult.script.masterStructure.shotCount} 镜
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground line-clamp-2">
                  {matchResult.script.description || matchResult.script.fullNarration || ''}
                </p>
              </div>
              <Button
                onClick={() => onSelect(matchResult.script!)}
                className="flex-shrink-0"
              >
                选用此脚本
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 匹配失败且正在生成 */}
      {!matchLoading && matchResult && !matchResult.matched && !selectedId && (
        <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-5">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-5 h-5 text-yellow-400 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <h3 className="text-base font-semibold text-foreground mb-1">
                未找到完全匹配的脚本
              </h3>
              <p className="text-sm text-muted-foreground mb-3">
                {matchResult.reason || 'AI 正在为你生成定制脚本...'}
              </p>
              {onRematch && (
                <Button variant="outline" size="sm" onClick={onRematch} className="gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5" />
                  重新匹配
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 已选脚本时隐藏匹配区，手动选择入口 */}
      {selectedId && matchResult?.matched && matchResult.script && (
        <div className="text-right">
          <Button
            variant="ghost"
            size="sm"
            onClick={onRematch}
            className="text-xs text-muted-foreground hover:text-foreground h-7 px-2"
          >
            <RefreshCw className="w-3 h-3 mr-1" />
            重新匹配脚本
          </Button>
        </div>
      )}

      {scriptsFallback && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 text-sm text-amber-200 mb-2">
          ⚠️ 当前类目「{selectedProduct?.category}」在该市场暂无专用脚本，以下为跨市场推荐脚本
        </div>
      )}
      {scripts.map((script: ScriptListItem) => {
        const isSelected = selectedId === script.id;
        const relatedProduct = products.find(
          (p: Product) => p.code === script.relatedProductCode,
        );
        const coverImage = relatedProduct?.refImages?.[0];
        const categoryName = relatedProduct?.category || script.category;
        const scriptAny = script as { shotCount?: number; masterStructure?: { shotCount?: number } };
        const shotCount = scriptAny.shotCount ?? scriptAny.masterStructure?.shotCount;

        return (
          <button
            key={script.id}
            type="button"
            onClick={() => onSelect(script)}
            className={`w-full text-left bg-card border rounded-lg overflow-hidden transition-all ${
              isSelected
                ? 'border-primary ring-2 ring-primary/30'
                : 'border-border hover:border-primary/50'
            }`}
          >
            <div className="flex flex-col sm:flex-row">
              {/* 封面图 */}
              <div className="w-full sm:w-44 sm:flex-shrink-0 aspect-video sm:aspect-auto bg-muted relative overflow-hidden">
                {coverImage ? (
                  <Image
                    src={coverImage}
                    alt={script.code}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-muted to-secondary text-muted-foreground">
                    <span className="text-3xl mb-1">📜</span>
                    <span className="text-[10px] opacity-70">暂无封面</span>
                  </div>
                )}
                {isSelected && (
                  <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold">
                    ✓
                  </div>
                )}
              </div>

              {/* 文字信息 */}
              <div className="flex-1 p-3 sm:p-4 flex flex-col justify-between min-h-0">
                <div className="space-y-2">
                  {/* 第一行：编号 + 来源 Tag + 质量 Tag */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-foreground">
                      {script.code}
                    </span>
                    <Tag color={sourceColor(script.source)}>
                      {sourceLabel(script.source)}
                    </Tag>
                    <Tag color={qualityColor(script.quality)}>
                      {qualityLabel(script.quality)}
                    </Tag>
                  </div>

                  {/* 第二行：类目 + 市场 */}
                  <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <TagIcon className="w-3 h-3 flex-shrink-0" />
                      <span>类目：</span>
                      <span className="text-foreground">
                        {categoryName || '—'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Globe className="w-3 h-3 flex-shrink-0" />
                      <span>市场：</span>
                      <span className="text-foreground">
                        {MARKET_LABELS[script.market as keyof typeof MARKET_LABELS] || script.market || '—'}
                      </span>
                    </div>
                  </div>

                  {/* 第三行：分镜数 + 钩子类型 */}
                  <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <Film className="w-3 h-3 flex-shrink-0" />
                      <span>分镜数：</span>
                      <span className="text-foreground">
                        {shotCount != null ? `${shotCount} 镜` : '—'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Target className="w-3 h-3 flex-shrink-0" />
                      <span>钩子：</span>
                      <span className="text-foreground">
                        {script.hookType || '—'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 底部：描述摘要 */}
                <div className="flex items-start gap-1.5 text-xs text-muted-foreground pt-2 mt-2 border-t border-border/50">
                  <span className="line-clamp-2 text-foreground/80">
                    {script.description || '暂无描述'}
                  </span>
                </div>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};

export default Step3ScriptSelect;
