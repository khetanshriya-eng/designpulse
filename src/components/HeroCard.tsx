import { ReadBadge } from "./MustReadTracker";
import Link from "next/link";
import type { Article } from "@/data/articles";
import { CATEGORY_META } from "@/data/sources";
import { SourceBadge } from "./SourceBadge";
import { CategoryDot } from "./CategoryDot";
import { ArticleImage } from "./ArticleImage";
import { StoryShare } from "./StoryShare";
import { AlsoOn } from "./AlsoOn";
import { formatRelativeTime, formatReadTime } from "@/lib/format";

export function HeroCard({
  article,
  headingAs: Heading = "h1",
}: {
  article: Article;
  /** The homepage already has an h1 (SiteIntro); the edition page doesn't. */
  headingAs?: "h1" | "h2";
}) {
  const readTime = formatReadTime(article);
  return (
    // Overlay link (not one wrapping <a>) so the share button can sit above
    // it; same pattern as PixelCard.
    <div className="group surface-card read-card relative block">
      <ReadBadge url={article.url} />
      <span
        className="card-stripe"
        style={{ background: CATEGORY_META[article.category].stripeVar }}
        aria-hidden
      />
      <div className="grid md:grid-cols-2 items-stretch">
        {/*
          Image column. `relative` + min-h give the absolutely-positioned
          <img> a height to fill. `items-stretch` makes it match the text
          column's height when the title/summary is long.
        */}
        <div className="relative order-1 min-h-[260px] md:min-h-[360px] overflow-hidden">
          {/* priority: this is the LCP image — eager + high fetch priority. */}
          <ArticleImage article={article} fill size="lg" priority />
        </div>
        {/* Right column: top group (badge/title/summary) pinned to the top,
            source pinned to the bottom, so it spans the image's full height. */}
        <div className="order-2 flex flex-col justify-between h-full p-6 sm:p-8">
          <div>
            <div className="flex items-center gap-3 flex-wrap mb-3">
              {/* Fixed navy on lime: text-ink would re-scope light at night
                  and vanish on the lime chip. */}
              <span className="inline-flex items-center bg-lime text-[#1a1340] px-2.5 py-1 text-[12px] uppercase tracking-[0.12em] font-pixel">
                Top story
              </span>
              <CategoryDot category={article.category} />
              <span className="text-[12px] text-ink-subtle">·</span>
              <span className="text-[12px] text-ink-subtle">
                {formatRelativeTime(article.publishedAt)}
              </span>
            </div>
            <Heading className="font-heading text-[1.7rem] sm:text-[2rem] md:text-[2.2rem] leading-[1.04] text-ink tracking-tight group-hover:text-accent transition-colors">
              {article.title}
            </Heading>
            {article.summary && (
              <p className="mt-4 text-[15px] leading-relaxed text-ink-muted max-w-prose">
                {article.summary}
              </p>
            )}
          </div>
          <div className="flex items-center gap-4 pt-6">
            <SourceBadge sourceId={article.sourceId} size="md" />
            <span className="ml-auto flex items-center gap-4">
              {readTime && (
                <span className="text-[12px] text-ink-subtle">{readTime}</span>
              )}
              <StoryShare title={article.title} id={article.id} />
            </span>
          </div>
          <AlsoOn items={article.alsoOn} className="mt-4" />
        </div>
      </div>
      <Link
        href={article.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={article.title}
        className="absolute inset-0 z-[1] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[color:var(--color-accent)]"
      />
    </div>
  );
}
