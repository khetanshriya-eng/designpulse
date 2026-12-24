/**
 * POST /api/subscribe
 *
 * Double opt-in: adds the email to our own list (Supabase `subscribers`) as
 * status='pending' and sends a confirm-your-email message via Resend. Only
 * /api/confirm (a signed link in that email) makes it 'active', and the digest
 * and every count read 'active' only — so a made-up address (abc.com, xyz.com)
 * never becomes a subscriber, even when its domain accepts mail. Lightly abuse-hardened
 * (honeypot + per-IP rate limit) like /api/feedback, since it's a public
 * unauthenticated POST.
 */
import type { NextRequest } from "next/server";
import { createServiceClient } from "@/lib/db/client";
import { renderWelcomeEmail } from "@/lib/newsletter";
import { logger } from "@/lib/logger";
import { sendAdminAlert } from "@/lib/notify";
import { domainAcceptsMail } from "@/lib/email-domain";
import { confirmUrl } from "@/lib/unsubscribe";

export const dynamic = "force-dynamic";
const log = logger("api.subscribe");

// Per-IP rate limit: max 5 attempts / hour. In-memory (resets on cold start) —
// blunts scripted signup floods without a KV dependency.
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 1000) {
    for (const [k, v] of hits) {
      if (v.every((t) => now - t >= RATE_WINDOW_MS)) hits.delete(k);
    }
  }
  return false;
}

/**
 * Placeholder and throwaway domains, refused up front with a clear message.
 * Not the real defence (double opt-in is); just instant feedback for the
 * obvious ones.
 */
const BLOCKED_DOMAINS = new Set([
  "abc.com", "xyz.com", "test.com", "example.com", "example.net", "example.org",
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "yopmail.com",
  "tempmail.com", "temp-mail.org", "sharklasers.com", "trashmail.com",
  "getnada.com", "dispostable.com", "maildrop.cc", "throwawaymail.com",
]);

function validEmail(email: string): boolean {
  // Format check is deliberately loose; the domain check below catches
  // addresses that could never be delivered.
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Send a branded welcome via Resend (verified @designatorapp.com domain).
 * The template is shared with the digest (renderWelcomeEmail) so the two look
 * like one family. Best-effort: logs on failure, never throws into the signup
 * response.
 */
async function sendConfirmEmail(email: string, returning = false, weekly = false): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    log.warn("confirm email skipped — no RESEND_API_KEY");
    return false;
  }
  const from =
    process.env.RESEND_FROM_EMAIL ?? "Designator <hello@designatorapp.com>";
  const { subject, html, text } = renderWelcomeEmail({
    returning,
    confirmUrl: confirmUrl(email),
    weekly,
  });

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: email, subject, text, html }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      log.warn("confirm email not delivered", { status: res.status, detail });
      return false;
    }
    log.info("confirm email sent", { to: email });
    return true;
  } catch (err) {
    log.warn("confirm email threw", { error: (err as Error).message });
    return false;
  }
}

export async function POST(req: NextRequest) {
  let body: { email?: string; website?: string; frequency?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  // Honeypot — invisible field; bots fill it. Pretend success, do nothing.
  if (body.website) {
    log.warn("subscribe honeypot tripped");
    return Response.json({ success: true, message: "You're in!" });
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  // 9D: "or get one email a week" under the signup button.
  const frequency = body.frequency === "weekly" ? "weekly" : "daily";
  if (!validEmail(email)) {
    return Response.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(ip)) {
    return Response.json(
      { error: "Too many attempts — try again later." },
      { status: 429 }
    );
  }

  if (BLOCKED_DOMAINS.has(email.split("@")[1])) {
    return Response.json(
      { error: "Please use an email address you actually check." },
      { status: 400 }
    );
  }

  // A domain that can't receive mail would bounce every daily send forever
  // (as a "transient" bounce that never self-suppresses). See lib/email-domain.
  if (!(await domainAcceptsMail(email.split("@")[1]))) {
    return Response.json(
      { error: "That email domain can't receive mail. Check for a typo?" },
      { status: 400 }
    );
  }

  // Our own list (Supabase). Re-subscribing an opted-out address is just a
  // status flip — no external suppression wall (that was the Buttondown
  // problem this migration removed).
  const sb = createServiceClient();
  try {
    const { data: existing, error: readErr } = await sb
      .from("subscribers")
      .select("email, status")
      .eq("email", email)
      .maybeSingle();
    if (readErr) throw readErr;

    if (existing?.status === "active") {
      return Response.json({ success: true, message: "You're already subscribed." });
    }

    // New, unconfirmed, or previously unsubscribed: all go (back) to pending
    // and get a fresh confirm link. Nothing is sent to the address again until
    // its owner opens that link.
    const returning = existing?.status === "unsubscribed";
    // Writes carry the chosen frequency; before migration 0016 the column
    // doesn't exist, so retry without it rather than lose the signup.
    const withFreq = async <T extends { error: { message: string } | null }>(
      write: (extra: { frequency?: "daily" | "weekly" }) => PromiseLike<T>
    ) => {
      const res = await write({ frequency });
      return res.error && /frequency/.test(res.error.message) ? write({}) : res;
    };
    if (existing) {
      // A pending signup can still change its mind about daily vs weekly.
      const { error } = await withFreq((extra) =>
        sb.from("subscribers").update({ status: "pending", unsub_reason: null, ...extra }).eq("email", email)
      );
      if (error) throw error;
    } else {
      const { error } = await withFreq((extra) =>
        sb.from("subscribers").insert({ email, status: "pending", source: "form", ...extra })
      );
      if (error) throw error;
    }

    if (!(await sendConfirmEmail(email, returning, frequency === "weekly"))) {
      return Response.json(
        { error: "We couldn't send the confirmation email. Try again in a moment." },
        { status: 502 }
      );
    }
    return Response.json({
      success: true,
      message:
        frequency === "weekly"
          ? "Almost there. Confirm in your inbox; the weekly lands on Saturdays."
          : "Almost there. Check your inbox and tap the link to confirm.",
    });
  } catch (err) {
    // Never tell the user they subscribed if the write failed. Log + alert so
    // it can't leak silently (the 2026-07-31 lesson).
    const msg = (err as Error).message;
    log.error("subscribe write failed", { error: msg });
    await sendAdminAlert({
      subject: "Designator: a signup FAILED",
      body: [
        `Email: ${email}`,
        `Error: ${msg}`,
        "",
        "Subscriber was NOT added — check the `subscribers` table (migration 0004).",
      ].join("\n"),
    }).catch(() => {});
    return Response.json(
      { error: "Something went wrong on our end — please try again in a moment." },
      { status: 502 }
    );
  }
}
