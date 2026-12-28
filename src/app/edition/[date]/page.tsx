/**
 * Per-date edition page. Mirrors the homepage but pinned to one edition_date:
 * every section draws ONLY from articles published on that calendar day, so
 * an old edition is a stable snapshot — it never bleeds today's stories.
 */
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArticleCard } from "@/components/ArticleCard";
import { HeroCard } from "@/components/HeroCard";
import { MustReadSection } from "@/components/MustReadSection";
import { EditorsPick } from "@/components/EditorsPick";
import { SectionHeader } from "@/components/SectionHeader";
import { CategorySections } from "@/components/CategorySections";
import { InspirationStrip } from "@/components/InspirationStrip";
import { EditionBar } from "@/components/EditionBar";
import { formatEditionDate } from "@/lib/format";
import { getEdition, getArticlesForEdition, listEditionDates } from "@/lib/data/queries";
import { findRepeats } from "@/lib/repeats";
import type { SourceCategory } from "@/data/sources";
import { SiteIntro } from "@/components/SiteIntro";
import type { Article } from "@/data/articles";
import { SITE_URL } from "@/lib/site";
import { NewsletterCTA } from "@/components/NewsletterCTA";
import { LostState } from "@/components/LostState";
import { EditionCard, EditionCards } from "@/components/EditionCard";
import { FIRST_EDITION, todayIst } from "@/lib/lost";
import { isAiThemed } from "@/lib/ai-themed";
import { designFit } from "@/lib/content/filter";

// Real month/day ranges — 2026-99-99 should 404 at the regex, not hit the DB.
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
type Params = { date: string };

// ISR so the CDN can cache edition pages (theme is client-resolved).
export const revalidate = 600;

// Empty list = render each edition on first visit, then serve it from the
// ISR cache. Without generateStaticParams, Next 16 rendered every edition
// visit from scratch (x-vercel-cache: MISS on every request).
export function generateStaticParams(): { date: string }[] {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { date } = await params;
  if (!DATE_RE.test(date)) return { title: "Not found" };
  // Lead with the day's top story: "Edition · Sunday, 15 November 2026" told
  // searchers (and Google) nothing about what the page holds, and edition
  // pages are where search and AI-answer visitors land.
  const edition = await getEdition(date).catch(() => null);
  const day = shortEditionDate(date);
  const url = `/edition/${date}`;
  const top = edition?.hero?.title;
  const title = top ? `${clip(top, 60)} · Designator, ${day}` : `Designator · ${formatEditionDate(date)}`;
  const picks = [edition?.hero, edition?.editorsPick, ...(edition?.mustReads ?? [])]
    .filter((a): a is Article => !!a)
    .map((a) => a.title);
  const unique = [...new Set(picks)].slice(0, 3);
  const description = clip(
    unique.length
      ? `The design briefing for ${day}: ${unique.join("; ")}. Curated daily from 80+ design, UX and product sources.`
      : `Designator's daily design briefing for ${formatEditionDate(date)}, curated from 80+ design, UX and product sources.`,
    300
  );
  return {
    title,
    description,
    // Page-level alternates replace the layout's, so RSS discovery is repeated.
    alternates: { canonical: url, types: { "application/rss+xml": "/api/rss" } },
    openGraph: {
      type: "article",
      url,
      title,
      description,
      publishedTime: `${date}T00:30:00Z`,
      ...(edition?.hero?.thumbnailUrl ? { images: [{ url: edition.hero.thumbnailUrl }] } : {}),
    },
  };
}

/** "17 Nov 2026" — compact enough for a search-result title. */
function shortEditionDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function clip(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
}

/**
 * schema.org markup: the edition as a CollectionPage whose main entity is the
 * ordered list of curated stories, so search engines and AI answer engines
 * can read what the page is about without parsing the layout.
 */
function editionJsonLd(date: string, stories: Article[]): string {
  const data = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `Designator · ${formatEditionDate(date)}`,
    url: `${SITE_URL}/edition/${date}`,
    datePublished: date,
    isPartOf: { "@type": "WebSite", name: "Designator", url: SITE_URL },
    mainEntity: {
      "@type": "ItemList",
      itemListElement: stories.map((a, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: a.url,
        name: a.title,
      })),
    },
  };
  // Escape "<" so a title can never close the script tag.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export default async function EditionPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { date } = await params;
  if (!DATE_RE.test(date)) notFound();

  // eslint-disable-next-line prefer-const -- reassigned below with "Also on" attached
  let [edition, dayPool] = await Promise.all([
    getEdition(date),
    getArticlesForEdition(date),
  ]);

  // Dead ends inside a real date: before launch, not out yet, or a day the
  // press rested. Each explains itself and offers real editions to read,
  // shown as cards. They render inside a 200 page, so they carry noindex.
  if (!edition) {
    const dates = (await listEditionDates(5000).catch(() => [] as string[])).slice().sort();
    const latest = dates.at(-1);

    if (date < FIRST_EDITION) {
      return (
        <>
          <LostState
            mood="blank"
            kicker="Before our time"
            title="We weren't printing yet."
            body={`Designator's first edition went out on ${formatEditionDate(FIRST_EDITION)}. Start there, or jump to today's.`}
            secondary={{ href: "/archive", label: "Browse the archive" }}
            noindex
          >
            <EditionCards title="Where to start reading">
              <EditionCard date={FIRST_EDITION} label="The first edition" wide={!latest} />
              {latest && <EditionCard date={latest} label="Today's edition" />}
            </EditionCards>
          </LostState>
        </>
      );
    }

    // Today before the 06:00 IST edition is curated, or any future date.
    if (date >= todayIst()) {
      const isToday = date === todayIst();
      return (
        <>
          <LostState
            mood="printing"
            kicker="Still on the press"
            title={isToday ? "Today's edition isn't out yet." : `${shortEditionDate(date)} isn't out yet.`}
            body={isToday ? "It drops at 6 am IST. Read the latest one while you wait, or get the next one in your inbox." : "Every edition drops at 6 am IST. Read today's while you wait, or get the next one in your inbox."}
            noindex
          >
            {latest && (
              <EditionCards title="Read this while you wait">
                <EditionCard date={latest} label={isToday ? "The latest edition" : "Today's edition"} wide />
              </EditionCards>
            )}
          </LostState>
          <NewsletterCTA />
        </>
      );
    }

    const before = dates.filter((d) => d < date).at(-1);
    const after = dates.find((d) => d > date);
    return (
      <LostState
        mood="blank"
        kicker="No paper that day"
        title={`No edition on ${shortEditionDate(date)}.`}
        body="Some days the press rests. The closest editions are below."
        secondary={{ href: "/archive", label: "Browse the archive" }}
        noindex
      >
        {(before || after) && (
          <EditionCards title={before && after ? "The editions either side of it" : "The nearest edition"}>
            {before && <EditionCard date={before} label="The day before" wide={!after} />}
            {after && <EditionCard date={after} label="The day after" wide={!before} />}
          </EditionCards>
        )}
      </LostState>
    );
  }

  // Must-reads come from a GLOBAL is_must_read flag (today's picks), so on a
  // past edition they'd bleed today's stories in — keep only the ones from
  // this edition's own 48h era. (Tighter than the 7-day section pool on
  // purpose: must-reads are "curator's picks of the day", not of the week.)
  const dayStartMs = Date.parse(`${date}T00:00:00Z`);
  const windowStartMs = dayStartMs - 24 * 60 * 60 * 1000;
  const windowEndMs = dayStartMs + 24 * 60 * 60 * 1000;
  const mustReads = edition.mustReads.filter((m) => {
    const t = Date.parse(m.publishedAt);
    return Number.isFinite(t) && t >= windowStartMs && t < windowEndMs;
  });

  // Repeat stories (8A, 2026-12-24): one card per story, other sources as
  // "Also on". Curated slots win; then design before AI before tech, newest
  // first, the same order the grid hands stories out in.
  const curated = [edition.hero, edition.editorsPick, ...mustReads].filter((a): a is Article => !!a);
  const tierOf = (a: Article) => (a.category === "tech-news" ? 2 : a.category === "ai-tools" ? 1 : 0);
  const candidates = [...curated, ...[...dayPool].sort((x, y) => tierOf(x) - tierOf(y))]
    .filter((a, i, all) => all.findIndex((b) => b.id === a.id) === i);
  const repeats = findRepeats(candidates.map((a) => ({ id: a.id, sourceId: a.sourceId, title: a.title, category: a.category, publishedAt: a.publishedAt })));
  const byId = new Map(candidates.map((a) => [a.id, a]));
  const kept = new Set<string>();
  const dropped = new Set<string>();
  for (const a of candidates) {
    if (dropped.has(a.id)) continue;
    kept.add(a.id);
    for (const m of repeats[a.id] ?? []) if (!kept.has(m)) dropped.add(m);
  }
  const withAlsoOn = (a: Article): Article => {
    const others = (repeats[a.id] ?? []).map((m) => byId.get(m)!).filter((r) => r.sourceId !== a.sourceId);
    return others.length ? { ...a, alsoOn: others.map((r) => ({ id: r.id, sourceId: r.sourceId, url: r.url })) } : a;
  };
  // A copy, never the cached object: other renders share it.
  edition = { ...edition, hero: edition.hero && withAlsoOn(edition.hero), editorsPick: edition.editorsPick && withAlsoOn(edition.editorsPick) };
  const mustReadsShown = mustReads.map(withAlsoOn);

  // The day's articles, minus whatever the curated slots already show.
  const shownIds = new Set(
    [
      edition.hero?.id,
      edition.editorsPick?.id,
      ...mustReads.map((m) => m.id),
    ].filter((x): x is string => !!x)
  );
  const pool = dayPool.filter((a) => !shownIds.has(a.id) && !dropped.has(a.id)).map(withAlsoOn);

  // Headline grid: the day's freshest DESIGN stories first; AI next, tech
  // news last (homepage parity, 2026-11-24 audit). Every story then appears
  // once: sections below draw only from what's left.
  const tier = (a: Article) => (a.category === "tech-news" ? 2 : a.category === "ai-tools" ? 1 : 0);
  // At most two AI-themed headlines in the opening grid (homepage parity).
  const dayStories: Article[] = [];
  let aiInGrid = 0;
  for (const a of [...pool].sort((x, y) => tier(x) - tier(y))) {
    if (dayStories.length >= 6) break;
    if (isAiThemed(a.title)) {
      if (aiInGrid >= 2) continue;
      aiInGrid++;
    }
    dayStories.push(a);
  }
  dayStories.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const used = new Set(dayStories.map((a) => a.id));
  const rest = pool.filter((a) => !used.has(a.id));

  // Category previews from the SAME era's pool — the sections the homepage
  // has (UX & Thinking, Video, …), pinned to this edition. A category with
  // <2 stories in the window is dropped; whichever categories ARE covered
  // fill the grid (up to 4 blocks, homepage parity).
  const byCategory = (cat: SourceCategory, n = 2) =>
    rest.filter((a) => a.category === cat).slice(0, n);
  const gridBlocks = (
    [
      { category: "design-tools", articles: byCategory("design-tools") },
      { category: "ux-thinking", articles: byCategory("ux-thinking") },
      { category: "youtube", articles: byCategory("youtube") },
      { category: "newsletters", articles: byCategory("newsletters") },
      { category: "product", articles: byCategory("product") },
    ] as { category: SourceCategory; articles: Article[] }[]
  )
    .filter((b) => b.articles.length >= 2)
    .slice(0, 4);

  const inspiration = byCategory("inspiration", 4);
  // AI & Tools comes last, best fit for designers first, as on the homepage.
  const aiStories = byCategory("ai-tools", 120)
    .map((a) => ({ a, fit: designFit(a.title) }))
    .filter((x) => x.fit > 0)
    .sort((x, y) => y.fit - x.fit)
    .slice(0, 3)
    .map((x) => x.a);

  const listed = [edition.hero, edition.editorsPick, ...mustReads, ...dayStories]
    .filter((a): a is Article => !!a)
    .filter((a, i, all) => all.findIndex((b) => b.id === a.id) === i);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: editionJsonLd(edition.date, listed) }}
      />
      {/* Visitors from ChatGPT and shared links land here, not on the
          homepage: same first screen, about this edition's day. */}
      <SiteIntro />
      {/* Named edition + date picker + share (replaces the old prev/next nav). */}
      <EditionBar date={edition.date} />

      {edition.hero && (
        <section className="site-container pt-4 pb-16">
          <HeroCard article={edition.hero} />
        </section>
      )}

      {dayStories.length > 0 && (
        <section className="site-container pb-16">
          <SectionHeader
            kicker="In this edition"
            title={`Stories from ${formatEditionDate(edition.date)}`}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-10">
            {dayStories.map((a) => (
              <ArticleCard key={a.id} article={a} variant="default" />
            ))}
          </div>
        </section>
      )}

      {mustReads.length > 0 && (
        <section className="site-container pb-16">
          <MustReadSection articles={mustReadsShown} />
        </section>
      )}

      {edition.editorsPick && (
        <section className="site-container pb-16">
          <EditorsPick article={edition.editorsPick} />
        </section>
      )}

      {inspiration.length >= 2 && (
        <section className="site-container pb-16">
          <InspirationStrip articles={inspiration} />
        </section>
      )}

      {/* Same category previews the homepage has, pinned to this day. */}
      <CategorySections blocks={gridBlocks} />

      {aiStories.length >= 2 && (
        <section className="site-container pb-16">
          <SectionHeader kicker="Moving fast" title="AI & Tools" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-10">
            {aiStories.map((a) => (
              <ArticleCard key={a.id} article={a} variant="default" />
            ))}
          </div>
        </section>
      )}

      {/* No trailing "all editions" list — the edition dropdown in the bar
          above and /archive already cover finding other editions. */}

      {/* Search and AI-answer visitors land on edition pages, not the
          homepage, so the subscribe ask has to be here too. */}
      <NewsletterCTA />
    </>
  );
}
