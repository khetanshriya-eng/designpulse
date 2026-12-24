import type { SourceCategory } from "./sources";

export type ContentType = "article" | "video" | "podcast-episode" | "gallery-item";

export type Article = {
  id: string;
  sourceId: string;
  title: string;
  summary: string;
  url: string;
  author?: string;
  /** ISO timestamp */
  publishedAt: string;
  readMinutes?: number;
  /** for podcasts/videos */
  durationMinutes?: number;
  category: SourceCategory;
  contentType: ContentType;
  isFeatured?: boolean;
  isMustRead?: boolean;
  /** thumbnail accent class — falls back to source swatch */
  swatch?: string;
  /** Real image URL (RSS enclosure/og:image/youtube thumb). Null → typographic fallback. */
  thumbnailUrl?: string | null;
  /** Base URL of the stored small WebP thumbnails (…/640.webp, …/1280.webp). */
  thumbBase?: string | null;
  /** Other sources that ran the same news (src/lib/repeats.ts). Set by the page. */
  alsoOn?: AlsoOn[];
};

/** One other version of a repeat story: shown as "Also on <source>". */
export type AlsoOn = { id: string; sourceId: string; url: string };
