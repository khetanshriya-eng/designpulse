/**
 * /api/push — turn the morning notification on (POST) or off (DELETE) for
 * one browser. Body: the browser's PushSubscription JSON
 * ({ endpoint, keys: { p256dh, auth } }) plus hour (0-23, local) and tz
 * (IANA zone) for when to send (migration 0014). POST again to change the
 * hour. DELETE needs only { endpoint }.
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

function validZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length > 64 || !/^[A-Za-z_+\-/0-9]+$/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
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
  const hour = Number.isInteger(body.hour) && (body.hour as number) >= 0 && (body.hour as number) <= 23 ? (body.hour as number) : 9;
  const tz = validZone(body.tz) ? body.tz : "Asia/Kolkata";
  try {
    const sb = createServiceClient();
    const row = { endpoint: body.endpoint, p256dh, auth, host: new URL(req.url).host, fail_count: 0 };
    let { error } = await sb
      .from("push_subscriptions")
      .upsert({ ...row, send_hour: hour, tz }, { onConflict: "endpoint" });
    // Before migration 0014 adds send_hour/tz: save the subscription anyway (sent at 9 am IST).
    if (error && /send_hour|tz/.test(error.message)) {
      ({ error } = await sb.from("push_subscriptions").upsert(row, { onConflict: "endpoint" }));
    }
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
