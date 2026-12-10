import {
  REFERENCE_IMAGE_MAX_COUNT,
  REFERENCE_VIDEO_MAX_COUNT,
  REFERENCE_IMAGE_MAX_SIZE_MB,
  REFERENCE_VIDEO_MAX_SIZE_MB,
  REFERENCE_IMAGE_EXTENSIONS,
  REFERENCE_VIDEO_EXTENSIONS,
} from '@shared/api.interface';

export interface AssetValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * 从 URL 路径中提取扩展名（小写，不带点）。
 * 查询参数会被忽略。
 * 找不到扩展名时返回空字符串。
 */
export function extractUrlExtension(url: string): string {
  try {
    const pathPart = url.split('?')[0].split('#')[0];
    const lastDot = pathPart.lastIndexOf('.');
    if (lastDot === -1) return '';
    const ext = pathPart.slice(lastDot + 1).toLowerCase();
    if (/^[a-z0-9]{1,10}$/.test(ext)) return ext;
    return '';
  } catch {
    return '';
  }
}

/**
 * 校验参考图 URL 列表：数量上限、扩展名白名单。
 * 大小校验仅在文件上传模式可行；URL 模式无法可靠获取远程文件大小，不做校验。
 * 返回所有错误，不提前终止。
 */
export function validateReferenceImages(urls: string[]): AssetValidationResult {
  const errors: string[] = [];

  if (urls.length > REFERENCE_IMAGE_MAX_COUNT) {
    errors.push(
      `参考图数量超过上限：最多 ${REFERENCE_IMAGE_MAX_COUNT} 张，当前 ${urls.length} 张`,
    );
  }

  const allowed = REFERENCE_IMAGE_EXTENSIONS as readonly string[];
  for (let i = 0; i < urls.length; i += 1) {
    const url = urls[i];
    if (!url || !url.trim()) {
      errors.push(`第 ${i + 1} 张参考图 URL 为空`);
      continue;
    }
    const ext = extractUrlExtension(url);
    if (!ext) {
      errors.push(`第 ${i + 1} 张参考图无法识别格式`);
      continue;
    }
    if (!allowed.includes(ext)) {
      errors.push(
        `第 ${i + 1} 张参考图格式不支持（.${ext}）。` +
        `支持格式：${allowed.map((e) => `.${e}`).join('、')}`,
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 校验参考视频 URL 列表：数量上限、扩展名白名单。
 * 大小校验仅在文件上传模式可行；URL 模式无法可靠获取远程文件大小，不做校验。
 * 返回所有错误，不提前终止。
 */
export function validateReferenceVideos(urls: string[]): AssetValidationResult {
  const errors: string[] = [];

  if (urls.length > REFERENCE_VIDEO_MAX_COUNT) {
    errors.push(
      `参考视频数量超过上限：最多 ${REFERENCE_VIDEO_MAX_COUNT} 个，当前 ${urls.length} 个`,
    );
  }

  const allowed = REFERENCE_VIDEO_EXTENSIONS as readonly string[];
  for (let i = 0; i < urls.length; i += 1) {
    const url = urls[i];
    if (!url || !url.trim()) {
      errors.push(`第 ${i + 1} 个参考视频 URL 为空`);
      continue;
    }
    const ext = extractUrlExtension(url);
    if (!ext) {
      errors.push(`第 ${i + 1} 个参考视频无法识别格式`);
      continue;
    }
    if (!allowed.includes(ext)) {
      errors.push(
        `第 ${i + 1} 个参考视频格式不支持（.${ext}）。` +
        `支持格式：${allowed.map((e) => `.${e}`).join('、')}`,
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 同时校验参考图和参考视频，合并所有错误。
 */
export function validateReferenceAssets(params: {
  referenceImages?: string[];
  referenceVideos?: string[];
}): AssetValidationResult {
  const imgResult = validateReferenceImages(params.referenceImages ?? []);
  const vidResult = validateReferenceVideos(params.referenceVideos ?? []);
  const errors = [...imgResult.errors, ...vidResult.errors];
  return { valid: errors.length === 0, errors };
}

export { REFERENCE_IMAGE_MAX_SIZE_MB, REFERENCE_VIDEO_MAX_SIZE_MB };
