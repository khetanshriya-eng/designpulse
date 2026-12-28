import { ReaderPoll } from "@/components/ReaderPoll";
import type { Metadata } from "next";
import { ArticleCard } from "@/components/ArticleCard";
import { HeroCard } from "@/components/HeroCard";
import { MustReadSection } from "@/components/MustReadSection";
import { EditorsPick } from "@/components/EditorsPick";
import { CategorySections } from "@/components/CategorySections";
import { InspirationStrip } from "@/components/InspirationStrip";
import { NewsletterCTA } from "@/components/NewsletterCTA";
import { EditionBar } from "@/components/EditionBar";
import { SiteIntro } from "@/components/SiteIntro";
import { isAiThemed } from "@/lib/ai-themed";
import { hasRealImage } from "@/lib/article-image";
import { SectionHeader } from "@/components/SectionHeader";
import { getByCategory, getEdition, getHowTheyDidIt, getLatest, getRepeats, getToolTip } from "@/lib/data/queries";
import { HowTheyDidIt } from "@/components/HowTheyDidIt";
import { ToolTip } from "@/components/ToolTip";
import { MustReadTracker } from "@/components/MustReadTracker";
import { SOURCES, type SourceCategory } from "@/data/sources";
import type { Article, AlsoOn } from "@/data/articles";

// ISR: render statically and revalidate every 10 min so Vercel's CDN serves
// cached HTML (theme is resolved client-side, so no per-request work needed).
// Matches the data layer's 600s unstable_cache windows.
export const revalidate = 600;

// The tab/search title says what the site is; layout's bare "Designator" stays
// the fallback. alternates is replaced, not merged, so RSS is repeated here.
export const metadata: Metadata = {
  title: { absolute: "Designator · The daily briefing for product designers" },
  alternates: {
    canonical: "/",
    types: { "application/rss+xml": "/api/rss" },
  },
};

/** Epoch ms `h` hours ago (module scope: render must not call Date.now()). */
function hoursAgo(h: number): number {
  return Date.now() - h * 3600 * 1000;
}

export default async function Home() {
  const [rawEdition, repeats] = await Promise.all([getEdition(), getRepeats().catch((): Record<string, AlsoOn[]> => ({}))]);
  if (!rawEdition) return <EmptyState reason="No edition has been curated yet." />;
  // Repeat stories (8A): a story shows once, the other sources as "Also on".
  // Whichever version reaches the page first is the card; its mates are
  // marked seen so they never get a card of their own.
  const withAlsoOn = (a: Article): Article => {
    const others = (repeats[a.id] ?? []).filter((m) => m.sourceId !== a.sourceId);
    return others.length ? { ...a, alsoOn: others } : a;
  };
  const edition = {
    ...rawEdition,
    hero: rawEdition.hero && withAlsoOn(rawEdition.hero),
    editorsPick: rawEdition.editorsPick && withAlsoOn(rawEdition.editorsPick),
    mustReads: rawEdition.mustReads.map(withAlsoOn),
  };

  const heroId = edition.hero?.id;
  const pickId = edition.editorsPick?.id;
  const mustReadIds = edition.mustReads.map((m) => m.id);
  const excludeFromLatest = [heroId, pickId, ...mustReadIds].filter(
    (x): x is string => !!x
  );

  // Pools are fetched larger than what's shown, then handed out in page
  // order through `take`, so no story appears twice on the page (a first
  // visit showed the same story in three sections).
  const [
    latestPool,
    aiPool,
    designToolsPool,
    uxThinkingPool,
    videoPool,
    newsletterPool,
    inspirationPool,
    productPool,
    podcastPool,
    toolTip,
    howPicks,
  ] = await Promise.all([
    getLatest(6, excludeFromLatest),
    getByCategory("ai-tools", 12, excludeFromLatest),
    getByCategory("design-tools", 6, excludeFromLatest),
    getByCategory("ux-thinking", 6, excludeFromLatest),
    getByCategory("youtube", 6, excludeFromLatest),
    getByCategory("newsletters", 6, excludeFromLatest),
    getByCategory("inspiration", 8),
    getByCategory("product", 6, excludeFromLatest),
    getByCategory("podcasts", 6, excludeFromLatest),
    getToolTip(excludeFromLatest),
    getHowTheyDidIt(excludeFromLatest).catch(() => ({ caseStudy: null, interview: null })),
  ]);

  const WEEK = 168; // hours
  const FORTNIGHT = 336; // podcasts publish less often
  const seen = new Set<string>(excludeFromLatest);
  const claim = (id: string) => {
    seen.add(id);
    for (const m of repeats[id] ?? []) seen.add(m.id);
  };
  excludeFromLatest.forEach(claim);
  if (toolTip) claim(toolTip.id); // shown under the top story, not again below
  // Case study + interview (10A) are claimed before the sections hand out
  // stories, so neither shows twice; a pick already on the page is dropped.
  const howOne = (a: Article | null) => {
    if (!a || seen.has(a.id)) return null;
    claim(a.id);
    return withAlsoOn(a);
  };
  const how = { caseStudy: howOne(howPicks.caseStudy), interview: howOne(howPicks.interview) };
  // `maxAi` caps AI-themed headlines in a section (the AI & Tools section
  // passes no cap). `maxAgeH` drops stale items: sections promise fresh news,
  // and a 17-day-old story sat in AI & Tools on 2026-11-26.
  const take = (
    items: Article[],
    n: number,
    { maxAi = Infinity, maxAgeH = WEEK }: { maxAi?: number; maxAgeH?: number } = {}
  ): Article[] => {
    const out: Article[] = [];
    const cutoff = hoursAgo(maxAgeH);
    let ai = 0;
    for (const a of items) {
      if (out.length >= n) break;
      if (seen.has(a.id)) continue;
      if (Date.parse(a.publishedAt) < cutoff) continue;
      const aiThemed = isAiThemed(a.title);
      if (aiThemed && ai >= maxAi) continue;
      if (aiThemed) ai++;
      claim(a.id);
      out.push(withAlsoOn(a));
    }
    return out;
  };

  // Hand-out order: design first, then AI, then the rest. Categories don't
  // compete for the same stories, so it needn't match the render order.
  const latestArticles = take(latestPool, 6, { maxAi: 2 });
  const designTools = take(designToolsPool, 2, { maxAi: 1 });
  const uxThinking = take(uxThinkingPool, 2, { maxAi: 1 });
  const videoItems = take(videoPool, 2, { maxAi: 1 });
  const newsletterItems = take(newsletterPool, 2, { maxAi: 1 });
  // Inspiration is an image-only strip: stories with a real picture first.
  const inspirationItems = take(
    [...inspirationPool].sort((a, b) => Number(hasRealImage(b)) - Number(hasRealImage(a))),
    4
  );
  // AI & Tools leads with a story that has a real picture: a text-only story
  // in the big featured slot left half the card blank (2026-11-26).
  const aiTaken = take(aiPool, 3);
  const aiLead = Math.max(0, aiTaken.findIndex(hasRealImage));
  const aiArticles = aiTaken.length ? [aiTaken[aiLead], ...aiTaken.filter((_, i) => i !== aiLead)] : aiTaken;
  const productItems = take(productPool, 2, { maxAi: 1 });
  const podcastItems = take(podcastPool, 2, { maxAi: 1, maxAgeH: FORTNIGHT });

  // Freshness gating (3A): a homepage section only renders if it has enough
  // recent items, so the page never shows a month-old "Design Tools" block.
  // When a design category is starved, the category grid quietly fills with
  // whichever design-leaning categories ARE fresh (3B graceful degradation).
  const gridBlocks = (
    [
      { category: "design-tools", articles: designTools },
      { category: "ux-thinking", articles: uxThinking },
      { category: "youtube", articles: videoItems },
      { category: "newsletters", articles: newsletterItems },
    ] as { category: SourceCategory; articles: Article[] }[]
  )
    .filter((b) => freshCount(b.articles, WEEK) >= 2)
    .slice(0, 4);
  const showAi = freshCount(aiArticles, WEEK) >= 2;
  const showInspiration = freshCount(inspirationItems, WEEK) >= 2;
  const showProduct = freshCount(productItems, WEEK) >= 2;
  const showPodcasts = freshCount(podcastItems, FORTNIGHT) >= 2;

  return (
    <>
      {/* Named edition + date picker + share. `live`: on the homepage the bar
          rolls the date to "today" at IST midnight and shows a countdown to the
          morning drop, since the day's edition isn't curated until ~06:00 IST. */}
      <SiteIntro />
      <EditionBar date={edition.date} live />

      {/* Hero — starts promptly after the edition bar. */}
      {edition.hero && (
        <section className="site-container pt-4 pb-16">
          <HeroCard article={edition.hero} headingAs="h2" />
          {toolTip && <ToolTip article={toolTip} />}
        </section>
      )}

      {/* Latest grid — kicker + description are derived from actual article
          ages so the section never claims freshness it doesn't have. */}
      {latestArticles.length > 0 && (() => {
        const { kicker, description } = describeFreshness(latestArticles);
        return (
          <section className="site-container pb-16">
            <SectionHeader
              kicker={kicker}
              title="Latest in the feed"
              description={description}
              href={`/edition/${edition.date}`}
            />
            <div className="boot grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-10">
              {latestArticles.map((a) => (
                <ArticleCard key={a.id} article={a} variant="default" />
              ))}
            </div>
          </section>
        );
      })()}

      {/* One-question reader poll (Dec 2026), after readers have seen the latest stories. */}
      <ReaderPoll />

      {/* Must read */}
      {edition.mustReads.length > 0 && (
        <section className="site-container pb-16">
          <MustReadSection articles={edition.mustReads} />
          <MustReadTracker date={edition.date} urls={edition.mustReads.slice(0, 5).map((a) => a.url)} />
        </section>
      )}

      {/* Editor's pick */}
      {edition.editorsPick && (
        <section className="site-container pb-16">
          <EditorsPick article={edition.editorsPick} />
        </section>
      )}

      {/* Section order follows what readers open (24 Nov to 28 Dec 2026, 54
          story clicks): Inspiration 41%, Design Tools 24%, UX 19%, Video 11%,
          AI, podcasts and tech 2% each. */}
      {showInspiration && (
        <section className="site-container pb-16">
          <InspirationStrip articles={inspirationItems} />
        </section>
      )}

      {/* Category previews — design-led, freshness-gated + dynamic: only
          categories with ≥2 items from the last week show, so a starved
          category (e.g. month-old Design Tools) is dropped and the grid fills
          with whichever design-leaning categories ARE fresh. Tech-news is never
          featured here (stays in the feed + its own /category page). */}
      <CategorySections blocks={gridBlocks} />

      {/* How they did it: today's case study + the latest interview (10A). */}
      <HowTheyDidIt caseStudy={how.caseStudy} interview={how.interview} />

      {/* AI & Tools — featured card + a compact list, so the fast-moving
          category shows 3 recent items without two big static cards. */}
      {showAi && (
        <section className="site-container pb-16">
          <SectionHeader
            kicker="Moving fast"
            title="AI & Tools"
            href="/category/ai-tools"
          />
          {/* No items-start: the grid stretches both columns to equal height,
              so the strip column (h-full + flex-1 strips) fills the featured
              card's height instead of leaving a gap below the last strip. */}
          <div className="grid lg:grid-cols-2 gap-6 lg:gap-8">
            <ArticleCard article={aiArticles[0]} variant="default" />
            <div className="flex flex-col h-full">
              {aiArticles.slice(1).map((a) => (
                <ArticleCard key={a.id} article={a} variant="list" />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Product + Podcasts. grid-cols-1 = minmax(0,1fr): an auto column grew to
          the podcast rows' min width and pushed narrow phones sideways (2026-12-24).
          Two columns only when BOTH render — a solo
          section spans the full width instead of stranding an empty half. */}
      {(showProduct || showPodcasts) && (
        <section className="site-container pb-16">
          <div
            className={
              showProduct && showPodcasts
                ? "grid grid-cols-1 lg:grid-cols-2 gap-12"
                : "grid grid-cols-1 gap-12"
            }
          >
            {showProduct && (
              <div>
                <SectionHeader
                  kicker="Product & startup"
                  title="On the business of building"
                  href="/category/product"
                />
                <div className="flex flex-col">
                  {productItems.map((a) => (
                    <ArticleCard key={a.id} article={a} variant="horizontal" />
                  ))}
                </div>
              </div>
            )}
            {showPodcasts && (
              <div>
                <SectionHeader
                  kicker="Tune in"
                  title="Podcasts worth your commute"
                  href="/category/podcasts"
                />
                <div className="flex flex-col">
                  {podcastItems.map((a) => (
                    <ArticleCard key={a.id} article={a} variant="horizontal" />
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Email capture — last thing before the footer. */}
      <NewsletterCTA />
    </>
  );
}

const HOUR_MS = 60 * 60 * 1000;
/** How many of these items were published within `hours` (freshness gating). */
function freshCount(items: { publishedAt: string }[], hours: number): number {
  const cutoff = Date.now() - hours * HOUR_MS;
  return items.filter((a) => {
    const t = Date.parse(a.publishedAt);
    return Number.isFinite(t) && t >= cutoff;
  }).length;
}

function EmptyState({ reason }: { reason: string }) {
  return (
    <div className="max-w-[640px] mx-auto px-6 py-32 text-center">
      <p className="font-heading text-2xl text-ink mb-2">No edition yet</p>
      <p className="text-ink-subtle text-sm">{reason}</p>
    </div>
  );
}

/**
 * Derive the kicker + description from the actual age of the displayed
 * articles, so the section can't claim 24-hour freshness when it's
 * really showing week-old content. `newest` drives the kicker label;
 * `oldest` drives the description copy. Hours are rounded once at the
 * top so all branches see the same value.
 */
function describeFreshness(
  articles: { publishedAt: string }[]
): { kicker: string; description: string } {
  const sourceCount = SOURCES.length;
  if (articles.length === 0) {
    return {
      kicker: "What's new",
      description: `Pulling from ${sourceCount} sources.`,
    };
  }

  const now = Date.now();
  const times = articles.map((a) => new Date(a.publishedAt).getTime());
  const oldestHours = Math.round((now - Math.min(...times)) / 36e5);
  const newestHours = Math.round((now - Math.max(...times)) / 36e5);

  // Kicker: only call it "new" if the most-recent article is fresh.
  const kicker = newestHours <= 48 ? "What's new" : "Recent";

  // Description: based on the oldest article's age.
  let description: string;
  if (oldestHours <= 24) {
    description = `Fresh from the past 24 hours across all ${sourceCount} sources.`;
  } else if (oldestHours <= 48) {
    description = `Fresh from the past 2 days across all ${sourceCount} sources.`;
  } else if (oldestHours <= 168) {
    const days = Math.max(2, Math.round(oldestHours / 24));
    description = `Latest from the past ${days} days across all ${sourceCount} sources.`;
  } else {
    description = `Recent highlights across all ${sourceCount} sources.`;
  }

  return { kicker, description };
}
