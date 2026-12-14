import React from 'react';
import { Sparkles } from 'lucide-react';
import SectionTitle from '@client/src/components/ui/SectionTitle';
import Image from '@client/src/components/ui/image';
import type { Product, Character, ScriptShot, MasterStructure, Localization } from '@shared/api.interface';
import {
  MARKETS,
  MARKET_LABELS,
  CHARACTER_SOURCE_LABELS,
} from '@shared/api.interface';
import type { ScriptFormState } from '../scripts-types';
import { inputClass, labelClass, selectClass } from '../scripts-types';
import ManualUploadForm, { ShotEditorRow } from './ManualUploadForm';

export interface AIGenerateFormProps {
  // 生成阶段 state
  selectedProductId: string;
  onSelectedProductChange: (val: string) => void;
  generateMarket: string;
  onGenerateMarketChange: (val: string) => void;
  selectedCharacterId: string;
  onSelectedCharacterChange: (val: string) => void;
  products: Product[];
  characters: Character[];
  selectedProduct: Product | undefined;
  hasGenerated: boolean;
  generateLoading: boolean;
  canGenerate: boolean;
  onGenerate: () => void;

  // 生成后编辑 state（复用 ManualUploadForm 的结构）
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

const AIGenerateForm: React.FC<AIGenerateFormProps> = ({
  selectedProductId,
  onSelectedProductChange,
  generateMarket,
  onGenerateMarketChange,
  selectedCharacterId,
  onSelectedCharacterChange,
  products,
  characters,
  selectedProduct,
  hasGenerated,
  generateLoading,
  canGenerate,
  onGenerate,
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
  const formatProductLabel = (p: Product): string =>
    `${p.code} - ${p.name}（${p.category}）`;

  return (
    <>
      {/* Step 1: 选择产品 */}
      <div>
        <SectionTitle>
          <span className="inline-flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-xs inline-flex items-center justify-center">
              1
            </span>
            选择产品 *
          </span>
        </SectionTitle>
        <select
          value={selectedProductId}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            onSelectedProductChange(e.target.value)
          }
          className={selectClass}
        >
          <option value="">请选择产品</option>
          {products.map((p: Product) => (
            <option key={p.id} value={p.id}>
              {formatProductLabel(p)}
            </option>
          ))}
        </select>

        {/* 产品信息摘要 */}
        {selectedProduct && (
          <div className="mt-4 p-4 bg-muted/30 border border-border rounded-md">
            <div className="flex gap-4">
              {selectedProduct.refImages?.[0] && (
                <div className="flex-shrink-0 w-20 h-20 rounded-md overflow-hidden border border-border bg-background">
                  <Image
                    src={selectedProduct.refImages[0]}
                    alt={`${selectedProduct.name} 主图`}
                    width={80}
                    height={80}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="flex-1 min-w-0 space-y-1.5 text-sm">
                <div className="font-medium text-foreground">
                  {selectedProduct.name}
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <div>
                    类目：
                    <span className="text-foreground">
                      {selectedProduct.category}
                    </span>
                  </div>
                  <div>
                    核心卖点：
                    <span className="text-foreground">
                      {(
                        selectedProduct.sellingPoints || []
                      ).length.toString()}{' '}
                      个
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Step 2: 目标市场 */}
      <div>
        <SectionTitle>
          <span className="inline-flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-xs inline-flex items-center justify-center">
              2
            </span>
            目标市场 *
          </span>
        </SectionTitle>
        <select
          value={generateMarket}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            onGenerateMarketChange(e.target.value)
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

      {/* Step 3: 选择人物形象 */}
      <div>
        <SectionTitle>
          <span className="inline-flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-xs inline-flex items-center justify-center">
              3
            </span>
            人物形象（可选）
          </span>
        </SectionTitle>
        <select
          value={selectedCharacterId}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            onSelectedCharacterChange(e.target.value)
          }
          className={selectClass}
        >
          <option value="">不选择，自动生成</option>
          {characters
            .filter((c: Character) => !generateMarket || c.country === generateMarket)
            .map((c: Character) => (
              <option key={c.id} value={c.id}>
                {c.name}（{CHARACTER_SOURCE_LABELS[
                  c.source as keyof typeof CHARACTER_SOURCE_LABELS
                ] || c.source}）
              </option>
            ))}
        </select>
        <p className="text-xs text-muted-foreground mt-1.5">
          选填：选择后脚本生成时将参考该人物的形象设定，使画面描述和台词风格更贴合。脚本不与人物硬绑定，后续制作流程中仍可更换人物。
        </p>
      </div>

      {/* Step 4: AI 生成脚本 */}
      <div>
        <SectionTitle>
          <span className="inline-flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-xs inline-flex items-center justify-center">
              4
            </span>
            AI 生成脚本
          </span>
        </SectionTitle>
        <button
          type="button"
          onClick={onGenerate}
          disabled={!canGenerate || generateLoading}
          className="w-full md:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Sparkles className="w-4 h-4" />
          {generateLoading ? '生成中...' : 'AI 生成脚本'}
        </button>
      </div>

      {/* 生成后预览编辑 */}
      {hasGenerated && (
        <div className="pt-4 border-t border-border space-y-6">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-green-500/20 text-green-400 text-xs inline-flex items-center justify-center">
              ✓
            </span>
            <span className="text-sm font-medium text-foreground">
              脚本已生成，可编辑以下内容后保存
            </span>
            {formState.characterName && (
              <span className="ml-auto text-xs text-muted-foreground">
                已绑定人物：<span className="text-foreground font-medium">{formState.characterName}</span>
              </span>
            )}
          </div>

          <ManualUploadForm
            formState={formState}
            editingScript={editingScript}
            categories={categories}
            categoriesLoading={categoriesLoading}
            onUpdateField={onUpdateField}
            onUpdateMasterField={onUpdateMasterField}
            onUpdateLocalizationField={onUpdateLocalizationField}
            onAddShot={onAddShot}
            onRemoveShot={onRemoveShot}
            onUpdateShotField={onUpdateShotField}
          />
        </div>
      )}
    </>
  );
};

export default AIGenerateForm;
export { ShotEditorRow };
