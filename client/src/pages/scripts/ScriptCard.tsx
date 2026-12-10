import React from 'react';
import {
  ChevronRight,
  ChevronDown,
  Pencil,
  Trash2,
} from 'lucide-react';
import Tag from '@client/src/components/ui/Tag';
import {
  SCRIPT_SOURCE_LABELS,
  SCRIPT_QUALITY_LABELS,
  MARKETS,
  MARKET_LABELS,
} from '@shared/api.interface';
import type { Script, ScriptListItem } from '@shared/api.interface';
import { sourceColor, qualityColor, statusColor, SCRIPT_STATUS_LABELS } from './scripts-types';
import ScriptDetail from './components/ScriptDetail';

/** hookType 常见取值的中文标签映射 */
const HOOK_TYPE_LABELS: Record<string, string> = {
  pain: '痛点开场',
  question: '提问开场',
  scene: '场景开场',
  benefit: '利益开场',
  effect: '效果展示开场',
  price: '价格开场',
  compare: '对比开场',
  '痛点开场': '痛点开场',
  '提问开场': '提问开场',
  '场景代入开场': '场景开场',
  '效果展示开场': '效果展示开场',
  '价格开场': '价格开场',
  '对比开场': '对比开场',
};

function getHookTypeLabel(hookType: string): string {
  if (!hookType) return '—';
  return HOOK_TYPE_LABELS[hookType] || hookType;
}

function getMarketLabel(market: string): string {
  if (!market) return '—';
  return (MARKET_LABELS as Record<string, string>)[market] || market;
}

function dashIfEmpty(value: string | null | undefined): string {
  if (value === undefined || value === null || value === '') return '—';
  return value;
}

export interface ScriptCardProps {
  script: ScriptListItem;
  detail?: Script | null;
  detailLoading?: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onEdit: (script: ScriptListItem) => void;
  onDelete: (script: ScriptListItem) => void;
  isSelected?: boolean;
  onSelect?: (selected: boolean) => void;
  selectable?: boolean;
  onRefreshDetail?: () => void;
}

const ScriptCard: React.FC<ScriptCardProps> = ({
  script,
  detail,
  detailLoading = false,
  isExpanded,
  onToggleExpand,
  onEdit,
  onDelete,
  isSelected = false,
  onSelect,
  selectable = false,
  onRefreshDetail,
}) => {
  const scriptAny = script as ScriptListItem & {
    masterStructureShotCount?: string | null;
    masterStructureLensLanguage?: string | null;
    masterStructureTransitionStyle?: string | null;
    masterStructureBgmStyle?: string | null;
    localNationality?: string | null;
    localNarrationLanguage?: string | null;
    localSubtitleLanguage?: string | null;
    localCharacterSetting?: string | null;
    localSceneStyle?: string | null;
    shots?: Array<unknown>;
  };

  const shotCountRaw = scriptAny.masterStructureShotCount
    ?? (scriptAny as { shots?: Array<unknown> }).shots?.length?.toString()
    ?? '';
  const shotCount = shotCountRaw ? Number(shotCountRaw) : null;

  // 段一：国家与语言
  const section1Parts = [
    getMarketLabel(script.market),
    dashIfEmpty(scriptAny.localNationality),
    `口播${dashIfEmpty(scriptAny.localNarrationLanguage)}`,
    `字幕${dashIfEmpty(scriptAny.localSubtitleLanguage)}`,
  ];
  const section1Text = section1Parts.join(' · ');

  // 段二：人物形象
  const characterSettingRaw = scriptAny.localCharacterSetting || '';
  const characterSettingShort = characterSettingRaw.length > 10
    ? characterSettingRaw.slice(0, 10) + '…'
    : characterSettingRaw;
  const section2Parts = script.characterName
    ? [script.characterName, dashIfEmpty(characterSettingShort), dashIfEmpty(scriptAny.localSceneStyle)]
    : ['未绑定人物', dashIfEmpty(characterSettingShort), dashIfEmpty(scriptAny.localSceneStyle)];
  const section2Text = section2Parts.join(' · ');

  // 段三：分镜与参数
  const section3Parts = [
    shotCount != null && !Number.isNaN(shotCount) ? `${shotCount}镜` : '—镜',
    `${script.duration || '—'}s`,
    dashIfEmpty(scriptAny.masterStructureLensLanguage),
    dashIfEmpty(scriptAny.masterStructureTransitionStyle),
    getHookTypeLabel(script.hookType),
  ];
  const section3Text = section3Parts.join(' · ');

  const handleCheckboxClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSelect?.(!isSelected);
  };

  return (
    <div>
      {/* Main row */}
      <div
        className={`grid ${selectable ? 'grid-cols-[40px_40px_1fr] md:grid-cols-[40px_40px_100px_64px_minmax(340px,1.4fr)_84px_64px_minmax(100px,1fr)_56px_56px_80px]' : 'grid-cols-[40px_1fr] md:grid-cols-[40px_100px_64px_minmax(340px,1.4fr)_84px_64px_minmax(100px,1fr)_56px_56px_80px]'} gap-3 px-4 py-3 items-start cursor-pointer hover:bg-muted/30 transition-colors text-sm ${isSelected ? 'bg-primary/5' : ''}`}
        onClick={onToggleExpand}
      >
        <div className="text-muted-foreground flex items-center">
          {isExpanded ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronRight className="w-4 h-4" />
          )}
        </div>

        {selectable && (
          <div className="flex items-center" onClick={handleCheckboxClick}>
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => {}}
              className="size-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
              aria-label={`选择脚本 ${script.code}`}
            />
          </div>
        )}

        <div className="font-mono text-foreground font-medium col-span-1 md:col-span-1 flex items-center gap-1.5 flex-wrap">
          {script.code}
          {script.variantNo != null && (
            <Tag color="gray" className="!text-[10px] !py-0 !px-1.5">
              变体 #{script.variantNo}
            </Tag>
          )}
        </div>

        <div className="hidden md:flex items-center justify-center">
          <Tag color={sourceColor(script.source)}>
            {SCRIPT_SOURCE_LABELS[
              script.source as keyof typeof SCRIPT_SOURCE_LABELS
            ] || script.source}
          </Tag>
        </div>

        {/* 三段式展示区（真实字段） */}
        <div className="hidden md:flex flex-col gap-y-1.5 py-0.5 min-w-0">
          <div className="flex items-center gap-1 min-w-0 truncate" title={section1Text}>
            <span className="text-xs font-semibold text-foreground shrink-0">国家与语言</span>
            <span className="text-xs text-muted-foreground truncate">{section1Parts.join(' · ')}</span>
          </div>
          <div className="flex items-center gap-1 min-w-0 truncate" title={section2Text}>
            <span className="text-xs font-semibold text-foreground shrink-0">人物形象</span>
            <span className="text-xs text-muted-foreground truncate">{section2Parts.join(' · ')}</span>
          </div>
          <div className="flex items-center gap-1 min-w-0 truncate" title={section3Text}>
            <span className="text-xs font-semibold text-foreground shrink-0">分镜参数</span>
            <span className="text-xs text-muted-foreground truncate">{section3Parts.join(' · ')}</span>
          </div>
        </div>

        <div className="hidden md:block text-foreground truncate">
          {script.category}
        </div>

        <div className="hidden md:flex items-center justify-start">
          {MARKETS.includes(script.market as (typeof MARKETS)[number]) ? (
            <Tag color="blue">
              {MARKET_LABELS[script.market as keyof typeof MARKET_LABELS]}
            </Tag>
          ) : (
            <span className="text-foreground text-xs">{script.market}</span>
          )}
        </div>

        <div className="hidden md:block text-foreground truncate">
          {script.title || <span className="text-muted-foreground italic text-xs">-- 待补充 --</span>}
        </div>

        <div className="hidden md:block text-foreground text-xs">
          {shotCount != null ? `${shotCount}镜` : '-'}
        </div>

        <div className="hidden md:flex items-center justify-start">
          <Tag color={qualityColor(script.quality)}>
            {SCRIPT_QUALITY_LABELS[
              script.quality as keyof typeof SCRIPT_QUALITY_LABELS
            ] || script.quality}
          </Tag>
        </div>

        <div className="hidden md:flex items-center justify-end gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onEdit(script);
            }}
            className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors"
            aria-label="编辑脚本"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete(script);
            }}
            className="p-1.5 text-muted-foreground hover:text-red-400 hover:bg-red-500/10 rounded-md transition-colors"
            aria-label="删除脚本"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mobile meta row */}
      <div
        className="md:hidden px-4 pb-3 text-xs text-muted-foreground flex flex-wrap gap-2 cursor-pointer"
        onClick={onToggleExpand}
      >
        <Tag color={sourceColor(script.source)}>
          {SCRIPT_SOURCE_LABELS[
            script.source as keyof typeof SCRIPT_SOURCE_LABELS
          ] || script.source}
        </Tag>
        <span>{script.category}</span>
        <span>·</span>
        {MARKETS.includes(script.market as (typeof MARKETS)[number]) ? (
          <Tag color="blue">
            {MARKET_LABELS[script.market as keyof typeof MARKET_LABELS]}
          </Tag>
        ) : (
          <span>{script.market}</span>
        )}
        <span>·</span>
        <span>{shotCount != null ? `${shotCount} 镜` : '-'}</span>
        <Tag color={qualityColor(script.quality)}>
          {SCRIPT_QUALITY_LABELS[
            script.quality as keyof typeof SCRIPT_QUALITY_LABELS
          ] || script.quality}
        </Tag>
      </div>

      {/* Mobile 三段式预览（真实字段） */}
      <div
        className="md:hidden px-4 pb-3 space-y-1.5 cursor-pointer"
        onClick={onToggleExpand}
      >
        <div className="flex items-center gap-1 min-w-0 truncate" title={section1Text}>
          <span className="text-xs font-semibold text-foreground shrink-0">国家与语言</span>
          <span className="text-xs text-muted-foreground truncate">{section1Parts.join(' · ')}</span>
        </div>
        <div className="flex items-center gap-1 min-w-0 truncate" title={section2Text}>
          <span className="text-xs font-semibold text-foreground shrink-0">人物形象</span>
          <span className="text-xs text-muted-foreground truncate">{section2Parts.join(' · ')}</span>
        </div>
        <div className="flex items-center gap-1 min-w-0 truncate" title={section3Text}>
          <span className="text-xs font-semibold text-foreground shrink-0">分镜参数</span>
          <span className="text-xs text-muted-foreground truncate">{section3Parts.join(' · ')}</span>
        </div>
      </div>

      <div className="md:hidden px-4 pb-3 flex justify-end gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onEdit(script);
            }}
            className="p-1 text-muted-foreground hover:text-foreground"
            aria-label="编辑"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete(script);
            }}
            className="p-1 text-muted-foreground hover:text-red-400"
            aria-label="删除"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

      {/* Expanded detail panel */}
      {isExpanded && detail && <ScriptDetail script={detail} onPublishCopyGenerated={onRefreshDetail} />}
      {isExpanded && detailLoading && (
        <div className="px-4 py-8 bg-muted/20 border-t border-border text-center text-sm text-muted-foreground">
          加载详情中...
        </div>
      )}
      {isExpanded && !detail && !detailLoading && (
        <div className="px-4 py-8 bg-muted/20 border-t border-border text-center text-sm text-muted-foreground">
          暂无详情数据
        </div>
      )}
    </div>
  );
};

export default ScriptCard;
