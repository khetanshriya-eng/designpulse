/**
 * GET/POST /api/unsubscribe?e=<email>&t=<hmac>
 *
 * Self-hosted unsubscribe for the Resend-delivered digest. GET is the human
 * path (link in the email footer): since 2026-12-24 (canvas 9F) it first
 * offers the weekly email, with "Unsubscribe anyway" as a form POST. POST is
 * also Gmail's RFC 8058 one-click unsubscribe (List-Unsubscribe-Post header),
 * which still unsubscribes at once. Both verify the HMAC then set the
 * subscriber to status='unsubscribed' in our own list.
 * The row is KEPT (not deleted) so re-subscribing later is a clean status
 * flip. Idempotent: an unknown/already-off address still gets a success page.
 */
import type { NextRequest } from "next/server";
import { createServiceClient } from "@/lib/db/client";
import { frequencyUrl, verifyUnsubscribeToken } from "@/lib/unsubscribe";
import { emailLinkPage as page } from "@/lib/email-page";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

const log = logger("api.unsubscribe");

async function markUnsubscribed(email: string): Promise<"ok" | "error"> {
  try {
    const svc = createServiceClient();
    // Update in place if present. Not-present is fine (idempotent) — we don't
    // create a row just to mark it unsubscribed.
    const { error } = await svc
      .from("subscribers")
      .update({
        status: "unsubscribed",
        unsubscribed_at: new Date().toISOString(),
        unsub_reason: "one-click",
      })
      .eq("email", email);
    if (error) throw error;
    log.info("unsubscribed", { email });
    return "ok";
  } catch (err) {
    log.error("unsubscribe write failed", { error: (err as Error).message });
    return "error";
  }
}

async function handleUnsubscribe(email: string | null, token: string | null) {
  if (!email || !token || !verifyUnsubscribeToken(email, token)) {
    return { ok: false as const };
  }
  const result = await markUnsubscribed(email.trim().toLowerCase());
  return { ok: result === "ok", result };
}

const BTN = "display:inline-block;background:#d4ff3f;color:#1a1340;font-weight:bold;text-decoration:none;padding:9px 16px;border:2px solid #1a1340;font-size:13px;font-family:inherit;cursor:pointer;";
const LINK = "background:none;border:0;padding:0;color:#5c5470;text-decoration:underline;font-size:13px;font-family:inherit;cursor:pointer;";

export async function GET(req: NextRequest) {
  const params = new URL(req.url).searchParams;
  const email = (params.get("e") ?? "").trim().toLowerCase();
  const token = params.get("t") ?? "";
  if (!email || !token || !verifyUnsubscribeToken(email, token)) {
    return page(
      "That link didn't work",
      "The unsubscribe link is invalid or expired. Reply to any edition and we'll remove you by hand.",
      400
    );
  }
  type Sub = { status?: string; frequency?: string | null };
  const row: Sub | null = await createServiceClient()
    .from("subscribers")
    .select("*")
    .eq("email", email)
    .maybeSingle()
    .then(({ data }) => (data as Sub | null) ?? null, () => null);
  if (row?.status === "unsubscribed") {
    return page("You're already unsubscribed", "No more editions will land in your inbox. Subscribing again takes ten seconds.");
  }
  const action = `/api/unsubscribe?e=${encodeURIComponent(email)}&t=${encodeURIComponent(token)}`;
  const form = (label: string, style: string) =>
    `<form method="post" action="${action}" style="display:inline;margin:0"><input type="hidden" name="human" value="1"><button type="submit" style="${style}">${label}</button></form>`;
  if (row?.frequency === "weekly") {
    return page(
      "Unsubscribe from the weekly?",
      "You'll stop getting the Saturday email with the week's best 7.",
      200,
      form("Unsubscribe", BTN)
    );
  }
  return page(
    "Too much email?",
    "Get the week's best 7 stories on Saturdays instead of every morning.",
    200,
    `<div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap"><a href="${frequencyUrl(email, "weekly")}" style="${BTN}">Switch to weekly</a>${form("Unsubscribe anyway", LINK)}</div>`
  );
}

// The "Unsubscribe" button above (human=1: answer with a page), and RFC 8058
// one-click from Gmail's own Unsubscribe button (plain text).
export async function POST(req: NextRequest) {
  const params = new URL(req.url).searchParams;
  const form = await req.formData().catch(() => null);
  const human = form?.get("human") === "1";
  const { ok } = await handleUnsubscribe(params.get("e"), params.get("t"));
  if (human) {
    return ok
      ? page("You're unsubscribed", "No more editions will land in your inbox. Change your mind anytime: subscribing again takes ten seconds.")
      : page("That link didn't work", "The unsubscribe link is invalid or expired. Reply to any edition and we'll remove you by hand.", 400);
  }
  return new Response(ok ? "unsubscribed" : "invalid", {
    status: ok ? 200 : 400,
  });
}
