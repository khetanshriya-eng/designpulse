/**
 * Story share page (/s/<article id>, 2026-12-23). The Share button sends this
 * link instead of the source article's, so a shared story lands on
 * Designator: the story with a button to read it at the source, a few more
 * stories from today's edition, and the signup.
 *
 * proxy.ts 404s any /s/ address that isn't a uuid before this renders.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArticleCard } from "@/components/ArticleCard";
import { ArticleImage } from "@/components/ArticleImage";
import { ReadBadge } from "@/components/MustReadTracker";
import { NewsletterCTA } from "@/components/NewsletterCTA";
import { SectionHeader } from "@/components/SectionHeader";
import { SourceBadge } from "@/components/SourceBadge";
import { CATEGORY_META, sourceById } from "@/data/sources";
import type { Article } from "@/data/articles";
import { formatReadTime } from "@/lib/format";
import { getEdition, getStory } from "@/lib/data/queries";

type Params = { id: string };

export const revalidate = 600;

export function generateStaticParams(): Params[] {
  return [];
}

function clip(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { id } = await params;
  const a = await getStory(id).catch(() => null);
  if (!a) return { title: "Not found" };
  const title = `${clip(a.title, 70)} · Designator`;
  const description = clip(a.summary, 200);
  const url = `/s/${id}`;
  return {
    title: { absolute: title },
    description,
    // The story itself lives at the source; this page is for people a link
    // was shared with, so keep it out of search results.
    robots: { index: false, follow: true },
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      url,
      title,
      description,
      ...(a.thumbnailUrl ? { images: [{ url: a.thumbnailUrl }] } : {}),
    },
    twitter: { card: a.thumbnailUrl ? "summary_large_image" : "summary", title, description },
  };
}

export default async function StoryPage({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  const [story, edition] = await Promise.all([getStory(id), getEdition().catch(() => null)]);
  if (!story) notFound();

  const source = sourceById(story.sourceId);
  const readTime = formatReadTime(story);
  const more = edition
    ? uniq([edition.hero, edition.editorsPick, ...edition.mustReads])
        .filter((a) => a.id !== story.id)
        .slice(0, 3)
    : [];

  return (
    <>
      <section className="site-container pt-8 pb-14">
        <div className="surface-card relative">
          <span className="card-stripe" style={{ background: CATEGORY_META[story.category].stripeVar }} aria-hidden />
          <ReadBadge url={story.url} />
          <div className="grid md:grid-cols-2 items-stretch">
            <div className="relative min-h-[220px] md:min-h-[340px] overflow-hidden">
              <ArticleImage article={story} fill size="lg" priority />
            </div>
            <div className="flex flex-col gap-4 p-6 sm:p-8">
              <p className="font-label text-[12px] uppercase tracking-[0.12em] text-accent">
                Shared with you · {CATEGORY_META[story.category].label}
              </p>
              <h1 className="font-heading text-[1.8rem] sm:text-[2.2rem] leading-[1.05] tracking-tight text-ink [text-wrap-style:balance]">
                {story.title}
              </h1>
              <p className="text-[15px] leading-relaxed text-ink-muted max-w-prose">{story.summary}</p>
              <div className="flex items-center gap-2 text-[12px] text-ink-subtle">
                <SourceBadge sourceId={story.sourceId} size="md" />
                {readTime && (
                  <>
                    <span aria-hidden>·</span>
                    <span className="whitespace-nowrap">{readTime}</span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap gap-3 pt-2 mt-auto">
                <a
                  href={story.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center whitespace-nowrap px-4 py-2.5 font-pixel text-[14px] border-[3px] border-[#1a1340] bg-[color:var(--color-accent)] text-[#fffaf0] shadow-[3px_3px_0_#1a1340] transition-transform hover:-translate-x-px hover:-translate-y-px"
                >
                  Read on {source.name} →
                </a>
                <Link
                  href="/"
                  className="inline-flex items-center whitespace-nowrap px-4 py-2.5 font-pixel text-[14px] border-[3px] border-[#1a1340] bg-[#fffaf0] text-[#1a1340] shadow-[3px_3px_0_#1a1340] transition-transform hover:-translate-x-px hover:-translate-y-px"
                >
                  See today&apos;s edition
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {more.length > 0 && (
        <section className="site-container pb-16">
          <SectionHeader kicker="Today on Designator" title="Also in today's edition" href="/" hrefLabel="Full edition" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-10">
            {more.map((a) => (
              <ArticleCard key={a.id} article={a} variant="default" />
            ))}
          </div>
        </section>
      )}

      <NewsletterCTA />
    </>
  );
}

function uniq(list: (Article | null | undefined)[]): Article[] {
  const seen = new Set<string>();
  const out: Article[] = [];
  for (const a of list) {
    if (!a || seen.has(a.id)) continue;
    seen.add(a.id);
    out.push(a);
  }
  return out;
}
