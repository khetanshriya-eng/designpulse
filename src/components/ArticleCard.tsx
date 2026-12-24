import Link from "next/link";
import type { Article } from "@/data/articles";
import { SourceBadge } from "./SourceBadge";
import { CategoryDot } from "./CategoryDot";
import { ArticleImage } from "./ArticleImage";
import { PixelCard } from "./PixelCard";
import { ReadBadge } from "./MustReadTracker";
import { PixelMosaic } from "./PixelMosaic";
import { StoryShare } from "./StoryShare";
import { AlsoOn, alsoOnText } from "./AlsoOn";
import { formatRelativeTime, formatReadTime } from "@/lib/format";
import { hasRealImage } from "@/lib/article-image";
import { CATEGORY_META } from "@/data/sources";

type Variant = "default" | "horizontal" | "compact" | "medium" | "list";

type Props = {
  article: Article;
  variant?: Variant;
};

export function ArticleCard({ article, variant = "default" }: Props) {
  if (variant === "compact") return <CompactCard article={article} />;
  if (variant === "horizontal") return <HorizontalCard article={article} />;
  if (variant === "medium") return <MediumCard article={article} />;
  if (variant === "list") return <ListCard article={article} />;
  return <DefaultCard article={article} />;
}

/**
 * Tight one-line-ish row: small thumb, title, source · time, no summary.
 * Used to pack several items into a small space (e.g. the AI & Tools list).
 */
function ListCard({ article }: { article: Article }) {
  return (
    <Link
      href={article.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group read-card flex gap-3 py-3 border-b border-rule first:border-t items-center flex-1"
    >
      <div className="w-14 h-14 shrink-0 relative overflow-hidden">
        <ArticleImage article={article} fill size="sm" compact />
      </div>
      <div className="flex-1 min-w-0">
        <h3 className="font-title text-[14px] leading-[1.4] text-ink group-hover:text-accent transition-colors line-clamp-3">
          {article.title}
        </h3>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-subtle">
          <SourceBadge sourceId={article.sourceId} />
          <span aria-hidden>·</span>
          <span className="whitespace-nowrap">
            {formatRelativeTime(article.publishedAt)}
          </span>
          <ReadBadge url={article.url} inline />
        </div>
        {alsoOnText(article.alsoOn) && (
          <p className="mt-1 text-[11px] text-ink-subtle truncate">{alsoOnText(article.alsoOn)}</p>
        )}
      </div>
    </Link>
  );
}

/**
 * Small label row that replaces the big image block on cards with no real
 * picture: a mini mosaic in the category colour plus the category name.
 * Leaves the space to the headline instead of a large placeholder.
 */
function TextLedTop({ article }: { article: Article }) {
  const meta = CATEGORY_META[article.category];
  return (
    <div
      className="flex items-center gap-3 px-4 py-4 border-b-[3px] border-[color:var(--card-border)]"
      style={{ background: `color-mix(in srgb, ${meta?.dotVar ?? "var(--color-accent)"} 12%, transparent)` }}
      aria-hidden
    >
      <PixelMosaic seed={article.id || article.url} category={article.category} className="w-9" />
      <span
        className="font-label text-[11px] uppercase tracking-[0.14em] leading-none"
        style={{ color: meta?.dotVar }}
      >
        {meta?.label ?? article.category}
      </span>
    </div>
  );
}

function DefaultCard({ article }: { article: Article }) {
  const readTime = formatReadTime(article);
  if (!hasRealImage(article)) return <TextLedCard article={article} readTime={readTime} />;
  return (
    <PixelCard href={article.url} title={article.title} category={article.category}>
      <ArticleImage article={article} aspect="video" size="md" />
      <div className="p-4 flex flex-col gap-2 flex-1">
        <div className="flex items-center justify-between gap-3">
          <SourceBadge sourceId={article.sourceId} />
          <CategoryDot category={article.category} />
        </div>
        <h3 className="font-title text-[15px] leading-[1.4] text-ink group-hover:text-accent transition-colors line-clamp-4">
          {article.title}
        </h3>
        {article.summary && (
          <p className="text-[13px] leading-relaxed text-ink-muted line-clamp-2">
            {article.summary}
          </p>
        )}
        <div className="@container flex flex-wrap items-center gap-x-2 gap-y-2 text-[11px] text-ink-subtle pt-1 mt-auto">
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <span className="whitespace-nowrap">{formatRelativeTime(article.publishedAt)}</span>
          {readTime && (
            <>
              <span aria-hidden>·</span>
              <span className="whitespace-nowrap">{readTime}</span>
            </>
          )}
          </span>
          <StoryShare title={article.title} id={article.id} className="ml-auto" />
        </div>
        <AlsoOn items={article.alsoOn} />
      </div>
    </PixelCard>
  );
}

/**
 * Card for stories without a usable picture: the headline and summary get
 * the room a placeholder image used to take. Grid rows stretch, so it still
 * lines up with picture cards beside it.
 */
function TextLedCard({ article, readTime, compactSummary = false }: { article: Article; readTime: string | null; compactSummary?: boolean }) {
  return (
    <PixelCard href={article.url} title={article.title} category={article.category}>
      <TextLedTop article={article} />
      <div className="p-4 pt-4 flex flex-col gap-2.5 flex-1">
        <SourceBadge sourceId={article.sourceId} />
        <h3 className="font-title text-[17px] leading-[1.4] text-ink group-hover:text-accent transition-colors line-clamp-4">
          {article.title}
        </h3>
        {article.summary && (
          <p className={`text-[13px] leading-relaxed text-ink-muted ${compactSummary ? "line-clamp-3" : "line-clamp-6 lg:line-clamp-7"}`}>
            {article.summary}
          </p>
        )}
        <div className="@container flex flex-wrap items-center gap-x-2 gap-y-2 text-[11px] text-ink-subtle pt-1 mt-auto">
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <span className="whitespace-nowrap">{formatRelativeTime(article.publishedAt)}</span>
          {readTime && (
            <>
              <span aria-hidden>·</span>
              <span className="whitespace-nowrap">{readTime}</span>
            </>
          )}
          </span>
          <StoryShare title={article.title} id={article.id} className="ml-auto" />
        </div>
        <AlsoOn items={article.alsoOn} />
      </div>
    </PixelCard>
  );
}

function MediumCard({ article }: { article: Article }) {
  const readTime = formatReadTime(article);
  if (!hasRealImage(article)) return <TextLedCard article={article} readTime={readTime} compactSummary />;
  return (
    <PixelCard href={article.url} title={article.title} category={article.category}>
      <ArticleImage article={article} aspect="video" size="sm" />
      <div className="p-4 flex flex-col gap-1.5 flex-1">
        <div className="flex items-center justify-between gap-3">
          <SourceBadge sourceId={article.sourceId} />
          <CategoryDot category={article.category} />
        </div>
        {/* Reserve 2 lines (min-h) and clamp at 2: a 1-line title no longer
            makes this card shorter than its neighbour (e.g. Design Tools vs
            UX & Thinking), so paired category cards are always equal height.
            2 lines x leading-1.45 = 2.9em. */}
        <h3 className="font-title text-[15px] leading-[1.4] text-ink group-hover:text-accent transition-colors line-clamp-4">
          {article.title}
        </h3>
        <div className="@container flex flex-wrap items-center gap-x-2 gap-y-2 text-[11px] text-ink-subtle pt-0.5 mt-auto">
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <span className="whitespace-nowrap">{formatRelativeTime(article.publishedAt)}</span>
          {readTime && (
            <>
              <span aria-hidden>·</span>
              <span className="whitespace-nowrap">{readTime}</span>
            </>
          )}
          </span>
          <StoryShare title={article.title} id={article.id} className="ml-auto" />
        </div>
        <AlsoOn items={article.alsoOn} />
      </div>
    </PixelCard>
  );
}

function HorizontalCard({ article }: { article: Article }) {
  const readTime = formatReadTime(article);
  return (
    // Fixed-height row (image fills, text clamped) so every item in the
    // Product / Podcasts lists is the same height. The whole row is one anchor.
    <div className="group read-card border-b border-rule first:border-t">
      <Link
        href={article.url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex gap-4 py-4 items-stretch min-h-[132px]"
      >
        <div className="w-28 sm:w-32 shrink-0 relative overflow-hidden">
          <ArticleImage article={article} fill size="sm" />
        </div>
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="flex items-center gap-3">
            <SourceBadge sourceId={article.sourceId} />
            <CategoryDot category={article.category} />
            <ReadBadge url={article.url} inline className="ml-auto" />
          </div>
          <h3 className="font-title text-[15px] sm:text-[16px] leading-[1.4] text-ink group-hover:text-accent transition-colors line-clamp-4">
            {article.title}
          </h3>
          {article.summary && (
            <p className="hidden sm:block text-[13px] leading-relaxed text-ink-muted line-clamp-2">
              {article.summary}
            </p>
          )}
          <div className="flex items-center gap-2 text-[11px] text-ink-subtle mt-auto">
            <span className="whitespace-nowrap">{formatRelativeTime(article.publishedAt)}</span>
            {readTime && (
              <>
                <span aria-hidden>·</span>
                <span className="whitespace-nowrap">{readTime}</span>
              </>
            )}
          </div>
        </div>
      </Link>
    </div>
  );
}

function CompactCard({ article }: { article: Article }) {
  return (
    <Link
      href={article.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group read-card flex gap-3 items-start"
    >
      <div className="w-14 h-14 shrink-0">
        <ArticleImage article={article} aspect="square" size="sm" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1">
          <SourceBadge sourceId={article.sourceId} />
          <ReadBadge url={article.url} inline />
        </div>
        <h4 className="font-title text-[13px] leading-[1.4] text-ink group-hover:text-accent transition-colors line-clamp-3">
          {article.title}
        </h4>
      </div>
    </Link>
  );
}
