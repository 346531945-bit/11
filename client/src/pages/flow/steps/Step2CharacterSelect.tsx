import React from 'react';
import { X, Wand2, Loader2, AlertCircle, RefreshCw, Play, Sparkles, User } from 'lucide-react';
import type { Character, GenerateCharacterResponse } from '@shared/api.interface';
import { CHARACTER_SOURCE_LABELS, isCharacterSource, MARKET_LABELS } from '@shared/api.interface';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import Tag from '@client/src/components/ui/Tag';
import Image from '@client/src/components/ui/image';
import { isValidImageUrl } from '../flow-utils';

interface Step2CharacterSelectProps {
  characters: Character[];
  loading: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  autoGenerate: boolean;
  onToggleAuto: () => void;
  generatedCharacter: GenerateCharacterResponse | null;
  generating: boolean;
  generateError: string | null;
  onGenerate: () => void;
  onClearSelection: () => void;
  scriptCharacterSetting?: string;
  onSkip?: () => void;
  hideCharacterList?: boolean;
  title?: string;
  description?: string;
}

const getCharacterSourceLabel = (source: string): string => {
  if (isCharacterSource(source)) {
    return CHARACTER_SOURCE_LABELS[source];
  }
  return source || '—';
};

const getCharacterSourceColor = (source: string): 'blue' | 'pink' => {
  return source === 'manual' ? 'blue' : 'pink';
};

const Step2CharacterSelect: React.FC<Step2CharacterSelectProps> = ({
  characters,
  loading,
  selectedId,
  onSelect,
  autoGenerate,
  onToggleAuto,
  generatedCharacter,
  generating,
  generateError,
  onGenerate,
  onClearSelection,
  scriptCharacterSetting,
  onSkip,
  hideCharacterList = false,
  title,
  description,
}) => {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        <div className="flex items-center gap-3">
          <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span>加载人物形象中...</span>
        </div>
      </div>
    );
  }

  const hasSelection = !!selectedId || autoGenerate;
  const selectedCharacter = characters.find((c: Character) => c.id === selectedId) || null;

  return (
    <div>
      <div className="mb-4">
        <h3 className="text-lg font-semibold text-foreground mb-1">
          {title || '选择人物形象'}
        </h3>
        <p className="text-sm text-muted-foreground">
          {description ||
            '根据脚本中的人物设定，选择一个已有形象或AI生成匹配的人物'}
        </p>
      </div>

      {scriptCharacterSetting && (
        <div className="mb-4 p-3 rounded-lg bg-secondary/50 border border-border">
          <div className="text-xs text-muted-foreground mb-1">脚本人物设定参考</div>
          <p className="text-sm text-foreground leading-relaxed">{scriptCharacterSetting}</p>
        </div>
      )}

      {hasSelection && (
        <div className="mb-4">
          <Badge variant="secondary" className="gap-2 px-3 py-1.5">
            <span>
              已选：{autoGenerate ? '不选择人物，自动生成' : selectedCharacter?.name || '—'}
            </span>
            <button
              type="button"
              onClick={onClearSelection}
              className="ml-1 hover:text-foreground transition-colors"
              aria-label="清除选择"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </Badge>
        </div>
      )}

      {onSkip && (
        <div className="mb-4 flex justify-end">
          <Button variant="ghost" size="sm" onClick={onSkip}>
            跳过，稍后AI生成
          </Button>
        </div>
      )}

      {!hideCharacterList && (
        <>
          {characters.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 text-muted-foreground gap-2 mb-4">
              <div className="text-4xl">👤</div>
              <p>人物库暂无形象，可直接选择自动生成</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {characters.map((character: Character) => {
          const isSelected = selectedId === character.id;
          return (
            <button
              key={character.id}
              type="button"
              onClick={() => onSelect(character.id)}
              className={`text-left bg-card border rounded-lg overflow-hidden transition-all hover:shadow-lg ${isSelected ? 'border-primary ring-2 ring-primary/30' : 'border-border hover:border-primary/50'}`}
            >
              <div className="relative h-40 bg-muted overflow-hidden">
                {isValidImageUrl(character.avatar) ? (
                  <Image
                    src={character.avatar}
                    alt={character.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-4xl text-muted-foreground">
                    👤
                  </div>
                )}
                {isSelected && (
                  <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold">
                    ✓
                  </div>
                )}
              </div>
              <div className="p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-foreground truncate">
                    {character.name}
                  </h4>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {MARKET_LABELS[character.market as keyof typeof MARKET_LABELS] || character.market}
                    </span>
                    <Tag color={getCharacterSourceColor(character.source)}>
                      {getCharacterSourceLabel(character.source)}
                    </Tag>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground line-clamp-2">
                  {character.description || '暂无描述'}
                </p>
              </div>
            </button>
          );
        })}
          </div>
        </>
      )}

      {/* AI 自动生成卡片 */}
      {autoGenerate ? (
        <div className="bg-card border-2 border-dashed border-purple-500 ring-2 ring-purple-500/30 bg-purple-500/5 rounded-lg overflow-hidden flex flex-col items-center justify-center min-h-[220px] p-4 relative mt-4">
            {generating ? (
              <div className="flex flex-col items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-purple-500/20 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 text-purple-400 animate-spin" />
                </div>
                <p className="text-sm font-medium text-purple-400">AI 正在生成人物形象...</p>
                <p className="text-xs text-muted-foreground">预计 10-30 秒</p>
              </div>
            ) : generateError ? (
              <div className="flex flex-col items-center gap-3 w-full">
                <div className="w-12 h-12 rounded-full bg-red-500/20 flex items-center justify-center">
                  <AlertCircle className="w-6 h-6 text-red-400" />
                </div>
                <p className="text-sm font-medium text-red-400 text-center">生成失败</p>
                <p className="text-xs text-muted-foreground text-center line-clamp-2">
                  {generateError}
                </p>
                <Button size="sm" variant="secondary" onClick={onGenerate} className="gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5" />
                  重试
                </Button>
              </div>
            ) : generatedCharacter?.characterId ? (
              <div className="flex flex-col items-center gap-3 w-full">
                <div className="w-20 h-20 rounded-full overflow-hidden bg-muted border-2 border-purple-500/50 flex-shrink-0">
                  {generatedCharacter.avatar ? (
                    <Image
                      src={generatedCharacter.avatar}
                      alt={generatedCharacter.characterName || 'AI生成人物'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                      <User className="w-8 h-8" />
                    </div>
                  )}
                </div>
                <div className="text-center">
                  <p className="text-sm font-semibold text-foreground">
                    {generatedCharacter.characterName || 'AI人物'}
                  </p>
                  <Badge variant="outline" className="mt-1.5 border-purple-500/50 bg-purple-500/10 text-purple-400 gap-1">
                    <Sparkles className="w-3 h-3" />
                    AI自动生成
                  </Badge>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-purple-500/20 flex items-center justify-center">
                  <Wand2 className="w-6 h-6 text-purple-400" />
                </div>
                <p className="text-sm font-medium text-purple-400 text-center">准备生成人物形象</p>
                <Button size="sm" onClick={onGenerate} className="gap-1.5">
                  <Play className="w-3.5 h-3.5" />
                  立即生成
                </Button>
              </div>
            )}
            <button
              type="button"
              onClick={onClearSelection}
              className="absolute top-2 right-2 p-1 rounded-md hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
              aria-label="取消自动生成"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onToggleAuto}
            className="text-left bg-card border-2 border-dashed rounded-lg overflow-hidden transition-all hover:shadow-lg hover:border-purple-500/50 flex flex-col items-center justify-center h-full min-h-[220px] p-4"
          >
            <div className="w-12 h-12 rounded-full bg-muted text-muted-foreground flex items-center justify-center mb-3">
              <Wand2 className="w-6 h-6" />
            </div>
            <p className="text-sm font-medium text-center text-foreground">
              不选择人物，AI 自动生成形象
            </p>
            <p className="text-xs text-muted-foreground mt-1 text-center">
              根据产品和脚本自动匹配最佳人物形象
            </p>
          </button>
        )}
    </div>
  );
};

export default Step2CharacterSelect;
