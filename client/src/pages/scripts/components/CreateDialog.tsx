import React from 'react';
import { X } from 'lucide-react';
import ManualUploadForm from './ManualUploadForm';
import AIGenerateForm from './AIGenerateForm';
import ViralRecreateForm from './ViralRecreateForm';
import type { ScriptFormState, ScriptShot, MasterStructure, Localization } from '../scripts-types';
import type {
  Product,
  Character,
  GenerateScriptResponse,
  ScriptShot as ScriptShotType,
  VideoAnalysisStructure,
  MatchedProduct,
  ViralRecreationTask,
  BatchGenerateScriptItem,
} from '@shared/api.interface';

export type CreateTab = 'manual' | 'ai' | 'viral';

export interface CreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeTab: CreateTab;
  onTabChange: (tab: CreateTab) => void;
  editingScript: boolean;
  submitting: boolean;
  onSubmit: () => void;

  // 共享：产品、类目、人物
  products: Product[];
  characters: Character[];
  categories: Array<{ id: string; name: string }>;
  categoriesLoading: boolean;

  // === ManualUploadForm props ===
  formState: ScriptFormState;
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
  onUpdateShotField: (index: number, key: keyof ScriptShotType, value: string) => void;

  // === AIGenerateForm 生成阶段 props ===
  selectedProductId: string;
  onSelectedProductChange: (val: string) => void;
  generateMarket: string;
  onGenerateMarketChange: (val: string) => void;
  selectedCharacterId: string;
  onSelectedCharacterChange: (val: string) => void;
  selectedProduct: Product | undefined;
  hasGenerated: boolean;
  generateLoading: boolean;
  canGenerate: boolean;
  onGenerateScript: () => void;

  // === ViralRecreateForm props ===
  videoUrlInput: string;
  onVideoUrlChange: (val: string) => void;
  videoFile: File | null;
  videoPreviewUrl: string;
  videoUploading: boolean;
  videoUploadProgress: number;
  videoDuration: number;
  viralTaskError: string;
  viralTask: ViralRecreationTask | null;
  fileInputRef: React.RefObject<HTMLInputElement>;
  onVideoFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;

  videoAnalysisResult: VideoAnalysisStructure | null;
  matchedProducts: MatchedProduct[];
  recommendedSelectedIds: string[];
  onToggleRecommendedProduct: (productId: string) => void;
  onAddAllRecommended: () => void;
  onRemoveAllRecommended: () => void;

  batchGeneratedItems: BatchGenerateScriptItem[];
  expandedBatchProductIds: Set<string>;
  batchSaving: boolean;
  batchSaveProgress: number;
  onToggleBatchItemExpand: (productId: string) => void;
  onUpdateBatchItemScript: <K extends keyof GenerateScriptResponse>(
    productId: string,
    key: K,
    value: GenerateScriptResponse[K],
  ) => void;
  onUpdateBatchItemMasterStructure: <K extends keyof MasterStructure>(
    productId: string,
    key: K,
    value: MasterStructure[K],
  ) => void;
  onUpdateBatchItemLocalization: <K extends keyof Localization>(
    productId: string,
    key: K,
    value: Localization[K],
  ) => void;
  onUpdateBatchItemShot: (
    productId: string,
    index: number,
    key: keyof ScriptShot,
    value: string,
  ) => void;
  onAddBatchItemShot: (productId: string) => void;
  onRemoveBatchItemShot: (productId: string, index: number) => void;
  onSaveSingleBatchItem: (productId: string) => void;
  onBatchSaveAll: () => void;
}

const TAB_ITEMS: Array<{ key: CreateTab; label: string }> = [
  { key: 'manual', label: '人工上传' },
  { key: 'ai', label: 'AI 生成' },
  { key: 'viral', label: '爆款复刻' },
];

const CreateDialog: React.FC<CreateDialogProps> = ({
  open,
  onOpenChange,
  activeTab,
  onTabChange,
  editingScript,
  submitting,
  onSubmit,
  products,
  characters,
  categories,
  categoriesLoading,
  formState,
  onUpdateField,
  onUpdateMasterField,
  onUpdateLocalizationField,
  onAddShot,
  onRemoveShot,
  onUpdateShotField,
  selectedProductId,
  onSelectedProductChange,
  generateMarket,
  onGenerateMarketChange,
  selectedCharacterId,
  onSelectedCharacterChange,
  selectedProduct,
  hasGenerated,
  generateLoading,
  canGenerate,
  onGenerateScript,
  videoUrlInput,
  onVideoUrlChange,
  videoFile,
  videoPreviewUrl,
  videoUploading,
  videoUploadProgress,
  videoDuration,
  viralTaskError,
  viralTask,
  fileInputRef,
  onVideoFileChange,
  videoAnalysisResult,
  matchedProducts,
  recommendedSelectedIds,
  onToggleRecommendedProduct,
  onAddAllRecommended,
  onRemoveAllRecommended,
  batchGeneratedItems,
  expandedBatchProductIds,
  batchSaving,
  batchSaveProgress,
  onToggleBatchItemExpand,
  onUpdateBatchItemScript,
  onUpdateBatchItemMasterStructure,
  onUpdateBatchItemLocalization,
  onUpdateBatchItemShot,
  onAddBatchItemShot,
  onRemoveBatchItemShot,
  onSaveSingleBatchItem,
  onBatchSaveAll,
}) => {
  if (!open) return null;

  const handleClose = () => {
    onOpenChange(false);
  };

  const submitButtonLabel = (() => {
    if (submitting) return '保存中...';
    if (editingScript) return '保存修改';
    if (activeTab === 'manual') return '创建脚本';
    if (activeTab === 'ai') return '保存到脚本库';
    return '保存中...';
  })();

  const submitDisabled =
    submitting ||
    activeTab === 'viral' ||
    (activeTab === 'ai' && !hasGenerated);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={handleClose}
      />

      {/* Dialog */}
      <div className="relative w-full max-w-3xl max-h-[90vh] mx-4 bg-card border border-border rounded-lg shadow-xl flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground">
            {editingScript ? '编辑脚本' : '创建脚本'}
          </h2>
          <button
            onClick={handleClose}
            className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors"
            aria-label="关闭"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs (仅创建时显示) */}
        {!editingScript && (
          <div className="px-6 pt-4 border-b border-border">
            <div className="flex gap-1 -mb-px">
              {TAB_ITEMS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onTabChange(tab.key)}
                  className={`px-4 py-2 text-sm font-medium rounded-t-md border-b-2 transition-colors ${
                    activeTab === tab.key
                      ? 'border-primary text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {activeTab === 'manual' && (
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
          )}

          {activeTab === 'ai' && (
            <AIGenerateForm
              selectedProductId={selectedProductId}
              onSelectedProductChange={onSelectedProductChange}
              generateMarket={generateMarket}
              onGenerateMarketChange={onGenerateMarketChange}
              selectedCharacterId={selectedCharacterId}
              onSelectedCharacterChange={onSelectedCharacterChange}
              products={products}
              characters={characters}
              selectedProduct={selectedProduct}
              hasGenerated={hasGenerated}
              generateLoading={generateLoading}
              canGenerate={canGenerate}
              onGenerate={onGenerateScript}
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
          )}

          {activeTab === 'viral' && (
            <ViralRecreateForm
              videoUrlInput={videoUrlInput}
              onVideoUrlChange={onVideoUrlChange}
              videoFile={videoFile}
              videoPreviewUrl={videoPreviewUrl}
              videoUploading={videoUploading}
              videoUploadProgress={videoUploadProgress}
              videoDuration={videoDuration}
              viralTaskError={viralTaskError}
              viralTask={viralTask}
              fileInputRef={fileInputRef}
              onVideoFileChange={onVideoFileChange}
              videoAnalysisResult={videoAnalysisResult}
              matchedProducts={matchedProducts}
              recommendedSelectedIds={recommendedSelectedIds}
              onToggleRecommendedProduct={onToggleRecommendedProduct}
              onAddAllRecommended={onAddAllRecommended}
              onRemoveAllRecommended={onRemoveAllRecommended}
              batchGeneratedItems={batchGeneratedItems}
              expandedBatchProductIds={expandedBatchProductIds}
              batchSaving={batchSaving}
              batchSaveProgress={batchSaveProgress}
              categories={categories}
              categoriesLoading={categoriesLoading}
              onToggleBatchItemExpand={onToggleBatchItemExpand}
              onUpdateBatchItemScript={onUpdateBatchItemScript}
              onUpdateBatchItemMasterStructure={onUpdateBatchItemMasterStructure}
              onUpdateBatchItemLocalization={onUpdateBatchItemLocalization}
              onUpdateBatchItemShot={onUpdateBatchItemShot}
              onAddBatchItemShot={onAddBatchItemShot}
              onRemoveBatchItemShot={onRemoveBatchItemShot}
              onSaveSingleBatchItem={onSaveSingleBatchItem}
              onBatchSaveAll={onBatchSaveAll}
            />
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-border">
          <button
            onClick={handleClose}
            disabled={submitting}
            className="px-4 py-2 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors disabled:opacity-50 w-full md:w-auto"
          >
            取消
          </button>
          <button
            onClick={onSubmit}
            disabled={submitDisabled}
            className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 w-full md:w-auto"
          >
            {submitButtonLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CreateDialog;
