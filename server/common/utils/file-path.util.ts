/**
 * 解析内部文件路径，提取 bucketId 和 filePath
 *
 * 支持格式：
 * - /storage/object/<bucketId>/<filePath>
 * - <bucketId>/<filePath>（无前缀的裸 bucket/path）
 *
 * 解析失败返回 null。
 */
export function parseInternalFilePath(
  filePath: string,
): { bucketId: string; filePath: string } | null {
  if (!filePath) return null;

  const match = filePath.match(/storage\/object\/([^/]+)\/(.+)$/);
  if (match) {
    return { bucketId: match[1], filePath: match[2] };
  }

  const slashIdx = filePath.indexOf('/');
  if (slashIdx > 0 && slashIdx < filePath.length - 1) {
    return {
      bucketId: filePath.slice(0, slashIdx),
      filePath: filePath.slice(slashIdx + 1),
    };
  }

  return null;
}
