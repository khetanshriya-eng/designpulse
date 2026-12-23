import type { Article } from "@/data/articles";
import { sourceById } from "@/data/sources";
import { toolName, toolTipScore } from "@/lib/ai-themed";
import { formatReadTime, formatRelativeTime } from "@/lib/format";
import { SourceBadge } from "./SourceBadge";
import { ReadBadge } from "./MustReadTracker";
import { ToolLogo } from "./ToolLogo";

/**
 * "In your tools": one change in a design tool, under the top story
 * (2026-12-23). Picked by getToolTip; the homepage hides the slot on days
 * there's nothing real.
 */
export function ToolTip({ article }: { article: Article }) {
  const tool = toolName(article.title);
  const source = sourceById(article.sourceId);
  const readTime = formatReadTime(article);
  const kind = toolTipScore(article.title) === 2 ? "How to" : "What changed";
  return (
    <aside
      aria-labelledby="tool-tip-title"
      className="group surface-card read-card relative mt-6 grid md:grid-cols-[200px_1fr] items-stretch"
    >
      <ReadBadge url={article.url} />
      <div className="flex md:flex-col items-center md:items-start justify-between md:justify-start gap-3 p-5 md:p-6 bg-[#1a1340] text-[#fffaf0]">
        <p className="font-pixel text-[12px] uppercase tracking-[0.12em] text-[color:var(--color-lime)] whitespace-nowrap">
          In your tools
        </p>
        {tool && (
          <span className="flex items-center gap-3">
            <ToolLogo tool={tool} className="w-8 h-8 md:w-10 md:h-10" />
            <span className="font-heading text-[1.6rem] md:text-[2rem] leading-none whitespace-nowrap">{tool}</span>
          </span>
        )}
      </div>
      <div className="flex flex-col gap-2 p-5 md:p-6 min-w-0">
        <p className="font-label text-[11px] uppercase tracking-[0.12em] text-ink-subtle">
          {kind}
        </p>
        <h2 id="tool-tip-title" className="font-title text-[17px] leading-snug text-ink group-hover:text-accent transition-colors [text-wrap-style:pretty]">
          {article.title}
        </h2>
        {article.summary && (
          <p className="text-[14px] leading-relaxed text-ink-muted line-clamp-3 max-w-prose">{article.summary}</p>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-subtle">
          <SourceBadge sourceId={article.sourceId} />
          <span aria-hidden>·</span>
          <span className="whitespace-nowrap">{formatRelativeTime(article.publishedAt)}</span>
          {readTime && (
            <>
              <span aria-hidden>·</span>
              <span className="whitespace-nowrap">{readTime}</span>
            </>
          )}
        </div>
      </div>
      {/* Whole card opens the story, like every other card. */}
      <a
        href={article.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${article.title} (on ${source.name})`}
        className="absolute inset-0 z-[1] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[color:var(--color-accent)]"
      />
    </aside>
  );
}
