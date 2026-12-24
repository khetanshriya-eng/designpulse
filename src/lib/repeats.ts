/**
 * Repeat stories (2026-12-24, from the survey: 70% see the same story in
 * several places). Finds stories that are the same news from different
 * sources, so a page can show one card with "Also on …" instead of three.
 *
 * Precision over recall: a missed repeat costs one extra card, a wrong merge
 * hides a different story. Rules, tuned on 14 days of our own stories
 * (1,423 stories → 27 merges, all the same news):
 *   - Same headline (ignoring case/punctuation), any category, even from the
 *     same source: a repeat (the extra copy is hidden, never shown as "Also on").
 *   - Otherwise only news categories (tech news, AI & tools), only within
 *     3 days, never first-person, review or episode titles (separate takes,
 *     not the same report), and the headlines must share 3+ key words,
 *     covering half the shorter headline and 40% of the longer one.
 */
import type { SourceCategory } from "@/data/sources";

export type RepeatItem = {
  id: string;
  sourceId: string;
  title: string;
  category: SourceCategory | string;
  publishedAt: string;
};

const STOP = new Set(
  (
    "a an and the of for to in on at by with from into over after about as is are was were be been it its this that these those " +
    "your you our we they their his her new now just how why what when who will can could would should may more most than then " +
    "out up down off not no yes all any some via vs per says say said gets get got make makes made launches launch launched " +
    "announces announced adds added unveils unveiled introduces introducing rolls rolling roll starts start started first finally " +
    "today soon still also only even like here there one two three year years week weeks day days time way ways big bigger best " +
    "better top really ever never us uk eu"
  ).split(" ")
);
const NEWS = new Set(["tech-news", "ai-tools"]);
const OPINION = /(^|\s)(i|i’m|i'm|my|me)\s|review|tested|hands-on|opinion|podcast|episode|#\d/i;
const WINDOW_MS = 72 * 3600 * 1000;

function words(title: string): Set<string> {
  const out = new Set<string>();
  for (const w of title.toLowerCase().split(/[\s\-–—:,;!?()[\]"“”|/]+/)) {
    const n = w.replace(/[’']s$/, "").replace(/[^a-z0-9.]/g, "").replace(/\.+$/, "");
    if (n.length >= 3 && !STOP.has(n)) out.add(n);
  }
  return out;
}
const headlineKey = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function sameStory(
  a: RepeatItem & { k: Set<string>; key: string; t: number },
  b: RepeatItem & { k: Set<string>; key: string; t: number }
): boolean {
  if (!Number.isFinite(a.t) || !Number.isFinite(b.t) || Math.abs(a.t - b.t) > WINDOW_MS) return false;
  // Same headline is the same story, even from one source: Sidebar.io lists
  // some links twice (the article's URL and its own /out/ redirect).
  if (a.key && a.key === b.key) return true;
  if (a.sourceId === b.sourceId) return false;
  if (!NEWS.has(a.category) || !NEWS.has(b.category)) return false;
  if (OPINION.test(" " + a.title) || OPINION.test(" " + b.title)) return false;
  let shared = 0;
  for (const w of a.k) if (b.k.has(w)) shared++;
  const min = Math.min(a.k.size, b.k.size);
  const max = Math.max(a.k.size, b.k.size);
  return shared >= 3 && shared / min >= 0.5 && shared / max >= 0.4;
}

/** id → ids of the other stories that report the same news. Only ids with matches appear. */
export function findRepeats(items: RepeatItem[]): Record<string, string[]> {
  const rows = items.map((r) => ({ ...r, k: words(r.title), key: headlineKey(r.title), t: Date.parse(r.publishedAt) }));
  const parent = rows.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++)
      if (sameStory(rows[i], rows[j])) parent[find(i)] = find(j);
  const groups = new Map<number, string[]>();
  rows.forEach((r, i) => {
    const g = find(i);
    groups.set(g, [...(groups.get(g) ?? []), r.id]);
  });
  const out: Record<string, string[]> = {};
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    for (const id of ids) out[id] = ids.filter((x) => x !== id);
  }
  return out;
}

/**
 * One list, one card per story: keeps the first version of each repeat (list
 * order = priority) and lists the others on it as `alsoOn`. Generic over the
 * Article shape so this file stays free of UI imports.
 */
export function mergeRepeats<
  T extends { id: string; sourceId: string; title: string; category: string; publishedAt: string; url: string; alsoOn?: { id: string; sourceId: string; url: string }[] },
>(items: T[]): T[] {
  const groups = findRepeats(items);
  const byId = new Map(items.map((a) => [a.id, a]));
  const dropped = new Set<string>();
  const out: T[] = [];
  for (const a of items) {
    if (dropped.has(a.id)) continue;
    const mates = groups[a.id] ?? [];
    mates.forEach((m) => dropped.add(m));
    // "Also on" names other sources only; a same-source copy is just hidden.
    const others = mates.map((m) => byId.get(m)!).filter((r) => r.sourceId !== a.sourceId);
    out.push(others.length ? { ...a, alsoOn: others.map((r) => ({ id: r.id, sourceId: r.sourceId, url: r.url })) } : a);
  }
  return out;
}
