/**
 * GET /api/confirm?e=<email>&t=<hmac>
 *
 * Second half of double opt-in (see /api/subscribe). The signed link in the
 * confirm email flips a 'pending' subscriber to 'active'; from then on they get
 * the daily digest. One click; the reader lands on the site (ConfirmBanner). Only 'pending' rows change: an
 * old link can't re-activate someone who later unsubscribed.
 */
import type { NextRequest } from "next/server";
import { createServiceClient } from "@/lib/db/client";
import { verifyConfirmToken } from "@/lib/unsubscribe";
import { SITE_URL } from "@/lib/site";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
const log = logger("api.confirm");

/**
 * Send the reader to today's edition on the site; ConfirmBanner shows what
 * happened (a separate bare page felt off-brand on phones).
 */
function land(kind: "yes" | "already" | "expired" | "invalid" | "error"): Response {
  return Response.redirect(`${SITE_URL}/?confirmed=${kind}`, 303);
}

export async function GET(req: NextRequest) {
  const params = new URL(req.url).searchParams;
  const email = (params.get("e") ?? "").trim().toLowerCase();
  const token = params.get("t") ?? "";
  if (!email || !verifyConfirmToken(email, token)) {
    return land("invalid");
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
      return land("yes");
    }
    if (data?.status === "active") {
      return land("already");
    }
    return land("expired");
  } catch (err) {
    log.error("confirm failed", { error: (err as Error).message });
    return land("error");
  }
}
