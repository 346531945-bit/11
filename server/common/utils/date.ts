/**
 * Safe date helpers to work around customTimestamptz.fromDriver
 * not handling NULL (returns new Date(null) = 1970-01-01 instead of null).
 *
 * When a database timestamptz column is NULL, the driver passes null
 * to fromDriver. The current customTimestamptz implementation does
 * new Date(null) which produces a valid Date at epoch (1970-01-01).
 *
 * These helpers detect that "null-masquerading-as-epoch" case and
 * return null/undefined instead.
 */

const EPOCH_ZERO_MS = 0;

/**
 * Returns true if the date is the epoch zero sentinel produced by
 * new Date(null) — meaning the underlying DB value was actually NULL.
 */
function isNullDate(value: Date | null | undefined): boolean {
  return value instanceof Date && value.getTime() === EPOCH_ZERO_MS;
}

/**
 * Convert a possibly-null DB date to an ISO string.
 * Returns undefined if the date is null or the epoch-zero sentinel.
 */
export function safeDateIso(value: Date | null | undefined): string | undefined {
  if (value == null || isNullDate(value)) return undefined;
  return value.toISOString();
}

/**
 * Convert a possibly-null DB date to an ISO string or null.
 * Returns null if the date is null or the epoch-zero sentinel.
 */
export function safeDateIsoOrNull(value: Date | null | undefined): string | null {
  if (value == null || isNullDate(value)) return null;
  return value.toISOString();
}
