export const MODULE_DISPLAY_MAP: Record<string, string> = {
  'AI视频制作': 'AI视频剪辑',
};

export const getModuleDisplayLabel = (module: string): string =>
  MODULE_DISPLAY_MAP[module] ?? module;
