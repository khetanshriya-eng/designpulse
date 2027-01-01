/**
 * Weekly and monthly roundups (/roundup/week-2026-12-21, /roundup/2026-12):
 * each day's top story and editor's pick, on one page with a lasting address.
 * Search and AI answers look for "design news this week" or "best design
 * articles of December"; a page per day can't answer that.
 *
 * Dates are IST edition days as YYYY-MM-DD. Weeks run Monday to Sunday.
 */
export type Roundup = { kind: "week" | "month"; id: string; from: string; to: string; first: string; last: string; days: number };

/** Days a period needs before it gets a page. */
const MIN_DAYS = 3;
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function parseRoundup(id: string): Pick<Roundup, "kind" | "id" | "from" | "to"> | null {
  const week = id.match(/^week-(\d{4}-\d{2}-\d{2})$/)?.[1];
  if (week) {
    const ms = Date.parse(`${week}T00:00:00Z`);
    if (Number.isNaN(ms) || iso(ms) !== week || new Date(ms).getUTCDay() !== 1) return null;
    return { kind: "week", id, from: week, to: iso(ms + 6 * DAY) };
  }
  const m = id.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (!m) return null;
  return { kind: "month", id, from: `${id}-01`, to: iso(Date.UTC(+m[1], +m[2], 0)) };
}

/** Every week and month with enough editions, newest first. */
export function listRoundups(dates: string[]): Roundup[] {
  const ids = new Map<string, string[]>();
  for (const d of dates) {
    const ms = Date.parse(`${d}T00:00:00Z`);
    const monday = iso(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY);
    for (const id of [`week-${monday}`, d.slice(0, 7)]) ids.set(id, [...(ids.get(id) ?? []), d]);
  }
  return [...ids]
    .filter(([, ds]) => ds.length >= MIN_DAYS)
    .map(([id, ds]) => {
      const sorted = [...ds].sort();
      return { ...parseRoundup(id)!, first: sorted[0], last: sorted.at(-1)!, days: ds.length };
    })
    .sort((a, b) => b.from.localeCompare(a.from));
}

export const roundupPath = (r: { id: string }) => `/roundup/${r.id}`;

export function roundupName(r: Pick<Roundup, "kind" | "from" | "to">): string {
  if (r.kind === "month")
    return new Date(`${r.from}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  return `${shortDate(r.from, r.from.slice(0, 4) !== r.to.slice(0, 4))} to ${shortDate(r.to, true)}`;
}

/** "21 Dec" or "21 Dec 2026". */
export function shortDate(iso: string, year = false): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(year ? { year: "numeric" as const } : {}),
    timeZone: "UTC",
  });
}
