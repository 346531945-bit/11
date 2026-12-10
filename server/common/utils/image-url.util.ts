/**
 * 图片 URL 通用工具：base64 data URL 检测与 prompt 安全过滤
 */

/** prompt 中图片相关内容总长度上限（留 2000 余量给服务商 32000 限制） */
export const MAX_IMAGE_PROMPT_LENGTH = 30000;

/**
 * 判断 URL 是否为 base64 data URL（data:image/...;base64, 开头）
 */
export function isBase64DataUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  return /^data:image\/[a-z0-9.+*-]+;base64,/i.test(url);
}

/**
 * 如果是 base64 data URL，返回占位字符串避免 prompt 超长；
 * 否则原样返回 URL。
 *
 * 用途：拼入生图/文生图 prompt 前对参考图 URL 做清洗，
 * 防止 data:image/png;base64,...（百万+ 字符）撑爆服务商 token 限制。
 */
export function stripBase64FromPromptImage(
  url: string | undefined | null,
  label: string,
): string {
  if (!url) return '';
  if (isBase64DataUrl(url)) {
    return `[${label}: base64图片，已省略]`;
  }
  return url;
}
