import type { Character } from '@shared/api.interface';

export interface CharacterValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * 出片前置校验：校验人物是否满足出片条件。
 * - 必须有三视图（threeViewImageUrl），否则不允许进入下一步出片流程
 *
 * 仅用于「使用该人物出片」的前置校验，不阻断人物的保存/编辑。
 */
export function validateCharacterForProduction(
  character: Pick<Character, 'threeViewImageUrl'>,
): CharacterValidationResult {
  if (!character.threeViewImageUrl || !character.threeViewImageUrl.trim()) {
    return {
      valid: false,
      error: '请先上传人物三视图',
    };
  }
  return { valid: true };
}
