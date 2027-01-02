import { SHORTS, type Short } from "@/data/shorts";
import type { ShortItem } from "@/components/ShortsGallery";
import { formatRelativeTime } from "./format";

const NEW_FOR = 3 * 24 * 3600 * 1000;
const FEED = "https://www.youtube.com/feeds/videos.xml?channel_id=UCs8MDGVdx4U9yOVzIkmm-og";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'" };
const text = (s = "") => s.replace(/&(#39|amp|lt|gt|quot|apos);/g, (_, e: string) => ENTITIES[e]).trim();
const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1];

/** Shorts in the channel's public feed (its 15 newest videos). Full-length
 *  videos link to /watch there, so they stay out. */
export function parseFeed(xml: string): Short[] {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([, entry]) => {
    const id = entry.match(/youtube\.com\/shorts\/([\w-]{11})"/)?.[1];
    const title = text(tag(entry, "title"));
    const publishedAt = tag(entry, "published");
    if (!id || !title || !publishedAt || Number.isNaN(Date.parse(publishedAt))) return [];
    return [
      {
        slug: id,
        youtubeId: id,
        title,
        note: text(tag(entry, "media:description")).split("\n")[0].slice(0, 160),
        publishedAt,
        // The wide image has our own cover in the middle; the tall one (oar2) is
        // only a frame from the video. object-cover crops it to the cover.
        cover: `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
      },
    ];
  });
}

/** Everything on the channel, newest first: our own list plus any upload it
 *  doesn't have yet. If YouTube doesn't answer, just our list. */
export async function allShorts(): Promise<Short[]> {
  let extra: Short[] = [];
  try {
    const res = await fetch(FEED, { next: { revalidate: 1800 }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const known = new Set(SHORTS.map((s) => s.youtubeId));
    extra = parseFeed(await res.text()).filter((s) => !known.has(s.youtubeId));
  } catch (e) {
    console.warn("[shorts] feed not read, using our list:", e instanceof Error ? e.message : e);
  }
  return [...extra, ...SHORTS].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

/** Shorts with their age worked out on the server, so the client's clock
 *  can't disagree with the cached page. Only the newest one is tagged New. */
export async function shortItems(): Promise<ShortItem[]> {
  const now = Date.now();
  return (await allShorts()).map((s, i) => ({
    ...s,
    when: formatRelativeTime(s.publishedAt),
    isNew: i === 0 && now - Date.parse(s.publishedAt) < NEW_FOR,
  }));
}
