export type PulseVideo = { id: string; title: string; publishedAt: string; views: number; likes: number | null; short: boolean; multiple: number | null };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'" };

/** A channel's public feed as rows, each compared with the channel's median. */
export function parsePulse(xml: string): { medianViews: number | null; videos: PulseVideo[] } {
  const videos = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([, e]) => {
    const id = e.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1];
    const views = Number(e.match(/<media:statistics views="(\d+)"/)?.[1]);
    if (!id || !Number.isFinite(views)) return [];
    const likes = e.match(/<media:starRating count="(\d+)"/)?.[1];
    return [
      {
        id,
        title: (e.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "").replace(/&(#39|amp|lt|gt|quot|apos);/g, (_, x: string) => ENTITIES[x]),
        publishedAt: e.match(/<published>([^<]+)/)?.[1] ?? "",
        views,
        likes: likes === undefined ? null : Number(likes),
        short: /youtube\.com\/shorts\//.test(e),
        multiple: null as number | null,
      },
    ];
  });
  const sorted = videos.map((v) => v.views).sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = sorted.length ? (sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2) : null;
  if (median) for (const v of videos) v.multiple = Math.round((v.views / median) * 10) / 10;
  return { medianViews: median, videos };
}
