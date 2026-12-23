import Link from "next/link";
import { ReadBadge } from "./MustReadTracker";
import type { ReactNode } from "react";
import { CATEGORY_META, type SourceCategory } from "@/data/sources";

/**
 * The pixel card surface used across the homepage grids: a tactile pixel
 * button (3px border + hard offset shadow + hover lift, all from the
 * `.surface-card` class in globals.css) with a 4px category accent stripe
 * flush under the top border.
 *
 * The whole card opens the story through an overlay link (absolute, z-1)
 * rather than wrapping the card in one <a>: a button inside an <a> is invalid
 * HTML, and cards now carry a share button (StoryShare, relative z-2) that
 * must sit above the link. The overlay is named by the story title.
 *
 * `.surface-card` re-scopes the ink tokens to dark-on-cream, so any text
 * inside reads correctly in both morning and night themes (cards stay cream).
 */
export function PixelCard({
  href,
  title,
  category,
  className = "",
  children,
}: {
  href: string;
  /** Accessible name for the card's link (the story title). */
  title: string;
  category: SourceCategory;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`group surface-card read-card relative flex flex-col h-full ${className}`}>
      <span
        className="card-stripe"
        style={{ background: CATEGORY_META[category].stripeVar }}
        aria-hidden
      />
      {children}
      <ReadBadge url={href} />
      <Link
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={title}
        className="absolute inset-0 z-[1] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[color:var(--color-accent)]"
      />
    </div>
  );
}
