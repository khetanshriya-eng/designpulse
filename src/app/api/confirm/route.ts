/**
 * GET /api/confirm?e=<email>&t=<hmac>
 *
 * Second half of double opt-in (see /api/subscribe). The signed link in the
 * confirm email flips a 'pending' subscriber to 'active'; from then on they get
 * the daily digest. One click, no extra page. Only 'pending' rows change: an
 * old link can't re-activate someone who later unsubscribed.
 */
import type { NextRequest } from "next/server";
import { createServiceClient } from "@/lib/db/client";
import { verifyConfirmToken } from "@/lib/unsubscribe";
import { SITE_URL } from "@/lib/site";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
const log = logger("api.confirm");

/** Same tiny pixel page as /api/unsubscribe. */
function page(title: string, message: string, status = 200): Response {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Designator</title></head>
<body style="margin:0;background:#f5f0e8;font-family:'Courier New',Courier,monospace;color:#1a1340;">
  <div style="max-width:480px;margin:12vh auto 0;border:3px solid #1a1340;background:#fffaf0;">
    <div style="background:#5b3df5;padding:16px 22px;border-bottom:3px solid #1a1340;"><img src="${SITE_URL}/email/wordmark-v2.png" width="168" height="37" alt="designator" style="display:block;border:0;"></div>
    <div style="padding:22px;">
      <h1 style="font-size:18px;margin:0 0 10px;">${title}</h1>
      <p style="font-size:14px;line-height:1.6;color:#5c5470;margin:0 0 18px;">${message}</p>
      <a href="${SITE_URL}" style="display:inline-block;background:#d4ff3f;color:#1a1340;font-weight:bold;text-decoration:none;padding:9px 16px;border:2px solid #1a1340;font-size:13px;">Read today's edition →</a>
    </div>
  </div>
</body></html>`;
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function GET(req: NextRequest) {
  const params = new URL(req.url).searchParams;
  const email = (params.get("e") ?? "").trim().toLowerCase();
  const token = params.get("t") ?? "";
  if (!email || !verifyConfirmToken(email, token)) {
    return page(
      "That link didn't work",
      "The confirmation link is invalid. Sign up again on the site and use the newest email.",
      400
    );
  }

  try {
    const sb = createServiceClient();
    const { data, error } = await sb
      .from("subscribers")
      .select("status")
      .eq("email", email)
      .maybeSingle();
    if (error) throw error;

    if (data?.status === "pending") {
      const { error: upErr } = await sb
        .from("subscribers")
        .update({ status: "active", resubscribed_at: new Date().toISOString() })
        .eq("email", email)
        .eq("status", "pending");
      if (upErr) throw upErr;
      log.info("confirmed", { email });
      return page(
        "You're in ✦",
        "Confirmed. Your first edition lands tomorrow at 6 am IST. Today's is already live.",
      );
    }
    if (data?.status === "active") {
      return page("You're already in ✦", "This email is confirmed. See you at 6 am IST.");
    }
    return page(
      "That link has expired",
      "Sign up again on the site and we'll send a fresh one.",
      400
    );
  } catch (err) {
    log.error("confirm failed", { error: (err as Error).message });
    return page(
      "Something went wrong",
      "We couldn't confirm you just now. Open the link again in a minute.",
      502
    );
  }
}
