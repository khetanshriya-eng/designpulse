import type { Article } from "@/data/articles";
import { sourceById } from "@/data/sources";
import { toolName, toolTipScore } from "@/lib/ai-themed";
import { formatRelativeTime } from "@/lib/format";
import { ReadBadge } from "./MustReadTracker";

/**
 * "In your tools": one change in a design tool, under the top story
 * (2026-12-23). Picked by getToolTip; the homepage hides the slot on days
 * there's nothing real.
 */
export function ToolTip({ article }: { article: Article }) {
  const tool = toolName(article.title);
  const source = sourceById(article.sourceId);
  const kind = toolTipScore(article.title) === 2 ? "How to" : "What changed";
  return (
    <aside
      aria-labelledby="tool-tip-title"
      className="surface-card read-card relative mt-6 grid md:grid-cols-[200px_1fr] items-stretch"
    >
      <ReadBadge url={article.url} />
      <div className="flex md:flex-col items-center md:items-start justify-between md:justify-start gap-3 p-5 md:p-6 bg-[#1a1340] text-[#fffaf0]">
        <p className="font-pixel text-[12px] uppercase tracking-[0.12em] text-[color:var(--color-lime)] whitespace-nowrap">
          In your tools
        </p>
        {tool && (
          <span className="font-heading text-[1.6rem] md:text-[2rem] leading-none whitespace-nowrap">{tool}</span>
        )}
      </div>
      <div className="flex flex-col gap-2 p-5 md:p-6 min-w-0">
        <p className="font-label text-[11px] uppercase tracking-[0.12em] text-ink-subtle">
          {kind} · {formatRelativeTime(article.publishedAt)}
        </p>
        <h2 id="tool-tip-title" className="font-title text-[17px] leading-snug text-ink [text-wrap-style:pretty]">
          {article.title}
        </h2>
        {article.summary && (
          <p className="text-[14px] leading-relaxed text-ink-muted line-clamp-3 max-w-prose">{article.summary}</p>
        )}
        <a
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="self-start mt-1 font-pixel text-[13px] text-accent hover:underline whitespace-nowrap"
        >
          Read on {source.name} →
        </a>
      </div>
    </aside>
  );
}
