export const dayMs = 86400000;
export const presets = {
  today: "todayLabel",
  yesterday: "yesterdayLabel",
  "7d": "week",
  "30d": "month",
  "90d": "quarterDays",
  month: "thisMonth",
  previous: "lastMonth",
} as const;
export type Period = { start: number; end: number; key: keyof typeof presets | "custom" };
export function dateKey(day: number) {
  return new Date(day * dayMs).toISOString().slice(0, 10);
}
export function period(value: string | null, today = Math.floor(Date.now() / dayMs)): Period {
  const now = new Date(today * dayMs);
  const month = (offset: number) =>
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1) / dayMs;
  const end = today + 1;
  if (value === "month") return { start: month(0), end, key: value };
  if (value === "previous") return { start: month(-1), end: month(0), key: value };
  if (value === "yesterday") return { start: today - 1, end: today, key: value };
  if (value === "today" || value === "7d" || value === "30d" || value === "90d") {
    return { start: end - (value === "today" ? 1 : parseInt(value, 10)), end, key: value };
  }
  if (value && /^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/.test(value)) {
    const start = Date.parse(value.slice(0, 10)) / dayMs,
      last = Date.parse(value.slice(-10)) / dayMs;
    if (
      start >= end - 90 &&
      last <= today &&
      last >= start &&
      dateKey(start) + ".." + dateKey(last) === value
    )
      return { start, end: last + 1, key: "custom" };
  }
  return { start: end - 30, end, key: "30d" };
}
export function inPeriod<T extends { day: number }>(rows: T[], { start, end }: Period) {
  return rows.filter((r) => r.day >= start && r.day < end);
}
export function previous(p: Period) {
  return { ...p, start: p.start - (p.end - p.start), end: p.start };
}
export function delta(current: number, base: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: base ? "percent" : "decimal",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(base ? (current - base) / base : current);
}
export function label(period: Period, locale: string) {
  const fmt = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return fmt.formatRange(period.start * dayMs, (period.end - 1) * dayMs);
}
