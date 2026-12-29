import { SHORTS } from "@/data/shorts";
import type { ShortItem } from "@/components/ShortsGallery";
import { formatRelativeTime } from "./format";

const NEW_FOR = 3 * 24 * 3600 * 1000;

/** Shorts with their age worked out on the server, so the client's clock
 *  can't disagree with the cached page. Only the newest one is tagged New. */
export function shortItems(limit?: number): ShortItem[] {
  const now = Date.now();
  return SHORTS.slice(0, limit).map((s, i) => ({
    ...s,
    when: formatRelativeTime(s.publishedAt),
    isNew: i === 0 && now - Date.parse(s.publishedAt) < NEW_FOR,
  }));
}
