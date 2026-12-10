import { z } from 'zod';

/**
 * JSONB 字段解析用的 zod schema 集合。
 * 用于替换关键路径上的 `as unknown` 强转，提供运行时类型校验。
 * 校验失败时记录日志并返回安全默认值，不阻断主流程。
 */

// ===== 参考图/视频 =====

export const ReferenceImageItemSchema = z.object({
  fileId: z.string(),
  localUrl: z.string(),
  category: z.enum(['product', 'character', 'scene', 'style']).optional(),
  label: z.string().optional(),
  note: z.string().optional(),
  refIndex: z.number().int().optional(),
});

export type ReferenceImageItem = z.infer<typeof ReferenceImageItemSchema>;

// ===== 脚本相关 =====

export const ScriptShotSchema = z.object({
  shotNo: z.string(),
  duration: z.string(),
  shotType: z.string(),
  shotAngle: z.string(),
  transition: z.string(),
  description: z.string(),
  dialogueOriginal: z.string(),
  dialogueChinese: z.string(),
  subtitle: z.string(),
}).partial().passthrough();

export type ScriptShotParsed = z.infer<typeof ScriptShotSchema>;

// ===== 成片相关 =====

export const PrecheckItemSchema = z.object({
  name: z.string(),
  passed: z.boolean(),
  level: z.enum(['error', 'warning', 'info']),
  message: z.string(),
}).partial();

export const PrecheckDetailSchema = z.object({
  passed: z.boolean(),
  items: z.array(PrecheckItemSchema),
}).partial().passthrough();

export type PrecheckDetailParsed = z.infer<typeof PrecheckDetailSchema>;

export const ShotMaterialSchema = z.object({
  shotNo: z.string(),
  videoUrl: z.string(),
  audioUrl: z.string(),
  subtitle: z.string(),
  duration: z.number(),
}).partial().passthrough();

export type ShotMaterialParsed = z.infer<typeof ShotMaterialSchema>;

// ===== 安全解析工具 =====

export interface SafeParseResult<T> {
  data: T;
  success: boolean;
  error?: string;
}

/**
 * 安全解析 jsonb 值为 ReferenceImageItem[]。
 * 支持两种格式：字符串数组（URL）或对象数组（{fileId, localUrl}）。
 */
export function parseReferenceImages(raw: unknown): ReferenceImageItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item: unknown) => {
      if (typeof item === 'string') {
        return { fileId: item, localUrl: item };
      }
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const result: ReferenceImageItem = {
          fileId: String(obj.fileId ?? obj.id ?? ''),
          localUrl: String(obj.localUrl ?? obj.url ?? ''),
          category: (obj.category as ReferenceImageItem['category']) ?? undefined,
          label: obj.label !== undefined ? String(obj.label) : undefined,
          note: obj.note !== undefined ? String(obj.note) : undefined,
          refIndex: obj.refIndex !== undefined ? Number(obj.refIndex) : undefined,
        };
        return result;
      }
      return null;
    })
    .filter((item): item is ReferenceImageItem => item !== null);
}

/**
 * 安全解析 jsonb 值为字符串数组。
 */
export function parseStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((v: unknown) => String(v ?? ''));
}

/**
 * 安全解析 jsonb 值为 ScriptShot[]。
 * 字段缺失时填空字符串兜底。
 */
export function parseScriptShots(raw: unknown): ScriptShotParsed[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((s: unknown) => {
    const obj = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
    return {
      shotNo: String(obj.shotNo ?? ''),
      duration: String(obj.duration ?? ''),
      shotType: String(obj.shotType ?? ''),
      shotAngle: String(obj.shotAngle ?? ''),
      transition: String(obj.transition ?? '硬切'),
      description: String(obj.description ?? ''),
      dialogueOriginal: String(obj.dialogueOriginal ?? ''),
      dialogueChinese: String(obj.dialogueChinese ?? ''),
      subtitle: String(obj.subtitle ?? ''),
    };
  });
}

/**
 * 安全解析 jsonb 卖点数组（支持字符串或对象格式）。
 */
export function parseSellingPoints(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item: unknown) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        return String(obj.point ?? obj.text ?? obj.content ?? '');
      }
      return '';
    })
    .filter((s: string) => s.trim().length > 0);
}

/**
 * 安全解析 shotMaterials 数组。
 */
export function parseShotMaterials(raw: unknown): ShotMaterialParsed[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((s: unknown) => {
    const obj = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
    return {
      shotNo: String(obj.shotNo ?? ''),
      videoUrl: String(obj.videoUrl ?? ''),
      audioUrl: String(obj.audioUrl ?? ''),
      subtitle: String(obj.subtitle ?? ''),
      duration: Number(obj.duration ?? 0),
    };
  });
}

/**
 * 安全解析 precheckDetail 对象。
 */
export function parsePrecheckDetail(raw: unknown): PrecheckDetailParsed {
  if (!raw || typeof raw !== 'object') return { passed: false, items: [] };
  const obj = raw as Record<string, unknown>;
  const itemsRaw = Array.isArray(obj.items) ? obj.items : [];
  const items: { name?: string; passed?: boolean; level?: 'error' | 'warning' | 'info'; message?: string }[] = itemsRaw.map((item: unknown) => {
    const i = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const lvl = i.level === 'error' || i.level === 'warning' || i.level === 'info'
      ? i.level
      : 'info';
    return {
      name: String(i.name ?? ''),
      passed: Boolean(i.passed),
      level: lvl as 'error' | 'warning' | 'info',
      message: String(i.message ?? ''),
    };
  });
  return {
    passed: Boolean(obj.passed),
    items,
  };
}

/**
 * 通用 zod 安全解析包装器：失败时返回 fallback 并打日志。
 */
export function safeParseWithSchema<T>(
  raw: unknown,
  schema: z.ZodType<T>,
  fallback: T,
  fieldName: string,
  logger: { error: (msg: string, ...args: unknown[]) => void },
  context = '',
): T {
  try {
    const result = schema.safeParse(raw);
    if (result.success) {
      return result.data;
    }
    logger.error(
      `[jsonb 校验失败] ${fieldName}${context ? ` (${context})` : ''}: ${
        JSON.stringify(result.error)
      }`,
    );
  } catch (err) {
    logger.error(
      `[jsonb 解析异常] ${fieldName}${context ? ` (${context})` : ''}: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }
  return fallback;
}
