import type { AlsoOn as AlsoOnItem } from "@/data/articles";
import { sourceById } from "@/data/sources";
import { SourceBadge } from "./SourceBadge";

/**
 * "Also on The Verge · 9to5Google" under a story that other sources ran too
 * (canvas option 8A, 2026-12-24). Each name opens that source's version.
 *
 * Lives inside overlay-link cards (PixelCard pattern): the row lets clicks
 * fall through to the card, and only the names sit above it (z-2), so the
 * rest of the line still opens our pick.
 */
export function AlsoOn({ items, className = "" }: { items?: AlsoOnItem[]; className?: string }) {
  if (!items?.length) return null;
  const shown = items.slice(0, 2);
  const more = items.length - shown.length;
  return (
    <div
      className={`pointer-events-none flex flex-wrap items-center gap-x-2 gap-y-1 pt-2 border-t border-dashed border-rule text-[11px] text-ink-subtle ${className}`}
    >
      <span className="whitespace-nowrap">Also on</span>
      {shown.map((m, i) => (
        <span key={m.id} className="inline-flex items-center gap-2 min-w-0">
          {i > 0 && <span aria-hidden>·</span>}
          <a
            href={m.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Read it on ${sourceById(m.sourceId).name}`}
            className="pointer-events-auto relative z-[2] min-w-0 underline decoration-dotted underline-offset-2 hover:text-accent [&_span]:hover:text-accent"
          >
            <SourceBadge sourceId={m.sourceId} />
          </a>
        </span>
      ))}
      {more > 0 && <span className="whitespace-nowrap">+{more}</span>}
    </div>
  );
}

/** Plain-text version for rows that are a single link (no nested anchors). */
export function alsoOnText(items?: AlsoOnItem[]): string | null {
  if (!items?.length) return null;
  const names = items.slice(0, 2).map((m) => sourceById(m.sourceId).name);
  const more = items.length - names.length;
  return `Also on ${names.join(", ")}${more > 0 ? ` +${more}` : ""}`;
}
