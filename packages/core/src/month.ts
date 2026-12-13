/** A month is stored as the ISO date of its first day: "2026-12-01". */
export type Month = `${number}-${string}-01`;

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])-01$/;

export function isMonth(value: string): value is Month {
  return MONTH_RE.test(value);
}

export function toMonth(date: Date): Month {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01` as Month;
}

export function addMonths(month: Month, n: number): Month {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return toMonth(new Date(Date.UTC(y, m - 1 + n, 1)));
}
