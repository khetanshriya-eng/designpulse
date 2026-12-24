import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { SITE_URL } from "@/lib/site";

/**
 * Self-hosted unsubscribe links for the digest (which is delivered via Resend
 * from our own domain — see lib/newsletter.ts). Links are
 * HMAC-signed so nobody can unsubscribe an address they don't control.
 *
 * Secret: UNSUBSCRIBE_SECRET, falling back to CRON_SECRET (always set in
 * prod). Note: rotating the secret invalidates links in already-sent emails —
 * acceptable at current scale, but prefer setting a dedicated
 * UNSUBSCRIBE_SECRET before the list grows.
 */

// www host on purpose: the apex 308-redirects, and Gmail's RFC 8058 one-click
// unsubscribe POST won't reliably follow redirects.
const SITE = SITE_URL;

function secret(): string {
  return process.env.UNSUBSCRIBE_SECRET ?? process.env.CRON_SECRET ?? "";
}

function normalize(email: string): string {
  return email.trim().toLowerCase();
}

export function unsubscribeToken(email: string): string {
  return createHmac("sha256", secret())
    .update(normalize(email))
    .digest("hex")
    .slice(0, 32);
}

export function verifyUnsubscribeToken(email: string, token: string): boolean {
  if (!secret() || !token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(unsubscribeToken(email));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function unsubscribeUrl(email: string): string {
  const e = normalize(email);
  return `${SITE}/api/unsubscribe?e=${encodeURIComponent(e)}&t=${unsubscribeToken(e)}`;
}

/**
 * Confirm-your-email links (double opt-in). Signed with the same secret but a
 * different purpose prefix, so an unsubscribe token can never confirm and
 * vice versa.
 */
export function confirmToken(email: string): string {
  return createHmac("sha256", secret())
    .update(`confirm:${normalize(email)}`)
    .digest("hex")
    .slice(0, 32);
}

export function verifyConfirmToken(email: string, token: string): boolean {
  if (!secret() || !token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(confirmToken(email));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function confirmUrl(email: string): string {
  const e = normalize(email);
  return `${SITE}/api/confirm?e=${encodeURIComponent(e)}&t=${confirmToken(e)}`;
}

/**
 * Daily/weekly switch links (2026-12-24). Same secret, own purpose prefix, so
 * a switch token can't unsubscribe or confirm.
 */
export type Frequency = "daily" | "weekly";
export function frequencyToken(email: string, f: Frequency): string {
  return createHmac("sha256", secret())
    .update(`freq:${f}:${normalize(email)}`)
    .digest("hex")
    .slice(0, 32);
}

export function verifyFrequencyToken(email: string, f: Frequency, token: string): boolean {
  if (!secret() || !token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(frequencyToken(email, f));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function frequencyUrl(email: string, f: Frequency): string {
  const e = normalize(email);
  return `${SITE}/api/frequency?e=${encodeURIComponent(e)}&f=${f}&t=${frequencyToken(e, f)}`;
}
