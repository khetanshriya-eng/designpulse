/**
 * Server-side data access. Every function returns UI-shaped `Article` objects
 * (via the adapter) so pages can stay close to their original layout code.
 *
 * Caching: all queries are server-side and called from React Server Components.
 * We rely on Next.js's default per-request memoization; no global cache.
 *
 * NULL summaries are excluded everywhere by default — an article without a
 * summary isn't ready to be shown to a reader. The summarizer fills these in.
 */
import "server-only";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/lib/db/client";
import { sourcePriority, type SourceCategory } from "@/data/sources";
import { isAiThemed, isCaseStudy, isInterview, toolTipScore } from "@/lib/ai-themed";
import { hasRealImage } from "@/lib/article-image";
import {
  rowsToArticles,
  rowToArticle,
  type ArticleWithSource,
} from "./adapter";
import { designFit, isOffBrand, isOffTopic } from "@/lib/content/filter";
import type { Article, AlsoOn } from "@/data/articles";
import { findRepeats } from "@/lib/repeats";

// Explicit columns, NOT "*": "*" also pulled raw_content (each article's full
// fetched text, only the summarizer needs it) and the fts vector, so a
// 60-row search moved megabytes and took ~1.2 s (2026-11-24).
const SELECT =
  "id, source_id, title, original_url, summary, thumbnail_url, thumb_path, author, published_at, fetched_at, read_minutes, duration_minutes, category, content_type, is_featured, is_must_read, content_hash, created_at, sources(*)";

/**
 * Get the daily edition: hero, editor's pick, must-reads, plus a fallback
 * date so the UI knows what to display.
 *
 * If no edition row exists for `date`, we fall back to the most recent one.
 * Hero & editor's pick come from the edition row's foreign keys; must-reads
 * are pulled by `is_must_read = true` (auto-curation flags these globally,
 * so we read the current set rather than per-edition).
 */
export type EditionView = {
  date: string;
  hero: Article | null;
  editorsPick: Article | null;
  mustReads: Article[];
};

/*
 * Page-level caching: all the read queries below are wrapped in
 * unstable_cache(revalidate: 600). Content only changes when the cron
 * pipeline runs (00:30 / 14:30 UTC), so 10-minute staleness is invisible —
 * but it collapses the ~13 Supabase round-trips a cold homepage render used
 * to make into cache reads (QA audit 2026-06-10: TTFB 1–3s → target <600ms).
 * Cache keys include function args, so per-date / per-category entries are
 * distinct.
 */
export const getEdition = unstable_cache(
  async (date?: string): Promise<EditionView | null> => {
    const sb = createPublicClient();

    let ed;
    if (date) {
      // An explicitly-requested date must exist — no fallback. Otherwise
      // /edition/<any-garbage-date> would silently render the latest edition
      // (duplicate content under infinite URLs; QA audit 2026-06-10).
      const res = await sb
        .from("editions")
        .select("*")
        .eq("edition_date", date)
        .maybeSingle();
      if (res.error) throw res.error;
      ed = res.data;
      if (!ed) return null;
    } else {
      // No date requested (homepage): most recent edition.
      const res = await sb
        .from("editions")
        .select("*")
        .order("edition_date", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (res.error) throw res.error;
      ed = res.data;
    }
    if (!ed) return null;

    const [hero, pick] = await Promise.all([
      ed.hero_article_id ? getArticleById(ed.hero_article_id) : Promise.resolve(null),
      ed.editors_pick_id ? getArticleById(ed.editors_pick_id) : Promise.resolve(null),
    ]);

    // Must-read renders as 1 large + 4 stacked = 5. Exclude hero/pick so they
    // never repeat, and backfill (inside getMustReads) so the section is always
    // full — never a half-empty column.
    const excludeIds = [hero?.id, pick?.id].filter((x): x is string => !!x);
    const mr = await getMustReads(5, excludeIds);

    return {
      date: ed.edition_date,
      hero,
      editorsPick: pick,
      mustReads: mr,
    };
  },
  ["edition-view"],
  { revalidate: 600, tags: ["content"] }
);

/**
 * Edition dates available in the DB, newest first.
 *
 * Cached (10 min): this + getArticleCount run on EVERY
 * navigation via the root-layout <Navigation>, so caching them is the biggest
 * tab-to-tab / page-to-page speedup — each navigation then only pays for the
 * page's own query. Data changes twice daily, so 10-min staleness is fine.
 */
export const listEditionDates = unstable_cache(
  async (limit = 30): Promise<string[]> => {
    const sb = createPublicClient();
    const { data, error } = await sb
      .from("editions")
      .select("edition_date")
      .order("edition_date", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []).map((r) => r.edition_date);
  },
  ["edition-dates"],
  { revalidate: 600, tags: ["content"] }
);

async function getArticleById(id: string): Promise<Article | null> {
  const sb = createPublicClient();
  const { data, error } = await sb
    .from("articles")
    .select(SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return rowToArticle(data as ArticleWithSource);
}

/**
 * One story for its share page (/s/<id>, 2026-12-23). Null when the id is
 * unknown or the story isn't ready to show (no summary yet).
 */
export const getStory = unstable_cache(
  async (id: string): Promise<Article | null> => {
    // A row the site never shows (no date, say) is a 404, not a crash.
    const a = await getArticleById(id).catch(() => null);
    return a && a.summary && a.publishedAt ? a : null;
  },
  ["story-v1"],
  { revalidate: 600, tags: ["content"] }
);

/**
 * "In your tools" (2026-12-23, from the survey: the most common ask was what
 * changed in their tools and how to use it). The newest story from the last
 * 7 days that names a design tool and is a how-to (first) or a non-AI change
 * readers can use (toolTipScore). Null on days with none, and the slot hides.
 */
export const getToolTip = unstable_cache(
  async (excludeIds: string[] = []): Promise<Article | null> => {
    const pool = await fetchLatestPool(200, excludeIds, 7, "exclude-tech");
    // How-tos first, then the newest.
    const hit = pool
      .map((r) => ({ r, score: toolTipScore(r.title ?? "") }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || Date.parse(b.r.published_at ?? "") - Date.parse(a.r.published_at ?? ""))[0]?.r;
    return hit ? rowToArticle(hit) : null;
  },
  ["tool-tip-v3"],
  { revalidate: 600, tags: ["content"] }
);

/**
 * "How they did it" (2026-12-24, canvas 10A): today's case study (newest from
 * 3 days, then 7; picture first) and the latest designer interview (10 days).
 * Either can be null; the section hides when both are.
 */
export const getHowTheyDidIt = unstable_cache(
  async (excludeIds: string[] = []): Promise<{ caseStudy: Article | null; interview: Article | null }> => {
    const pool = await fetchLatestPool(300, excludeIds, 10, "exclude-tech");
    const slugOf = (r: ArticleWithSource) => (Array.isArray(r.sources) ? r.sources[0] : r.sources)?.slug ?? "";
    const age = (r: ArticleWithSource) => Date.now() - Date.parse(r.published_at ?? "");
    const DAY = 24 * 3600 * 1000;
    const cases = pool.filter((r) => r.category !== "ai-tools" && isCaseStudy(r.title ?? "")).map((r) => ({ r, a: rowToArticle(r) }))
      .filter((x): x is { r: ArticleWithSource; a: Article } => !!x.a);
    const pickCase = (days: number) =>
      cases
        .filter((x) => age(x.r) < days * DAY)
        .sort((x, y) => Number(hasRealImage(y.a)) - Number(hasRealImage(x.a)) || age(x.r) - age(y.r))[0]?.a ?? null;
    const caseStudy = pickCase(3) ?? pickCase(7);
    // Interviews don't wait for a summary: long videos are often summarized
    // days late (Dive Club, 24 Dec), and the card works without one.
    const sb = createPublicClient();
    let q = sb
      .from("articles")
      .select(SELECT)
      .in("category", ["youtube", "podcasts"])
      .not("title", "is", null)
      .gte("published_at", new Date(Date.now() - 10 * DAY).toISOString())
      .order("published_at", { ascending: false })
      .limit(120);
    if (excludeIds.length) q = q.not("id", "in", `(${excludeIds.join(",")})`);
    const { data: media } = await q;
    const iv = ((media ?? []) as ArticleWithSource[]).find((r) => isInterview(slugOf(r), r.title ?? ""));
    return { caseStudy, interview: iv ? rowToArticle(iv) : null };
  },
  ["how-they-did-it-v2"],
  { revalidate: 600, tags: ["content"] }
);

/**
 * Repeat stories across the last 4 days (2026-12-24): article id → the other
 * versions of the same news. Pages show one card and list the rest as
 * "Also on". Small rows only (no summaries), cached like everything else.
 */
export const getRepeats = unstable_cache(
  async (): Promise<Record<string, AlsoOn[]>> => {
    const sb = createPublicClient();
    const cutoff = new Date(Date.now() - 4 * 24 * 3600 * 1000).toISOString();
    const { data, error } = await sb
      .from("articles")
      .select("id, title, category, published_at, original_url, sources(slug)")
      .not("summary", "is", null)
      .neq("summary", "")
      .gte("published_at", cutoff)
      .order("published_at", { ascending: false })
      .limit(800);
    if (error) throw error;
    type Row = { id: string; title: string | null; category: string; published_at: string | null; original_url: string; sources: { slug: string } | { slug: string }[] | null };
    const rows = ((data ?? []) as Row[]).filter((r) => r.title && r.published_at);
    const slug = (r: Row) => (Array.isArray(r.sources) ? r.sources[0] : r.sources)?.slug ?? "";
    const byId = new Map(rows.map((r) => [r.id, r]));
    const groups = findRepeats(
      rows.map((r) => ({ id: r.id, sourceId: slug(r), title: r.title ?? "", category: r.category, publishedAt: r.published_at ?? "" }))
    );
    const out: Record<string, AlsoOn[]> = {};
    for (const [id, mates] of Object.entries(groups)) {
      out[id] = mates.map((m) => byId.get(m)!).map((r) => ({ id: r.id, sourceId: slug(r), url: r.original_url }));
    }
    return out;
  },
  ["repeats-v2"],
  { revalidate: 600, tags: ["content"] }
);

/**
 * Curated must-reads, backfilled to `limit` so the homepage section is always
 * full (1 large + 4 stacked). Curated picks (is_must_read) come first; if the
 * curator flagged fewer than `limit`, recent summarized articles fill the rest
 * (still good articles, just not hand-picked). Excludes `excludeIds` (hero +
 * editor's pick) so nothing repeats.
 */
export async function getMustReads(
  limit = 5,
  excludeIds: string[] = []
): Promise<Article[]> {
  const sb = createPublicClient();
  let q = sb
    .from("articles")
    .select(SELECT)
    .eq("is_must_read", true)
    .not("summary", "is", null)
    .neq("summary", "")
    .not("title", "is", null)
    .neq("title", "")
    .not("title", "ilike", "http%")
    .not("title", "ilike", "www.%")
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(limit + excludeIds.length);
  if (excludeIds.length) q = q.not("id", "in", `(${excludeIds.join(",")})`);
  const { data, error } = await q;
  if (error) throw error;

  const picked = ((data ?? []) as ArticleWithSource[]).filter(
    (r) => !excludeIds.includes(r.id)
  );

  // Backfill from recent articles if the curator under-filled (quiet days,
  // weekends). The backfill obeys the curator's rules: no tier-3 tech/gadget
  // sources and at most 2 AI-themed stories. Without this, a Verge car story
  // filled a must-read slot on 28 Nov 2026.
  if (picked.length < limit) {
    const haveIds = new Set<string>([...excludeIds, ...picked.map((r) => r.id)]);
    const pool = await fetchLatestPool(limit * 8, [...haveIds], 30);
    const slugOf = (r: ArticleWithSource) =>
      (Array.isArray(r.sources) ? r.sources[0] : r.sources)?.slug ?? "";
    let aiCount = picked.filter((r) => isAiThemed(r.title ?? "")).length;
    for (const row of pool) {
      if (picked.length >= limit) break;
      if (haveIds.has(row.id)) continue;
      if (sourcePriority(slugOf(row)) > 2) continue;
      const ai = isAiThemed(row.title ?? "");
      if (ai && aiCount >= 2) continue;
      picked.push(row);
      haveIds.add(row.id);
      if (ai) aiCount += 1;
    }
  }

  return rowsToArticles(picked.slice(0, limit));
}

/**
 * Pick `limit` articles from `pool` while enforcing at most `maxPerSource`
 * items from any single source. Pool is assumed to be ordered by recency
 * (newest first). The first pass takes the newest of each source until
 * we hit the per-source cap; a second pass fills any remaining slots from
 * the leftovers. This way a busy source (e.g. Prototypr publishing 12
 * items in one day) can't crowd out fresher items from other sources,
 * but the result is still ordered by recency.
 */
function diversifyBySource(
  pool: ArticleWithSource[],
  limit: number,
  maxPerSource = 2
): ArticleWithSource[] {
  const picked: ArticleWithSource[] = [];
  const perSource = new Map<string, number>();
  const leftovers: ArticleWithSource[] = [];

  for (const row of pool) {
    const sourceId = row.source_id ?? "unknown";
    const count = perSource.get(sourceId) ?? 0;
    if (count < maxPerSource) {
      picked.push(row);
      perSource.set(sourceId, count + 1);
      if (picked.length >= limit) return picked;
    } else {
      leftovers.push(row);
    }
  }
  // Backfill if we under-filled because the pool was too small or too
  // source-concentrated.
  for (const row of leftovers) {
    if (picked.length >= limit) break;
    picked.push(row);
  }
  return picked;
}

/**
 * Most recent N articles with a real summary. Used for the "Latest" grid
 * on the homepage. Three layered constraints, in order:
 *
 *   1. Recency window: only articles published in the last 7 days are
 *      eligible. The section literally claims to be "latest", so a
 *      10-day-old Prototypr entry doesn't belong even if it's the
 *      newest thing the DB has.
 *   2. Source diversity: at most 2 articles per source, so one busy
 *      feed can't dominate the grid.
 *   3. Hero/editor's-pick exclusion via `excludeIds`.
 *
 * If the 7-day window yields fewer than `limit` items, we expand to 14
 * then 30 days so the section still renders something rather than
 * collapsing to nothing on slow news weeks. The kicker/description above
 * the section is computed separately from the actual ages and will say
 * "Recent highlights" instead of "Fresh from the past 24 hours" when
 * the data is older.
 */
export const getLatest = unstable_cache(
  async (limit = 6, excludeIds: string[] = []): Promise<Article[]> => {
    const windows = [7, 14, 30]; // days, in order of preference
    for (const days of windows) {
      const pool = await latestPool(limit, excludeIds, days);
      const picked = balanceByCategory(pool, limit);
      if (picked.length >= limit) {
        return rowsToArticles(picked);
      }
    }
    // Even with a 30-day window we can't fill the slot. Return whatever we
    // have rather than nothing.
    const pool = await latestPool(limit, excludeIds, 30);
    return rowsToArticles(balanceByCategory(pool, limit));
  },
  ["latest-articles-v5"],
  { revalidate: 600, tags: ["content"] }
);

/**
 * Every displayable article from ONE edition's era: the 7 days ENDING at the
 * end of the edition date. This makes a past edition page a faithful snapshot
 * of what the homepage looked like that day — the homepage's category
 * sections show the freshest stories of the trailing WEEK (its freshness gate
 * is 168h), so a stricter window here starved past editions' sections while
 * "today" looked full. Newest-first, so the head of the pool is still the
 * edition day itself; nothing published after the edition date can appear.
 */
export const getArticlesForEdition = unstable_cache(
  async (date: string, limit = 120): Promise<Article[]> => {
    const dayStartMs = Date.parse(`${date}T00:00:00Z`);
    const windowStart = new Date(
      dayStartMs - 6 * 24 * 60 * 60 * 1000
    ).toISOString();
    const windowEnd = new Date(dayStartMs + 24 * 60 * 60 * 1000).toISOString();
    const sb = createPublicClient();
    const { data, error } = await sb
      .from("articles")
      .select(SELECT)
      // Only the categories the edition page actually renders. Without this,
      // high-volume tech-news floods the newest-first `limit` and pushes the
      // week's older design stories out of the pool — which is exactly what
      // kept UX & Thinking below its 2-story bar on past editions.
      .in("category", [
        "design-tools",
        "ux-thinking",
        "inspiration",
        "youtube",
        "ai-tools",
        "newsletters",
        "product",
      ])
      .gte("published_at", windowStart)
      .lt("published_at", windowEnd)
      .not("summary", "is", null)
      .neq("summary", "")
      .not("title", "is", null)
      .neq("title", "")
      .not("title", "ilike", "http%")
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(limit);
    if (error) throw error;
    const rows = ((data ?? []) as ArticleWithSource[]).filter(
      (r) => !isOffBrand(r.title ?? "", r.original_url ?? "") && !isOffTopic(r.title, r.category)
    );
    return rowsToArticles(rows);
  },
  ["articles-for-edition-v2"],
  { revalidate: 600, tags: ["content"] }
);

/**
 * Balance a recency-sorted pool across categories so one high-volume category
 * (esp. tech-news) can't flood the "Latest" grid. Round-robin: take the
 * freshest of each category, then the second-freshest, etc., capped at
 * `maxPerCategory`. Design-leaning: tier-3 (tech-news) categories fill last,
 * so the grid leads with design/product/AI and only shows tech if slots
 * remain. The result is re-sorted newest-first so it still reads as "latest".
 */
function balanceByCategory(
  pool: ArticleWithSource[],
  limit: number,
  maxPerCategory = 2
): ArticleWithSource[] {
  const byCat = new Map<string, ArticleWithSource[]>();
  for (const row of pool) {
    const arr = byCat.get(row.category) ?? [];
    arr.push(row); // pool already newest-first, so each list is too
    byCat.set(row.category, arr);
  }
  const freshness = (r: ArticleWithSource) =>
    new Date(r.published_at ?? 0).getTime();
  // Design categories lead; AI & Tools next; tech-news (the only tier-3
  // category) always last. A first visit read as a general tech feed when
  // AI/tech filled the opening cards (2026-11-24 review).
  const rank = (c: string) => (c === "tech-news" ? 2 : c === "ai-tools" ? 1 : 0);
  const cats = [...byCat.keys()].sort((a, b) => {
    const at = rank(a);
    const bt = rank(b);
    if (at !== bt) return at - bt;
    return freshness(byCat.get(b)![0]) - freshness(byCat.get(a)![0]);
  });

  // Fill tier by tier: every design category (up to maxPerCategory each)
  // before AI & Tools, and AI before tech-news, so tech only appears when
  // design can't fill the grid.
  const picked: ArticleWithSource[] = [];
  for (const tier of [0, 1, 2]) {
    const tierCats = cats.filter((c) => rank(c) === tier);
    for (let round = 0; round < maxPerCategory && picked.length < limit; round++) {
      for (const cat of tierCats) {
        const item = byCat.get(cat)![round];
        if (item) {
          picked.push(item);
          if (picked.length >= limit) break;
        }
      }
    }
  }
  // Backfill from the rest of the pool (recency order) if still short.
  if (picked.length < limit) {
    const have = new Set(picked.map((p) => p.id));
    for (const row of pool) {
      if (picked.length >= limit) break;
      if (!have.has(row.id)) {
        picked.push(row);
        have.add(row.id);
      }
    }
  }
  // Re-sort newest-first so the section still reads as "latest".
  return picked.sort((a, b) => freshness(b) - freshness(a)).slice(0, limit);
}

/**
 * The Latest pool, fetched in two parts. Tech news publishes far more than
 * design sources, so one newest-first query was mostly tech after a weekend
 * and the design-first balancing had nothing to work with: three tech
 * stories opened Latest on 30 Nov 2026. Design and AI come first; a small
 * tech pool only backfills.
 */
async function latestPool(
  limit: number,
  excludeIds: string[],
  withinDays: number
): Promise<ArticleWithSource[]> {
  const [main, tech] = await Promise.all([
    fetchLatestPool(limit * 10, excludeIds, withinDays, "exclude-tech"),
    fetchLatestPool(limit * 2, excludeIds, withinDays, "only-tech"),
  ]);
  return [...main, ...tech];
}

async function fetchLatestPool(
  poolSize: number,
  excludeIds: string[],
  withinDays: number,
  tech: "any" | "exclude-tech" | "only-tech" = "any"
): Promise<ArticleWithSource[]> {
  const sb = createPublicClient();
  const cutoff = new Date(Date.now() - withinDays * 24 * 3600 * 1000).toISOString();
  let q = sb
    .from("articles")
    .select(SELECT)
    .not("summary", "is", null)
    .neq("summary", "")
    // Title guards: never surface a broken "raw URL" card (no/empty/url title).
    .not("title", "is", null)
    .neq("title", "")
    .not("title", "ilike", "http%")
    .not("title", "ilike", "www.%")
    .gte("published_at", cutoff)
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(Math.max(poolSize, 30) + excludeIds.length);
  if (excludeIds.length) q = q.not("id", "in", `(${excludeIds.join(",")})`);
  if (tech === "exclude-tech") q = q.neq("category", "tech-news");
  if (tech === "only-tech") q = q.eq("category", "tech-news");
  const { data, error } = await q;
  if (error) throw error;
  // Content filter: drop off-brand deal/listicle/gadget items from the feed
  // pool (this helper backs both getLatest and the must-read backfill).
  return ((data ?? []) as ArticleWithSource[]).filter(
    (r) => !isOffBrand(r.title, r.original_url) && !isOffTopic(r.title, r.category)
  );
}

/** AI stories worth a designer's time, best fit first (newest first within a fit). */
function forDesigners(pool: ArticleWithSource[]): ArticleWithSource[] {
  return pool
    .map((r) => ({ r, fit: designFit(r.title ?? "") }))
    .filter((x) => x.fit > 0)
    .sort((a, b) => b.fit - a.fit)
    .map((x) => x.r);
}

/**
 * Top N from one category — used by the homepage's category pairs.
 * Diversifies by source (max 1 per source) so a 2-card preview shows
 * articles from two distinct sources rather than two from the same one.
 */
export const getByCategory = unstable_cache(
  async (
    category: SourceCategory,
    limit = 2,
    excludeIds: string[] = []
  ): Promise<Article[]> => {
    const sb = createPublicClient();
    const poolSize = Math.max(limit * 6, 18);
    // The Inspiration strip is image + title only (ArticleImage falls back to
    // the pixel mosaic), so it doesn't need a summary. Requiring one hid
    // gallery posts — an Awwwards "site of the day" is just a site name, which
    // the summarizer correctly SKIPs as too thin — leaving the strip to
    // whichever gallery feed happens to write prose.
    const visualOnly = category === "inspiration";
    let q = sb.from("articles").select(SELECT).eq("category", category);
    if (!visualOnly) q = q.not("summary", "is", null).neq("summary", "");
    q = q
      .not("title", "is", null)
      .neq("title", "")
      .not("title", "ilike", "http%")
      .not("title", "ilike", "www.%")
      // nullsFirst:false keeps dated (fresh) articles in the lead and lets
      // null-dated ones backfill the tail — so a thin category still fills its
      // 2-card preview rather than showing a lonely single card, while the
      // lead card is never a stale fetched_at fallback.
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(poolSize + excludeIds.length);
    if (excludeIds.length) q = q.not("id", "in", `(${excludeIds.join(",")})`);

    const { data, error } = await q;
    if (error) throw error;
    const pool = ((data ?? []) as ArticleWithSource[]).filter(
      (r) => !isOffBrand(r.title, r.original_url) && !isOffTopic(r.title, r.category)
    );
    // "Inspiration" is a VISUAL section (site showcases, award galleries), so
    // keep only gallery-type sources here. Publication-type feeds mapped to
    // inspiration (Muzli, Codrops) publish articles/tutorials — e.g. "Exploring
    // Procedural Geometry with Three.js and WebGPU" — which aren't visual picks
    // and don't belong in the strip. They stay on /category/inspiration.
    const visualPool =
      visualOnly
        ? pool.filter((r) => {
            const src = Array.isArray(r.sources) ? r.sources[0] : r.sources;
            return src?.type === "gallery";
          })
        : category === "ai-tools"
          ? forDesigners(pool)
          : pool;
    // Category previews show 2 cards — keep them from different sources.
    return rowsToArticles(diversifyBySource(visualPool, limit, 1));
  },
  ["by-category-v2"],
  { revalidate: 600, tags: ["content"] }
);

/** Full category page — bigger N, paginated by offset. Cached per page. */
export const getCategoryPage = unstable_cache(
  async (
    category: SourceCategory,
    opts: { limit?: number; offset?: number } = {}
  ): Promise<{ items: Article[]; total: number }> => {
    const sb = createPublicClient();
    const limit = opts.limit ?? 24;
    const offset = opts.offset ?? 0;

    const { data, count, error } = await sb
      .from("articles")
      .select(SELECT, { count: "exact" })
      .eq("category", category)
      .not("summary", "is", null)
      .neq("summary", "")
      .not("title", "is", null)
      .neq("title", "")
      .not("title", "ilike", "http%")
      .not("title", "ilike", "www.%")
      .order("published_at", { ascending: false, nullsFirst: false })
      .range(offset, offset + limit - 1);
    // PostgREST answers a range past the last row with 416 / PGRST103
    // ("Requested range not satisfiable"). That's an empty page, not a
    // failure; throwing here turned /page/999 into a 500.
    if (error && error.code === "PGRST103") return { items: [], total: count ?? 0 };
    if (error) throw error;

    return {
      items: rowsToArticles(((data ?? []) as ArticleWithSource[]).filter((r) => !isOffTopic(r.title, r.category))),
      total: count ?? 0,
    };
  },
  ["category-page-v2"],
  { revalidate: 600, tags: ["content"] }
);

/**
 * Article search. Prefers Postgres full-text search against the generated
 * `fts` column (title weighted above summary, AND + prefix semantics), and
 * falls back to ILIKE substring matching when `fts` doesn't exist yet
 * (i.e. before migration 0002 runs) or if the tsquery errors. This makes the
 * upgrade deploy-safe: search works the same before and after the migration,
 * just better once `fts` is present.
 */
/**
 * Order search hits by relevance, not just date: headline matches first,
 * design stories ahead of AI and tech, off-brand items (deals, lawsuits
 * flagged by isOffBrand) last; recency breaks ties. "figma" used to open on a
 * TechCrunch lawsuit story ahead of Figma's own posts (2026-11-24 audit).
 */
function rankSearch(items: Article[], terms: string[], limit: number): Article[] {
  const score = (a: Article) => {
    const title = a.title.toLowerCase();
    const inTitle = terms.filter((t) => title.includes(t)).length;
    let s = inTitle === terms.length ? 4 : inTitle > 0 ? 2 : 0;
    s += a.category === "tech-news" ? 0 : a.category === "ai-tools" ? 1 : 2;
    if (isOffBrand(a.title, a.url)) s -= 3;
    return s;
  };
  return items
    .map((a) => ({ a, s: score(a), t: Date.parse(a.publishedAt) || 0 }))
    .sort((x, y) => y.s - x.s || y.t - x.t)
    .slice(0, limit)
    .map((x) => x.a);
}

export async function searchArticles(
  query: string,
  limit = 20,
  timing?: Record<string, number | string>
): Promise<Article[]> {
  // Unicode word tokens only — strips every tsquery/ILIKE metacharacter so
  // user input can never break the query (data is public, so this is about
  // robustness, not confidentiality).
  const terms = (query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 12);
  if (terms.length === 0) return [];

  const sb = createPublicClient();

  // 1) Full-text search. Prefix-match each term ("desig" → "design") and AND
  //    them together, so "design system" needs both words.
  const tsquery = terms.map((t) => `${t}:*`).join(" & ");
  const t0 = Date.now();
  const fts = await sb
    .from("articles")
    .select(SELECT)
    .not("summary", "is", null)
    .neq("summary", "")
    .not("title", "is", null)
    .neq("title", "")
    .not("title", "ilike", "http%")
    .textSearch("fts", tsquery, { config: "english" })
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(limit * 3);

  if (timing) {
    timing.fts = Date.now() - t0;
    if (fts.error) timing.ftsError = fts.error.message.slice(0, 80);
  }
  if (!fts.error) {
    return rankSearch(rowsToArticles((fts.data ?? []) as ArticleWithSource[]), terms, limit);
  }

  // 2) ILIKE fallback (no fts column yet). Match the joined phrase as a
  //    substring across title + summary.
  const pattern = `%${terms.join(" ").replace(/[%_]/g, "\\$&")}%`;
  const { data, error } = await sb
    .from("articles")
    .select(SELECT)
    .not("summary", "is", null)
    .neq("summary", "")
    .not("title", "is", null)
    .neq("title", "")
    .not("title", "ilike", "http%")
    .or(`title.ilike.${pattern},summary.ilike.${pattern}`)
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(limit * 3);
  if (error) throw error;
  return rankSearch(rowsToArticles((data ?? []) as ArticleWithSource[]), terms, limit);
}

/**
 * Recent curated articles for Designator's own RSS feed (/api/rss). Straight
 * recency (no category balancing) — an RSS reader wants the latest, in order.
 * Title-guarded + content-filtered like every other display surface.
 */
export const getFeedArticles = unstable_cache(
  async (limit = 30): Promise<Article[]> => {
    const sb = createPublicClient();
    const { data, error } = await sb
      .from("articles")
      .select(SELECT)
      .not("summary", "is", null)
      .neq("summary", "")
      .not("title", "is", null)
      .neq("title", "")
      .not("title", "ilike", "http%")
      .not("title", "ilike", "www.%")
      .not("published_at", "is", null)
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(limit * 2); // over-fetch so the content filter can't starve it
    if (error) throw error;
    return rowsToArticles(
      ((data ?? []) as ArticleWithSource[])
        .filter((r) => !isOffBrand(r.title, r.original_url))
        .slice(0, limit)
    );
  },
  ["feed-articles"],
  { revalidate: 600, tags: ["content"] }
);

/**
 * Past editions for /archive — straight off the real `editions` table (so the
 * links always resolve, unlike grouping articles by published date). Each entry
 * carries the hero's title + source and a story count (articles published that
 * UTC day, as a "how busy was that day" proxy). Paginated.
 */
export type ArchiveEdition = {
  date: string;
  count: number;
  heroTitle: string | null;
  heroSource: string | null;
};

export const getArchiveEditions = unstable_cache(
  async (
    limit = 20,
    offset = 0
  ): Promise<{ editions: ArchiveEdition[]; total: number }> => {
    const sb = createPublicClient();
    const { data, count, error } = await sb
      .from("editions")
      .select("edition_date, hero_article_id", { count: "exact" })
      .order("edition_date", { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw error;
    const rows = (data ?? []) as {
      edition_date: string;
      hero_article_id: string | null;
    }[];

    // Batch-fetch hero title + source name for the rows on this page.
    const heroIds = rows
      .map((r) => r.hero_article_id)
      .filter((x): x is string => !!x);
    const heroMap = new Map<string, { title: string; source: string | null }>();
    if (heroIds.length) {
      const { data: heroes } = await sb
        .from("articles")
        .select("id, title, sources(name)")
        .in("id", heroIds);
      for (const h of (heroes ?? []) as {
        id: string;
        title: string;
        sources: { name: string } | { name: string }[] | null;
      }[]) {
        const s = Array.isArray(h.sources) ? h.sources[0] : h.sources;
        heroMap.set(h.id, { title: h.title, source: s?.name ?? null });
      }
    }

    // Per-edition story count: stories that came in during the 24 h before
    // that edition went out (06:00 IST = 00:30 UTC). Counting the calendar
    // day instead showed "2 stories" for today's edition at lunchtime.
    const counts = await Promise.all(
      rows.map(async (r) => {
        const endMs = Date.parse(`${r.edition_date}T00:30:00.000Z`);
        const from = new Date(endMs - 24 * 3600 * 1000).toISOString();
        const to = new Date(endMs).toISOString();
        const { count: c } = await sb
          .from("articles")
          .select("*", { count: "exact", head: true })
          .not("summary", "is", null)
          .neq("summary", "")
          .not("title", "is", null)
          .not("title", "ilike", "http%")
          .gte("published_at", from)
          .lt("published_at", to);
        return c ?? 0;
      })
    );

    const editions: ArchiveEdition[] = rows.map((r, i) => {
      const hero = r.hero_article_id ? heroMap.get(r.hero_article_id) : null;
      return {
        date: r.edition_date,
        count: counts[i],
        heroTitle: hero?.title ?? null,
        heroSource: hero?.source ?? null,
      };
    });
    return { editions, total: count ?? 0 };
  },
  ["archive-editions-v2"],
  { revalidate: 600, tags: ["content"] }
);

/** Total article count for the nav "N stories curated" meter. Cached (10 min). */
export const getArticleCount = unstable_cache(
  async (): Promise<number> => {
    const sb = createPublicClient();
    const { count, error } = await sb
      .from("articles")
      .select("*", { count: "exact", head: true })
      .not("summary", "is", null)
      .neq("summary", "");
    if (error) throw error;
    return count ?? 0;
  },
  ["article-count"],
  { revalidate: 600, tags: ["content"] }
);

/** One day's lead stories, for the weekly and monthly roundups. */
export type RoundupDay = { date: string; hero: Article | null; pick: Article | null };

/** Every edition from `from` to `to` (YYYY-MM-DD, both included), newest
 *  first, with its top story and editor's pick. */
export const getRoundup = unstable_cache(
  async (from: string, to: string): Promise<RoundupDay[]> => {
    const sb = createPublicClient();
    const { data, error } = await sb
      .from("editions")
      .select("edition_date, hero_article_id, editors_pick_id")
      .gte("edition_date", from)
      .lte("edition_date", to)
      .order("edition_date", { ascending: false });
    if (error) throw error;
    const rows = (data ?? []) as { edition_date: string; hero_article_id: string | null; editors_pick_id: string | null }[];
    const ids = [...new Set(rows.flatMap((r) => [r.hero_article_id, r.editors_pick_id]).filter((x): x is string => !!x))];
    if (!ids.length) return [];
    const { data: arts, error: e2 } = await sb.from("articles").select(SELECT).in("id", ids);
    if (e2) throw e2;
    const byId = new Map(rowsToArticles((arts ?? []) as ArticleWithSource[]).map((a) => [a.id, a]));
    return rows.map((r) => ({
      date: r.edition_date,
      hero: byId.get(r.hero_article_id ?? "") ?? null,
      pick: byId.get(r.editors_pick_id ?? "") ?? null,
    }));
  },
  ["roundup-v1"],
  { revalidate: 600, tags: ["content"] }
);
