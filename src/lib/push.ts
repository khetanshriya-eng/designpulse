/**
 * Morning browser notification ("morning alert", migration 0011).
 *
 * Readers turn it on from the "9 am alert" in the header (NavAlert) or the
 * nudge after an email signup (SignupNudge); the browser hands us a push
 * endpoint plus two keys, stored in push_subscriptions. At 09:00 IST a
 * Supabase pg_cron job (migration 0012) calls /api/cron/push, which runs
 * runMorningPush(): one notification per browser with today's top story,
 * opening today's edition. 9 am, not 6 am with the email: readers get it at
 * their desks (Vercel Hobby's two crons are both taken by the pipeline).
 *
 * Web push is free and needs no third party beyond the browser's own push
 * service. Keys (VAPID) live in env:
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:)
 * Missing keys = the feature is off (button hidden, send skipped).
 */
import "server-only";
import webpush from "web-push";
import { createServiceClient } from "@/lib/db/client";
import { logger, type Logger } from "@/lib/logger";
import { SITE_URL } from "@/lib/site";
import { istToday } from "@/lib/ist";

export const PROD_HOSTS = ["www.designatorapp.com", "designatorapp.com"];

/**
 * Only the browsers' own push services. The server POSTs to whatever endpoint
 * is stored, so an open list would let anyone make us call any URL.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge (newer), Brave, Opera, Samsung
  /^(updates\.)?push\.services\.mozilla\.com$/, // Firefox
  /^([a-z0-9-]+\.)*push\.apple\.com$/, // Safari (macOS, iOS home-screen apps)
  /^([a-z0-9-]+\.)*notify\.windows\.com$/, // Edge (WNS)
];

export function isPushEndpoint(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 800) return false;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && PUSH_HOSTS.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
}

function configured(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:hello@designatorapp.com", pub, priv);
  return true;
}

type Payload = { title: string; body: string; url: string };

/** Today's top story, from today's edition. Null when there's no edition yet. */
async function morningPayload(): Promise<Payload | null> {
  const svc = createServiceClient();
  const date = istToday();
  const { data: edition } = await svc
    .from("editions")
    .select("hero_article_id")
    .eq("edition_date", date)
    .maybeSingle();
  if (!edition?.hero_article_id) return null;
  const { data: hero } = await svc
    .from("articles")
    .select("title")
    .eq("id", edition.hero_article_id)
    .maybeSingle();
  const title = hero?.title?.trim();
  if (!title) return null;
  // Title = brand + day, so a cryptic headline ("::highlight()") still reads
  // as Designator's morning edition; the headline goes in the body.
  const day = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  return {
    title: `Designator · ${day.replace(",", "")}`,
    body: `Top story: ${title.length > 110 ? `${title.slice(0, 107).trimEnd()}…` : title}`,
    url: `${SITE_URL}/edition/${date}?utm_source=push&utm_medium=notification&utm_campaign=morning`,
  };
}

export type PushResult = {
  sent: number;
  removed: number;
  failed: number;
  skipped?: string;
};

/**
 * Send today's notification to every browser that hasn't had it yet today.
 * Safe to call twice: rows are stamped with last_sent_on (IST day).
 *
 * hosts: production send = PROD_HOSTS; a preview test passes its own host so
 * only browsers subscribed on that preview get it.
 * testPayload: preview test with a fixed message, ignores last_sent_on.
 */
export async function runMorningPush(
  opts: { log?: Logger; hosts?: string[]; test?: boolean; budgetMs?: number } = {}
): Promise<PushResult> {
  const log = opts.log ?? logger("push.morning");
  if (!configured()) return { sent: 0, removed: 0, failed: 0, skipped: "VAPID keys not set" };

  const payload = await morningPayload();
  if (!payload) return { sent: 0, removed: 0, failed: 0, skipped: "no edition today" };

  const svc = createServiceClient();
  const today = istToday();
  let q = svc
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, last_sent_on")
    .in("host", opts.hosts ?? PROD_HOSTS)
    .limit(2000);
  if (!opts.test) q = q.or(`last_sent_on.is.null,last_sent_on.lt.${today}`);
  const { data: subs, error } = await q;
  if (error) throw error;

  const deadline = Date.now() + (opts.budgetMs ?? 8000);
  const body = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  const gone: number[] = [];
  const delivered: number[] = [];
  const bumped: number[] = [];

  const rows = subs ?? [];
  for (let i = 0; i < rows.length && Date.now() < deadline; i += 20) {
    const batch = rows.slice(i, i + 20);
    const results = await Promise.allSettled(
      batch.map((s) =>
        webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          TTL: 10 * 3600, // a laptop opened by 7 pm still gets the morning's story
          urgency: "normal",
          topic: "morning", // a newer morning push replaces an undelivered older one
          timeout: 5000,
        })
      )
    );
    results.forEach((r, j) => {
      const s = batch[j];
      if (r.status === "fulfilled") {
        sent++;
        delivered.push(s.id);
        return;
      }
      const code = (r.reason as { statusCode?: number })?.statusCode;
      // 404/410: the reader turned it off or the browser dropped the subscription.
      if (code === 404 || code === 410) gone.push(s.id);
      else {
        failed++;
        bumped.push(s.id);
      }
    });
  }

  if (delivered.length && !opts.test) {
    await svc.from("push_subscriptions").update({ last_sent_on: today, fail_count: 0 }).in("id", delivered);
  }
  if (gone.length) await svc.from("push_subscriptions").delete().in("id", gone);
  // Repeated non-404 failures (bad keys, a dead push service) get dropped after 5 days.
  if (bumped.length) {
    const { data: stale } = await svc.from("push_subscriptions").select("id, fail_count").in("id", bumped);
    for (const r of stale ?? []) {
      if (r.fail_count >= 4) await svc.from("push_subscriptions").delete().eq("id", r.id);
      else await svc.from("push_subscriptions").update({ fail_count: r.fail_count + 1 }).eq("id", r.id);
    }
  }

  log.info("morning push", { candidates: rows.length, sent, removed: gone.length, failed });
  return { sent, removed: gone.length, failed };
}
