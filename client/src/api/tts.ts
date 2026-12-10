import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';

export interface TtsVoice {
  id: string;
  name: string;
  gender: 'female' | 'male';
  style: string;
  description: string;
  isDefault: boolean;
}

export async function getTtsVoices(market?: string): Promise<TtsVoice[]> {
  const params = new URLSearchParams();
  if (market) params.set('market', market);
  const res = await axiosForBackend.get(
    `/api/tts/voices${params.toString() ? '?' + params.toString() : ''}`,
  );
  return res.data?.items ?? res.data ?? [];
}
