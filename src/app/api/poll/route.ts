/**
 * POST /api/poll — records one vote in the homepage poll (ReaderPoll).
 * Always 204; bots and bad input are dropped silently.
 */
import { createServiceClient } from "@/lib/db/client";
import { logger } from "@/lib/logger";
import { POLL, isPollChoice } from "@/lib/poll";

export const dynamic = "force-dynamic";

const BOT_UA = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|embedly/i;
const noContent = () => new Response(null, { status: 204 });

export async function POST(req: Request) {
  if (BOT_UA.test(req.headers.get("user-agent") ?? "")) return noContent();
  const raw = await req.text().catch(() => "");
  if (!raw || raw.length > 200) return noContent();

  let body: { p?: unknown; c?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return noContent();
  }
  if (body.p !== POLL.id || !isPollChoice(body.c)) return noContent();

  try {
    const { error } = await createServiceClient()
      .from("poll_votes")
      .insert({ poll: POLL.id, choice: body.c, host: new URL(req.url).host });
    if (error) throw error;
  } catch (err) {
    logger("api.poll").warn("vote not recorded (run migration 0010?)", { error: (err as Error).message });
  }
  return noContent();
}
