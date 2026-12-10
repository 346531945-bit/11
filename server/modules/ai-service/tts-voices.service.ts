import { Injectable } from '@nestjs/common';

export interface TtsVoiceDefinition {
  id: string;
  name: string;
  provider: string;
  model: string;
  voice: string;
  language: string;
  market: string;
  gender: 'female' | 'male';
  style: string;
  description: string;
  isDefault: boolean;
}

export const VOICE_LIBRARY: TtsVoiceDefinition[] = [
  // ===== 越南语（vn）音色 =====
  {
    id: 'vn-female-lively',
    name: '活泼叫卖女声',
    provider: 'openai',
    model: 'tts-1',
    voice: 'nova',
    language: 'vi',
    market: 'vn',
    gender: 'female',
    style: '活泼叫卖',
    description: '年轻有活力的女声，适合电商叫卖、促销类视频',
    isDefault: true,
  },
  {
    id: 'vn-female-gentle',
    name: '温柔种草女声',
    provider: 'openai',
    model: 'tts-1',
    voice: 'alloy',
    language: 'vi',
    market: 'vn',
    gender: 'female',
    style: '温柔种草',
    description: '柔和自然的女声，适合美妆、生活方式类种草视频',
    isDefault: false,
  },
  {
    id: 'vn-male-calm',
    name: '沉稳测评男声',
    provider: 'openai',
    model: 'tts-1',
    voice: 'onyx',
    language: 'vi',
    market: 'vn',
    gender: 'male',
    style: '沉稳测评',
    description: '低沉稳重的男声，适合数码、家电测评类视频',
    isDefault: true,
  },
  {
    id: 'vn-female-bright',
    name: '明亮活力女声',
    provider: 'openai',
    model: 'tts-1',
    voice: 'shimmer',
    language: 'vi',
    market: 'vn',
    gender: 'female',
    style: '明亮活力',
    description: '清澈明亮的女声，适合时尚、运动类活力视频',
    isDefault: false,
  },

  // ===== 英语（en）通用 fallback 音色 =====
  {
    id: 'en-female-alloy',
    name: '通用女声（英语）',
    provider: 'openai',
    model: 'tts-1',
    voice: 'alloy',
    language: 'en',
    market: 'en',
    gender: 'female',
    style: '通用',
    description: '自然清晰的英语女声，通用场景适用',
    isDefault: true,
  },
  {
    id: 'en-male-onyx',
    name: '通用男声（英语）',
    provider: 'openai',
    model: 'tts-1',
    voice: 'onyx',
    language: 'en',
    market: 'en',
    gender: 'male',
    style: '通用',
    description: '沉稳专业的英语男声，通用场景适用',
    isDefault: true,
  },
];

@Injectable()
export class TtsVoicesService {
  /**
   * 列出指定市场的音色列表；不传 market 则返回全部
   */
  listVoices(market?: string): TtsVoiceDefinition[] {
    if (!market) {
      return VOICE_LIBRARY;
    }
    const marketLower = market.toLowerCase();
    return VOICE_LIBRARY.filter((v) => v.market === marketLower);
  }

  /**
   * 按 ID 获取音色详情；不存在时返回 null
   */
  getVoiceById(id: string): TtsVoiceDefinition | null {
    return VOICE_LIBRARY.find((v) => v.id === id) ?? null;
  }

  /**
   * 获取指定市场的默认音色
   * - 若指定 gender，返回该性别的默认音色
   * - 未指定 gender 时，优先返回女声默认，其次男声默认，最后返回该市场第一个
   */
  getDefaultVoice(
    market: string,
    gender?: 'female' | 'male',
  ): TtsVoiceDefinition | null {
    const marketVoices = this.listVoices(market);
    if (marketVoices.length === 0) return null;

    if (gender) {
      const match = marketVoices.find(
        (v) => v.gender === gender && v.isDefault,
      );
      if (match) return match;
      // 没有对应性别默认时，返回该性别第一个
      const firstOfGender = marketVoices.find((v) => v.gender === gender);
      if (firstOfGender) return firstOfGender;
    }

    // 未指定性别或没找到时：优先女声默认，其次男声默认，最后取第一个
    const femaleDefault = marketVoices.find(
      (v) => v.gender === 'female' && v.isDefault,
    );
    if (femaleDefault) return femaleDefault;

    const maleDefault = marketVoices.find(
      (v) => v.gender === 'male' && v.isDefault,
    );
    if (maleDefault) return maleDefault;

    return marketVoices[0] ?? null;
  }

  /**
   * 根据 voiceId 解析出实际传给 TTS API 的参数
   * - 如果 voiceId 存在于音色库，返回对应的 provider/model 和 voice 参数值
   * - 如果不存在，回退到市场默认音色
   * - 若市场也没有默认，返回 voice='alloy' 的兜底
   */
  resolveVoiceConfig(
    voiceId: string | undefined,
    market: string,
  ): { providerModel: string; voiceParam: string } {
    let voice: TtsVoiceDefinition | null = null;

    if (voiceId) {
      voice = this.getVoiceById(voiceId);
    }

    if (!voice) {
      voice = this.getDefaultVoice(market);
    }

    if (voice) {
      return {
        providerModel: voice.model,
        voiceParam: voice.voice,
      };
    }

    // 终极兜底
    return {
      providerModel: 'tts-1',
      voiceParam: 'alloy',
    };
  }
}
