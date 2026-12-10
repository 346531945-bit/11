import { staticFile } from 'remotion';

export interface BgmTrack {
  id: string;
  name: string;
  url: string;
  duration: number;
  mood: 'upbeat' | 'energetic' | 'dramatic' | 'chill' | 'inspiring' | 'tropical' | 'lofi' | 'epic' | 'sales' | 'ambient';
  description: string;
  isPlaceholder?: boolean;
  /**
   * 时长是否已与实际音频元数据核对。未标注时视为未验证。
   * 注：运行时 BgmLoop 组件会通过 useAudioDuration 获取真实音频时长，
   * 此字段仅作为元数据加载前/失败时的 fallback 兜底。
   */
  isVerified?: boolean;
}

export const BGM_LIBRARY: BgmTrack[] = [
  {
    id: 'upbeat-pop',
    name: '欢快流行 Upbeat Pop',
    url: staticFile('/assets/bgm/upbeat-pop.mp3'),
    // 时长为预估值，实际以音频元数据为准
    duration: 138,
    isVerified: false,
    mood: 'upbeat',
    description: '节奏感强的流行风格，适合产品展示、日常种草',
  },
  {
    id: 'energetic-electronic',
    name: '活力电子 Energetic Electronic',
    url: staticFile('/assets/bgm/energetic-electronic.mp3'),
    // 时长为预估值，实际以音频元数据为准
    duration: 20,
    isVerified: false,
    mood: 'energetic',
    description: '快节奏鼓点+合成贝斯，适合运动、健身、科技感产品',
  },
  {
    id: 'dramatic-cinematic',
    name: '紧张大气 Dramatic Cinematic',
    url: staticFile('/assets/bgm/dramatic-cinematic.mp3'),
    // 时长为预估值，实际以音频元数据为准
    duration: 20,
    isVerified: false,
    mood: 'dramatic',
    description: '弦乐铺垫+低频心跳，适合痛点开场、问题揭示、对比转折',
  },
  {
    id: 'chill-relaxing',
    name: '轻松舒缓 Chill Relaxing',
    url: staticFile('/assets/bgm/chill-relaxing.mp3'),
    // 时长为预估值，实际以音频元数据为准
    duration: 20,
    isVerified: false,
    mood: 'chill',
    description: '柔和钢琴和弦+轻鼓点，适合日常穿搭、生活方式、美食',
  },
  {
    id: 'inspiring-piano',
    name: '温暖励志 Inspiring Piano',
    url: staticFile('/assets/bgm/inspiring-piano.mp3'),
    // 时长为预估值，实际以音频元数据为准
    duration: 20,
    isVerified: false,
    mood: 'inspiring',
    description: '温暖钢琴+弦乐叠加，适合效果展示、使用前后对比、结尾升华',
  },
  // 占位复用：upbeat-pop.mp3，时长与源曲一致
  {
    id: 'tropical-house',
    name: '热带浩室 Tropical House',
    url: staticFile('/assets/bgm/upbeat-pop.mp3'),
    duration: 138,
    mood: 'tropical',
    description: '夏日活力节奏，适合沙滩、旅行、清爽护肤品类',
    isPlaceholder: true,
  },
  // 占位复用：chill-relaxing.mp3，时长与源曲一致
  {
    id: 'lofi-beats',
    name: 'Lo-Fi 节拍 Lo-Fi Beats',
    url: staticFile('/assets/bgm/chill-relaxing.mp3'),
    duration: 20,
    mood: 'lofi',
    description: '慵懒舒适的低保真节拍，适合生活记录、慢节奏种草',
    isPlaceholder: true,
  },
  // 占位复用：dramatic-cinematic.mp3，时长与源曲一致
  {
    id: 'epic-cinematic',
    name: '史诗交响 Epic Cinematic',
    url: staticFile('/assets/bgm/dramatic-cinematic.mp3'),
    duration: 20,
    mood: 'epic',
    description: '震撼大气的交响管弦，适合大场面、产品发布会、高端品牌',
    isPlaceholder: true,
  },
  // 占位复用：energetic-electronic.mp3，时长与源曲一致
  {
    id: 'punchy-sales',
    name: '叫卖节奏 Punchy Sales',
    url: staticFile('/assets/bgm/energetic-electronic.mp3'),
    duration: 20,
    mood: 'sales',
    description: '强鼓点卡节奏，适合直播带货、限时抢购、价格击穿',
    isPlaceholder: true,
  },
  // 占位复用：inspiring-piano.mp3，时长与源曲一致
  {
    id: 'ambient-pad',
    name: '氛围铺底 Ambient Pad',
    url: staticFile('/assets/bgm/inspiring-piano.mp3'),
    duration: 20,
    mood: 'ambient',
    description: '柔和铺底音色，不争抢人声，适合知识科普、产品讲解',
    isPlaceholder: true,
  },
];

export function getBgmTrackById(id: string): BgmTrack | undefined {
  return BGM_LIBRARY.find((track) => track.id === id);
}

export function getDefaultBgmTrack(): BgmTrack {
  return BGM_LIBRARY[0];
}

/**
 * 获取 BGM 的有效时长。
 * 优先使用实际音频时长（如 Remotion useAudioDuration 返回值），
 * 不可用时 fallback 到曲目配置中的 duration。
 */
export function getEffectiveBgmDuration(
  track: BgmTrack,
  actualAudioDuration?: number,
): number {
  if (typeof actualAudioDuration === 'number' && actualAudioDuration > 0) {
    return actualAudioDuration;
  }
  return track.duration;
}
