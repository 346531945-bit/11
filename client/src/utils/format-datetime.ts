/**
 * 格式化 ISO 时间字符串为 YYYY-MM-DD HH:mm:ss
 * @param isoString ISO 时间字符串，支持 null / undefined
 * @returns 格式化后的时间字符串，空值返回 '—'
 */
export function formatDateTime(
  isoString: string | null | undefined,
): string {
  if (!isoString) return '—';
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  } catch {
    return isoString;
  }
}
