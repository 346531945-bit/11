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
    // 去掉 query string 和 hash
    const pathPart = url.split('?')[0].split('#')[0];
    const lastDot = pathPart.lastIndexOf('.');
    if (lastDot === -1) return '';
    const ext = pathPart.slice(lastDot + 1).toLowerCase();
    // 扩展名只包含字母数字，长度合理
    if (/^[a-z0-9]{1,10}$/.test(ext)) return ext;
    return '';
  } catch {
    return '';
  }
}

/**
 * 校验参考图 URL 列表：数量上限、扩展名白名单。
 * 返回所有错误，不提前终止。
 */
export function validateReferenceImages(urls: string[]): AssetValidationResult {
  const errors: string[] = [];

  // 数量校验
  if (urls.length > REFERENCE_IMAGE_MAX_COUNT) {
    errors.push(
      `参考图数量超过上限：最多 ${REFERENCE_IMAGE_MAX_COUNT} 张，当前 ${urls.length} 张`,
    );
  }

  // 扩展名校验（每张都检查，收集所有错误）
  const allowed = REFERENCE_IMAGE_EXTENSIONS as readonly string[];
  for (let i = 0; i < urls.length; i += 1) {
    const url = urls[i];
    if (!url || !url.trim()) {
      errors.push(`第 ${i + 1} 张参考图 URL 为空`);
      continue;
    }
    const ext = extractUrlExtension(url);
    if (!ext) {
      errors.push(`第 ${i + 1} 张参考图无法识别扩展名：${url}`);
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
 * 返回所有错误，不提前终止。
 */
export function validateReferenceVideos(urls: string[]): AssetValidationResult {
  const errors: string[] = [];

  // 数量校验
  if (urls.length > REFERENCE_VIDEO_MAX_COUNT) {
    errors.push(
      `参考视频数量超过上限：最多 ${REFERENCE_VIDEO_MAX_COUNT} 个，当前 ${urls.length} 个`,
    );
  }

  // 扩展名校验（每个都检查，收集所有错误）
  const allowed = REFERENCE_VIDEO_EXTENSIONS as readonly string[];
  for (let i = 0; i < urls.length; i += 1) {
    const url = urls[i];
    if (!url || !url.trim()) {
      errors.push(`第 ${i + 1} 个参考视频 URL 为空`);
      continue;
    }
    const ext = extractUrlExtension(url);
    if (!ext) {
      // 无扩展名的 URL 可能是重定向短链（如爆款复刻场景），放行由服务商判断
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
  referenceImages?: unknown[];
  referenceVideos?: string[];
}): AssetValidationResult {
  const imgUrls = (params.referenceImages ?? []).map((item) =>
    typeof item === 'string' ? item : (item && typeof item === 'object' ? String((item as Record<string, unknown>).localUrl ?? (item as Record<string, unknown>).url ?? '') : ''),
  );
  const imgResult = validateReferenceImages(imgUrls);
  const vidResult = validateReferenceVideos(params.referenceVideos ?? []);
  const errors = [...imgResult.errors, ...vidResult.errors];
  return { valid: errors.length === 0, errors };
}

// 大小校验仅文件上传模式可行；URL 模式不做大小校验（无法可靠获取远程文件大小）
export { REFERENCE_IMAGE_MAX_SIZE_MB, REFERENCE_VIDEO_MAX_SIZE_MB };
