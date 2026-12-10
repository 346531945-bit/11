interface PostgresErrorFields {
  code?: string;
  constraint?: string;
  column?: string;
  table?: string;
  detail?: string;
  message?: string;
}

/**
 * 从 Drizzle / Postgres 错误对象中沿 cause 链找到最深层的原生 PG 错误字段。
 * Drizzle / 驱动可能把原始 pg 错误包在多层 cause 里。
 */
function findDeepestPostgresError(error: unknown): PostgresErrorFields | undefined {
  let current: unknown = error;
  let found: PostgresErrorFields | undefined;
  for (let depth = 0; depth < 6 && current && typeof current === 'object'; depth += 1) {
    const obj = current as Record<string, unknown>;
    if (typeof obj.code === 'string') {
      found = {
        code: obj.code,
        constraint: typeof obj.constraint === 'string' ? obj.constraint : undefined,
        column: typeof obj.column === 'string' ? obj.column : undefined,
        table: typeof obj.table === 'string' ? obj.table : undefined,
        detail: typeof obj.detail === 'string' ? obj.detail : undefined,
        message: typeof obj.message === 'string' ? obj.message : undefined,
      };
    }
    current = obj.cause;
  }
  return found;
}

/** 从 Drizzle / Postgres 错误对象中提取 SQLSTATE 错误码。 */
export function extractPostgresErrorCode(error: unknown): string | undefined {
  return findDeepestPostgresError(error)?.code;
}

/** 提取 Postgres 错误的 constraint 名称（最深层 cause）。 */
export function extractPostgresConstraint(error: unknown): string | undefined {
  return findDeepestPostgresError(error)?.constraint;
}

/** 提取 Postgres 错误的 column 名称（最深层 cause）。 */
export function extractPostgresColumn(error: unknown): string | undefined {
  return findDeepestPostgresError(error)?.column;
}

/** 提取 Postgres 错误的 table 名称（最深层 cause）。 */
export function extractPostgresTable(error: unknown): string | undefined {
  return findDeepestPostgresError(error)?.table;
}

/** 提取 Postgres 错误的 detail（最深层 cause）。 */
export function extractPostgresDetail(error: unknown): string | undefined {
  return findDeepestPostgresError(error)?.detail;
}

// PostgreSQL SQLSTATE 错误码常量
export const PG_UNIQUE_VIOLATION = '23505';
export const PG_FOREIGN_KEY_VIOLATION = '23503';
export const PG_NOT_NULL_VIOLATION = '23502';
export const PG_STRING_DATA_RIGHT_TRUNCATION = '22001';
export const PG_INSUFFICIENT_PRIVILEGE = '42501';
export const PG_UNDEFINED_COLUMN = '42703';
export const PG_TOO_MANY_CONNECTIONS = '53300';
export const PG_INTERNAL_ERROR = 'XX000';
export const PG_INVALID_TEXT_REPRESENTATION = '22P02';
