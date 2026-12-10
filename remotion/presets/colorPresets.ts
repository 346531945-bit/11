import type { ColorPreset } from '../types';

export interface ColorGradePreset {
  name: string;
  filter: string;
  description: string;
}

export const COLOR_PRESETS: Record<ColorPreset, ColorGradePreset> = {
  none: {
    name: '原色',
    filter: 'none',
    description: '不做调色，保持原始画面',
  },
  vivid: {
    name: '鲜艳',
    filter: 'saturate(1.1) contrast(1.05)',
    description: '饱和度+10% 对比度+5%，短视频平台更抓眼',
  },
  warm: {
    name: '暖调',
    filter: 'saturate(1.05) sepia(0.15) hue-rotate(-5deg) brightness(1.03)',
    description: '偏暖黄调，适合美妆、生活方式类',
  },
  cool: {
    name: '冷调',
    filter: 'saturate(1.05) hue-rotate(10deg) brightness(1.02)',
    description: '偏冷蓝调，适合科技、男士护肤类',
  },
  cinema: {
    name: '电影感',
    filter: 'saturate(0.85) contrast(1.15) brightness(0.95)',
    description: '降饱和+高对比，电影质感',
  },
};

export function getColorFilter(preset: ColorPreset): string {
  return COLOR_PRESETS[preset]?.filter ?? COLOR_PRESETS.none.filter;
}
