import React from 'react';
import { Plus } from 'lucide-react';
import SectionTitle from '@client/src/components/ui/SectionTitle';
import type {
  ScriptFormState,
  ScriptShot,
  MasterStructure,
  Localization,
} from '../scripts-types';
import { MARKETS, MARKET_LABELS } from '@shared/api.interface';
import { inputClass, labelClass, selectClass } from '../scripts-types';

interface CollapsibleSectionProps {
  title: string;
  subtitle: string;
  filled: number;
  total: number;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

function CollapsibleSection({
  title,
  subtitle,
  filled,
  total,
  isOpen,
  onToggle,
  children,
}: CollapsibleSectionProps): React.ReactElement {
  return (
    <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-muted/20 transition-colors"
      >
        <div>
          <h3 className="text-base font-semibold text-foreground tracking-tight">
            {title}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-muted-foreground">
            已填 {filled}/{total}
          </span>
          <Plus
            className={`w-4 h-4 text-muted-foreground transition-transform ${isOpen ? 'rotate-45' : ''}`}
          />
        </div>
      </button>
      {isOpen && (
        <div className="px-6 pb-6 pt-2 border-t border-border">
          {children}
        </div>
      )}
    </div>
  );
}

export interface ManualUploadFormProps {
  formState: ScriptFormState;
  editingScript: boolean;
  categories: Array<{ id: string; name: string }>;
  categoriesLoading: boolean;
  onUpdateField: <K extends keyof ScriptFormState>(
    key: K,
    value: ScriptFormState[K],
  ) => void;
  onUpdateMasterField: <K extends keyof MasterStructure>(
    key: K,
    value: MasterStructure[K],
  ) => void;
  onUpdateLocalizationField: <K extends keyof Localization>(
    key: K,
    value: Localization[K],
  ) => void;
  onAddShot: () => void;
  onRemoveShot: (index: number) => void;
  onUpdateShotField: (index: number, key: keyof ScriptShot, value: string) => void;
}

const ManualUploadForm: React.FC<ManualUploadFormProps> = ({
  formState,
  editingScript,
  categories,
  categoriesLoading,
  onUpdateField,
  onUpdateMasterField,
  onUpdateLocalizationField,
  onAddShot,
  onRemoveShot,
  onUpdateShotField,
}) => {
  const [section1Open, setSection1Open] = React.useState(true);
  const [section2Open, setSection2Open] = React.useState(true);
  const [section3Open, setSection3Open] = React.useState(true);

  // 段一：国家与语言字段
  const section1Fields = [
    formState.market,
    formState.localization.nationality,
    formState.localization.narrationLanguage,
    formState.localization.subtitleLanguage,
    formState.localization.subtitleStyle,
    formState.localization.subtitleAnimation,
    formState.localization.speechRate,
  ];
  const section1Filled = section1Fields.filter((v: string): boolean => v !== undefined && v !== null && v !== '').length;
  const section1Total = section1Fields.length;

  // 段二：人物形象字段
  const section2Fields = [
    formState.characterName,
    formState.localization.characterSetting,
    formState.localization.sceneStyle,
    formState.localization.voiceTimbre,
  ];
  const section2Filled = section2Fields.filter((v: string): boolean => v !== undefined && v !== null && v !== '').length;
  const section2Total = section2Fields.length;

  // 段三：分镜与其他参数字段
  const section3Fields = [
    formState.hookType,
    formState.masterStructure.shotCount,
    formState.duration,
    formState.masterStructure.lensLanguage,
    formState.masterStructure.transitionStyle,
    formState.masterStructure.bgmStyle,
    formState.masterStructure.kenBurns !== undefined ? 'set' : '',
  ];
  const section3Filled = section3Fields.filter((v: string | boolean): boolean => v !== undefined && v !== null && v !== '').length;
  const section3Total = section3Fields.length;

  return (
    <>
      {/* 基础信息 */}
      <div>
        <SectionTitle>基础信息</SectionTitle>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {editingScript && (
            <div>
              <label className={labelClass}>脚本编号</label>
              <input
                type="text"
                value={formState.code}
                disabled
                className={`${inputClass} cursor-not-allowed opacity-60`}
              />
            </div>
          )}
          {!editingScript && (
            <div>
              <label className={labelClass}>脚本编号</label>
              <div className={`${inputClass} text-muted-foreground italic`}>
                保存后由系统自动生成
              </div>
            </div>
          )}
          <div>
            <label className={labelClass}>适配类目 *</label>
            <select
              value={formState.category}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                onUpdateField('category', e.target.value)
              }
              className={inputClass}
            >
              {categoriesLoading
                ? <option value="">加载中...</option>
                : <option value="">请选择类目</option>}
              {categories.map((cat) => (
                <option key={cat.id} value={cat.name}>{cat.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>质量等级</label>
            <select
              value={formState.quality}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                onUpdateField('quality', e.target.value)
              }
              className={selectClass}
            >
              <option value="优质">优质</option>
              <option value="普通">普通</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>脚本标题 *</label>
            <input
              type="text"
              value={formState.title}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateField('title', e.target.value)
              }
              className={inputClass}
              placeholder="请输入脚本标题"
            />
          </div>
          <div>
            <label className={labelClass}>状态</label>
            <select
              value={formState.status}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                onUpdateField('status', e.target.value)
              }
              className={selectClass}
            >
              <option value="draft">草稿</option>
              <option value="completed">已完成</option>
              <option value="produced">已投产</option>
            </select>
          </div>
          <div className="col-span-1 md:col-span-2">
            <label className={labelClass}>脚本描述</label>
            <textarea
              value={formState.description}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                onUpdateField('description', e.target.value)
              }
              rows={3}
              className={`${inputClass} resize-none`}
              placeholder="脚本的简要描述或备注"
            />
          </div>
          <div className="col-span-1 md:col-span-2">
            <label className={labelClass}>参考视频说明</label>
            <textarea
              value={formState.referenceVideo}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                onUpdateField('referenceVideo', e.target.value)
              }
              rows={2}
              className={`${inputClass} resize-none`}
              placeholder="参考视频的来源、亮点或备注说明"
            />
          </div>
          <div className="col-span-1 md:col-span-2">
            <label className={labelClass}>参考视频链接</label>
            <input
              type="text"
              value={formState.referenceVideoUrl}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateField('referenceVideoUrl', e.target.value)
              }
              className={inputClass}
              placeholder="https://..."
            />
          </div>
        </div>
      </div>

      {/* 段一：国家与语言 */}
      <CollapsibleSection
        title="段一 · 国家与语言"
        subtitle="市场适配与语言本地化参数"
        filled={section1Filled}
        total={section1Total}
        isOpen={section1Open}
        onToggle={() => setSection1Open(!section1Open)}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>市场（国家）</label>
            <select
              value={formState.market}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                onUpdateField('market', e.target.value)
              }
              className={selectClass}
            >
              {MARKETS.map((m) => (
                <option key={m} value={m}>
                  {MARKET_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>国籍</label>
            <input
              type="text"
              value={formState.localization.nationality}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateLocalizationField('nationality', e.target.value)
              }
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>对白语言（旁白）</label>
            <input
              type="text"
              value={formState.localization.narrationLanguage}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateLocalizationField('narrationLanguage', e.target.value)
              }
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>字幕语言</label>
            <input
              type="text"
              value={formState.localization.subtitleLanguage}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateLocalizationField('subtitleLanguage', e.target.value)
              }
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>字幕样式</label>
            <input
              type="text"
              value={formState.localization.subtitleStyle}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateLocalizationField('subtitleStyle', e.target.value)
              }
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>字幕动画</label>
            <input
              type="text"
              value={formState.localization.subtitleAnimation || ''}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateLocalizationField('subtitleAnimation', e.target.value)
              }
              className={inputClass}
              placeholder="如 fade / typewriter / pop"
            />
          </div>
          <div>
            <label className={labelClass}>语速</label>
            <input
              type="text"
              value={formState.localization.speechRate}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateLocalizationField('speechRate', e.target.value)
              }
              className={inputClass}
              placeholder="如 1.0 / 1.2"
            />
          </div>
        </div>
      </CollapsibleSection>

      {/* 段二：人物形象 */}
      <CollapsibleSection
        title="段二 · 人物形象"
        subtitle="人物形象与场景呈现设定"
        filled={section2Filled}
        total={section2Total}
        isOpen={section2Open}
        onToggle={() => setSection2Open(!section2Open)}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>关联人物名称</label>
            <input
              type="text"
              value={formState.characterName}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateField('characterName', e.target.value)
              }
              className={inputClass}
              placeholder="选择或输入人物名称"
            />
          </div>
          <div>
            <label className={labelClass}>场景风格</label>
            <input
              type="text"
              value={formState.localization.sceneStyle}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateLocalizationField('sceneStyle', e.target.value)
              }
              className={inputClass}
            />
          </div>
          <div className="md:col-span-2">
            <label className={labelClass}>人物设定</label>
            <textarea
              value={formState.localization.characterSetting}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                onUpdateLocalizationField('characterSetting', e.target.value)
              }
              rows={3}
              className={`${inputClass} resize-none`}
              placeholder="人物外貌、性格、穿着等详细设定"
            />
          </div>
          <div>
            <label className={labelClass}>配音音色</label>
            <input
              type="text"
              value={formState.localization.voiceTimbre}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateLocalizationField('voiceTimbre', e.target.value)
              }
              className={inputClass}
            />
          </div>
        </div>
      </CollapsibleSection>

      {/* 段三：分镜与其他参数 */}
      <CollapsibleSection
        title="段三 · 分镜与其他参数"
        subtitle="分镜结构与技术参数"
        filled={section3Filled}
        total={section3Total}
        isOpen={section3Open}
        onToggle={() => setSection3Open(!section3Open)}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>钩子类型</label>
            <input
              type="text"
              value={formState.hookType}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateField('hookType', e.target.value)
              }
              className={inputClass}
              placeholder="如 痛点开场 / 提问开场"
            />
          </div>
          <div>
            <label className={labelClass}>总时长</label>
            <input
              type="text"
              value={formState.duration}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateField('duration', e.target.value)
              }
              className={inputClass}
              placeholder="如 25秒"
            />
          </div>
          <div>
            <label className={labelClass}>镜头数</label>
            <input
              type="text"
              value={formState.masterStructure.shotCount}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateMasterField('shotCount', e.target.value)
              }
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>景别与运镜</label>
            <input
              type="text"
              value={formState.masterStructure.lensLanguage}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateMasterField('lensLanguage', e.target.value)
              }
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>转场风格</label>
            <input
              type="text"
              value={formState.masterStructure.transitionStyle}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateMasterField('transitionStyle', e.target.value)
              }
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>BGM 风格</label>
            <input
              type="text"
              value={formState.masterStructure.bgmStyle}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateMasterField('bgmStyle', e.target.value)
              }
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>整体结构概述</label>
            <input
              type="text"
              value={formState.masterStructure.overallStructure}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onUpdateMasterField('overallStructure', e.target.value)
              }
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>
              <input
                type="checkbox"
                checked={formState.masterStructure.kenBurns || false}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  onUpdateMasterField('kenBurns', e.target.checked as never)
                }
                className="mr-2 align-middle"
              />
              启用 Ken Burns 效果
            </label>
          </div>
        </div>
      </CollapsibleSection>

      {/* Before-After */}
      <div>
        <SectionTitle>Before-After 约束</SectionTitle>
        <textarea
          value={formState.beforeAfter}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
            onUpdateField('beforeAfter', e.target.value)
          }
          rows={3}
          className={`${inputClass} resize-none`}
          placeholder="描述使用产品前后的对比约束..."
        />
      </div>

      {/* 分镜表 */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <SectionTitle className="mb-0">分镜表</SectionTitle>
          <button
            onClick={onAddShot}
            type="button"
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            添加分镜
          </button>
        </div>
        <div className="space-y-3">
          {formState.shots.map((shot: ScriptShot, idx: number) => (
            <ShotEditorRow
              key={idx}
              index={idx}
              shot={shot}
              onRemove={() => onRemoveShot(idx)}
              onUpdateField={(key, value) => onUpdateShotField(idx, key, value)}
            />
          ))}
          {formState.shots.length === 0 && (
            <div className="text-center py-6 text-sm text-muted-foreground border border-dashed border-border rounded-md">
              暂无分镜，点击上方「添加分镜」按钮新增
            </div>
          )}
        </div>
      </div>

      {/* 口播全文 */}
      <div>
        <SectionTitle>口播全文</SectionTitle>
        <textarea
          value={formState.fullNarration}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
            onUpdateField('fullNarration', e.target.value)
          }
          rows={5}
          className={`${inputClass} resize-none`}
          placeholder="完整口播文案..."
        />
      </div>

      {/* 负面提示词 */}
      <div>
        <SectionTitle>负面提示词</SectionTitle>
        <textarea
          value={formState.negativePromptsText}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
            onUpdateField('negativePromptsText', e.target.value)
          }
          rows={3}
          className={`${inputClass} resize-none`}
          placeholder="每行一个提示词，例如：&#10;低画质&#10;变形&#10;多余手指"
        />
      </div>
    </>
  );
};

interface ShotEditorRowProps {
  index: number;
  shot: ScriptShot;
  onRemove: () => void;
  onUpdateField: (key: keyof ScriptShot, value: string) => void;
}

export const ShotEditorRow: React.FC<ShotEditorRowProps> = ({
  index,
  shot,
  onRemove,
  onUpdateField,
}) => {
  return (
    <div className="bg-background border border-border rounded-md p-3 space-y-3 relative">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">
          分镜 #{index + 1}
        </span>
        <button
          type="button"
          onClick={onRemove}
          className="text-xs text-red-400 hover:text-red-300"
        >
          删除此镜
        </button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <div>
          <label className={labelClass}>镜号</label>
          <input
            type="text"
            value={shot.shotNo}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              onUpdateField('shotNo', e.target.value)
            }
            className={inputClass}
            placeholder="如 1"
          />
        </div>
        <div>
          <label className={labelClass}>时长</label>
          <input
            type="text"
            value={shot.duration}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              onUpdateField('duration', e.target.value)
            }
            className={inputClass}
            placeholder="如 3s"
          />
        </div>
        <div>
          <label className={labelClass}>景别·特写</label>
          <input
            type="text"
            value={shot.shotType}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              onUpdateField('shotType', e.target.value)
            }
            className={inputClass}
            placeholder="如 近景"
          />
        </div>
        <div>
          <label className={labelClass}>镜头角度</label>
          <input
            type="text"
            value={shot.shotAngle}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              onUpdateField('shotAngle', e.target.value)
            }
            className={inputClass}
            placeholder="特写/中景/全景/正面/侧面/背面"
          />
        </div>
        <div>
          <label className={labelClass}>转场方式</label>
          <select
            value={shot.transition}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
              onUpdateField('transition', e.target.value)
            }
            className={selectClass}
          >
            <option value="">硬切（默认）</option>
            <option value="fade">淡入淡出</option>
            <option value="dissolve">叠化</option>
            <option value="zoom">缩放</option>
            <option value="push-left">左推</option>
          </select>
        </div>
        <div className="col-span-2 md:col-span-3">
          <label className={labelClass}>画面描述</label>
          <textarea
            value={shot.description}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
              onUpdateField('description', e.target.value)
            }
            rows={2}
            className={`${inputClass} resize-none`}
          />
        </div>
        <div className="col-span-2 md:col-span-3">
          <label className={labelClass}>口播原文</label>
          <textarea
            value={shot.dialogueOriginal}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
              onUpdateField('dialogueOriginal', e.target.value)
            }
            rows={2}
            className={`${inputClass} resize-none`}
          />
        </div>
        <div className="col-span-2 md:col-span-3">
          <label className={labelClass}>口播中文</label>
          <textarea
            value={shot.dialogueChinese}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
              onUpdateField('dialogueChinese', e.target.value)
            }
            rows={2}
            className={`${inputClass} resize-none`}
          />
        </div>
        <div className="col-span-2 md:col-span-3">
          <label className={labelClass}>字幕</label>
          <textarea
            value={shot.subtitle}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
              onUpdateField('subtitle', e.target.value)
            }
            rows={2}
            className={`${inputClass} resize-none`}
          />
        </div>
      </div>
    </div>
  );
};

export default ManualUploadForm;
