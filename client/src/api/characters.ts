import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  Character,
  CreateCharacterRequest,
  ListResponse,
  GenerateCharacterRequest,
  GenerateCharacterResponse,
  RegenerateViewRequest,
  GetRecommendedCharacterResponse,
  UpdateCharacterRequest,
} from '@shared/api.interface';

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

export async function getCharacters(): Promise<ListResponse<Character>> {
  const response = await axiosForBackend.get('/api/characters');
  return response.data;
}

export async function getCharacter(id: string): Promise<Character> {
  const response = await axiosForBackend.get(`/api/characters/${id}`);
  return response.data;
}

export async function createCharacter(
  data: CreateCharacterRequest,
): Promise<Character> {
  const response = await axiosForBackend.post('/api/characters', data);
  return response.data;
}

export async function updateCharacter(
  id: string,
  data: UpdateCharacterRequest,
): Promise<Character> {
  const response = await axiosForBackend.patch(`/api/characters/${id}`, data);
  return response.data;
}

export async function deleteCharacter(id: string): Promise<{ success: true }> {
  const response = await axiosForBackend.delete(`/api/characters/${id}`);
  return response.data;
}

export async function generateCharacter(
  data: GenerateCharacterRequest,
): Promise<GenerateCharacterResponse> {
  const response = await axiosForBackend.post('/api/characters/generate', data);
  return response.data;
}

export async function regenerateCharacter(
  id: string,
  model?: string,
): Promise<GenerateCharacterResponse> {
  const response = await axiosForBackend.post(
    `/api/characters/${id}/regenerate`,
    model ? { model } : {},
  );
  return response.data;
}

export async function regenerateSingleView(
  id: string,
  view: RegenerateViewRequest['view'],
  model?: string,
): Promise<Character> {
  const body: RegenerateViewRequest = { view };
  if (model) body.model = model;
  const response = await axiosForBackend.post(
    `/api/characters/${id}/regenerate-view`,
    body,
  );
  return response.data;
}

export async function getRecommended(
  productCode: string,
): Promise<GetRecommendedCharacterResponse> {
  const response = await axiosForBackend.get(
    `/api/characters/recommended?productCode=${encodeURIComponent(productCode)}`,
  );
  return response.data;
}

export async function toggleRecommend(
  id: string,
  isRecommended: boolean,
): Promise<Character> {
  const response = await axiosForBackend.patch(
    `/api/characters/${id}/recommend`,
    { isRecommended },
  );
  return response.data;
}
