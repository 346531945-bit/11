/**
 * user_profile 自定义类型辅助工具。
 *
 * Drizzle 的 userProfile custom type 在 fromDriver 侧返回 string (userId)，
 * 但部分查询（如 select 整表时）会读到复合类型的 driver 表示，此时 TS 类型仍为 string，
 * 运行时可能是对象。本工具统一安全提取 user_id。
 */

/**
 * 从 createdBy / updatedBy 等 user_profile 列安全提取用户 ID。
 *
 * 背景：Drizzle schema 中 userProfile 类型声明为 string，但在某些查询路径下
 * （直接读整行、join 结果等）驱动层可能返回复合对象 { user_id: string }。
 * 用统一 helper 替代散落在各处的 `as unknown as { user_id?: string }` 断言。
 */
export function extractUserIdFromProfile(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const uid = obj.user_id;
    if (typeof uid === 'string') return uid;
  }
  return '';
}
