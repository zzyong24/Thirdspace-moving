/**
 * 时间展示格式（UI_RULES §4）：今天内 `HH:mm`，跨天 `MM-dd HH:mm`。
 * 备注：候选迁移到 src/shared/vocabulary.ts（本切片不改 shared，先在页面域落地；
 * 若后续第二处需要，应上报扩展 vocabulary 而非复制本文件）。
 */
export function formatTimestamp(iso: string, now: Date = new Date()): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  const hm = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
  const sameDay =
    t.getFullYear() === now.getFullYear() &&
    t.getMonth() === now.getMonth() &&
    t.getDate() === now.getDate();
  return sameDay ? hm : `${pad(t.getMonth() + 1)}-${pad(t.getDate())} ${hm}`;
}
