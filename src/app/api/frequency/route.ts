/**
 * GET /api/frequency?e=<email>&f=daily|weekly&t=<hmac>
 *
 * Daily/weekly switch (canvas 9D + 9F, 2026-12-24). Linked from every email
 * footer and from the page shown before unsubscribing. Signed per email and
 * per target frequency, so a link can only make the switch it says.
 */
import type { NextRequest } from "next/server";
import { createServiceClient } from "@/lib/db/client";
import { frequencyUrl, verifyFrequencyToken, type Frequency } from "@/lib/unsubscribe";
import { emailLinkPage } from "@/lib/email-page";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
const log = logger("api.frequency");

export async function GET(req: NextRequest) {
  const p = new URL(req.url).searchParams;
  const email = (p.get("e") ?? "").trim().toLowerCase();
  const f = p.get("f") === "weekly" ? "weekly" : p.get("f") === "daily" ? "daily" : null;
  const t = p.get("t") ?? "";
  if (!email || !f || !verifyFrequencyToken(email, f, t)) {
    return emailLinkPage("That link didn't work", "The link is invalid or expired. Reply to any email and we'll switch it by hand.", 400);
  }
  try {
    // Active subscribers only: an old email's link never re-subscribes
    // someone who has since unsubscribed.
    const { data, error } = await createServiceClient()
      .from("subscribers")
      .update({ frequency: f as Frequency })
      .eq("email", email)
      .eq("status", "active")
      .select("email");
    if (error) throw error;
    if (!data?.length) {
      return emailLinkPage("You're not subscribed right now", "Nothing to switch. You can sign up again any time at designatorapp.com.");
    }
  } catch (err) {
    log.error("frequency switch failed", { error: (err as Error).message });
    return emailLinkPage("Something went wrong", "We couldn't switch that just now. Try the link again in a minute.", 500);
  }
  log.info("frequency switched", { f });
  const other: Frequency = f === "weekly" ? "daily" : "weekly";
  const undo = `<p style="font-size:13px;margin:0 0 18px;"><a href="${frequencyUrl(email, other)}" style="color:#5b3df5;">Changed your mind? Switch back to ${other}</a></p>`;
  return f === "weekly"
    ? emailLinkPage("Done: one email a week", "You'll get the week's 7 best stories every Saturday morning, and no daily emails.", 200, undo + `<a href="https://www.designatorapp.com" style="display:inline-block;background:#d4ff3f;color:#1a1340;font-weight:bold;text-decoration:none;padding:9px 16px;border:2px solid #1a1340;font-size:13px;">Back to Designator →</a>`)
    : emailLinkPage("Done: every morning", "You'll get the edition every morning at 6 am IST, and no weekly email.", 200, undo + `<a href="https://www.designatorapp.com" style="display:inline-block;background:#d4ff3f;color:#1a1340;font-weight:bold;text-decoration:none;padding:9px 16px;border:2px solid #1a1340;font-size:13px;">Back to Designator →</a>`);
}
