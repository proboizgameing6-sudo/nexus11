export type UsageRow = { day: string; module: string; seconds: number };
export const localDay = (offset = 0, now = new Date()) => { const d = new Date(now); d.setDate(d.getDate() - offset); return d.toLocaleDateString("en-CA"); };
export function summarize(rows: UsageRow[], now = new Date()) {
  const since = (days: number) => rows.filter((r) => r.day >= localDay(days - 1, now)).reduce((s, r) => s + r.seconds, 0);
  const byModule = new Map<string, number>();
  for (const r of rows) byModule.set(r.module, (byModule.get(r.module) ?? 0) + r.seconds);
  return {
    total: rows.reduce((s, r) => s + r.seconds, 0), today: since(1), week: since(7), month: since(30),
    modules: [...byModule].sort((a, b) => b[1] - a[1]),
    daily: Array.from({ length: 14 }, (_, i) => { const day = localDay(13 - i, now); return { day, seconds: rows.filter((r) => r.day === day).reduce((s, r) => s + r.seconds, 0) }; }),
  };
}
export const duration = (s: number) => (s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`);
