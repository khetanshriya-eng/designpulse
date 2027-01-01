/**
 * GET /api/pulse: how our Shorts and similar channels' newest videos are
 * doing, from YouTube's public feeds (15 newest per channel, with views).
 * `multiple` is views divided by that channel's own median, so a small
 * channel's hit stands out. Public data only; used for the weekly plan.
 */
import { NICHE_CHANNELS, OUR_CHANNEL } from "@/data/niche-channels";
import { parsePulse } from "@/lib/pulse";

export const revalidate = 3600;

async function read(channel: string) {
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel}`, {
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parsePulse(await res.text());
}

export async function GET() {
  const entries = Object.entries({ "@Designatorapp": OUR_CHANNEL, ...NICHE_CHANNELS });
  const results = await Promise.allSettled(entries.map(([, id]) => read(id)));
  const channels = entries.map(([handle], i) => {
    const r = results[i];
    return r.status === "fulfilled" ? { handle, ...r.value } : { handle, error: String(r.reason?.message ?? r.reason) };
  });
  return Response.json({ readAt: new Date().toISOString(), ours: channels[0], niche: channels.slice(1) });
}
