import { db } from "./db.ts";

export const ACTIVITY_KINDS = ["lens_created", "reaction_added", "reaction_removed", "lens_reported", "lens_deleted"] as const;
type ActivityKind = typeof ACTIVITY_KINDS[number];
const DAY_MS = 86_400_000;
const increment = db.query(`
  INSERT INTO operator_activity_days (day, kind, count) VALUES (?, ?, 1)
  ON CONFLICT (day, kind) DO UPDATE SET count = count + 1
`);

// Called inside the transaction that owns the corresponding successful mutation.
export function recordActivity(kind: ActivityKind, now = Date.now()): void {
  increment.run(new Date(now).toISOString().slice(0, 10), kind);
}

export function readActivity(days: number, now = Date.now()) {
  const today = Math.floor(now / DAY_MS) * DAY_MS;
  const since = today - (days - 1) * DAY_MS;
  const startedAt = db.query<{ started_at: number }, []>("SELECT started_at FROM operator_activity_coverage WHERE singleton = 1").get()!.started_at;
  const rows = db.query<{ day: string; kind: ActivityKind; count: number }, [string, string]>(
    "SELECT day, kind, count FROM operator_activity_days WHERE day >= ? AND day <= ? ORDER BY day, kind",
  ).all(new Date(since).toISOString().slice(0, 10), new Date(today).toISOString().slice(0, 10));
  const daily = Array.from({ length: days }, (_, index) => ({
    day: new Date(since + index * DAY_MS).toISOString().slice(0, 10),
    counts: Object.fromEntries(ACTIVITY_KINDS.map(kind => [kind, 0])) as Record<ActivityKind, number>,
  }));
  const byDay = new Map(daily.map(row => [row.day, row]));
  const totals = Object.fromEntries(ACTIVITY_KINDS.map(kind => [kind, 0])) as Record<ActivityKind, number>;
  for (const row of rows) {
    if (!ACTIVITY_KINDS.includes(row.kind)) continue;
    byDay.get(row.day)!.counts[row.kind] = row.count;
    totals[row.kind] += row.count;
  }
  return { timezone: "UTC", startedAt, since, until: now, historicalBackfill: false, totals, daily };
}
