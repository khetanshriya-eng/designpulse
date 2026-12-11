/**
 * /api/push — turn the morning notification on (POST) or off (DELETE) for
 * one browser. Body: the browser's PushSubscription JSON
 * ({ endpoint, keys: { p256dh, auth } }); DELETE needs only { endpoint }.
 * Always 204 so the button never shows a server error; bots and bad input
 * are dropped silently.
 */
import { createServiceClient } from "@/lib/db/client";
import { logger } from "@/lib/logger";
import { isPushEndpoint } from "@/lib/push";

export const dynamic = "force-dynamic";

const BOT_UA = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|embedly/i;
const noContent = () => new Response(null, { status: 204 });
const KEY = /^[A-Za-z0-9_-]{16,200}={0,2}$/;

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  if (BOT_UA.test(req.headers.get("user-agent") ?? "")) return null;
  const raw = await req.text().catch(() => "");
  if (!raw || raw.length > 2000) return null;
  try {
    const body = JSON.parse(raw);
    return body && typeof body === "object" ? body : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const body = await readBody(req);
  if (!body || !isPushEndpoint(body.endpoint)) return noContent();
  const keys = body.keys as { p256dh?: unknown; auth?: unknown } | undefined;
  const p256dh = keys?.p256dh;
  const auth = keys?.auth;
  if (typeof p256dh !== "string" || typeof auth !== "string" || !KEY.test(p256dh) || !KEY.test(auth)) {
    return noContent();
  }
  try {
    const { error } = await createServiceClient()
      .from("push_subscriptions")
      .upsert(
        { endpoint: body.endpoint, p256dh, auth, host: new URL(req.url).host, fail_count: 0 },
        { onConflict: "endpoint" }
      );
    if (error) throw error;
  } catch (err) {
    logger("api.push").warn("subscription not saved (run migration 0011?)", { error: (err as Error).message });
  }
  return noContent();
}

export async function DELETE(req: Request) {
  const body = await readBody(req);
  if (!body || !isPushEndpoint(body.endpoint)) return noContent();
  try {
    await createServiceClient().from("push_subscriptions").delete().eq("endpoint", body.endpoint);
  } catch (err) {
    logger("api.push").warn("unsubscribe failed", { error: (err as Error).message });
  }
  return noContent();
}
