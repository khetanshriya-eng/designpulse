/**
 * GET /api/health
 *
 * Uncached health snapshot for the external watchdog (GitHub Actions, 01:15
 * UTC — see .github/workflows/digest-watchdog.yml).
 *
 * PUBLIC fields (safe — edition dates are already public via /api/archive, the
 * rest are booleans):
 *   editionFresh    — does an edition exist for the current IST day?
 *   digestSentToday — digest_log row for the IST day (null = migration 0003
 *                     not applied yet, status unknowable).
 *
 * AUTHED-ONLY field (Bearer CRON_SECRET) — a business metric, not public:
 *   lastRuns        — the last 3 pipeline runs with their steps (pipeline_runs)
 *   subscribers     — active subscribers in our own list (watch signups grow /
 *                     catch a drop). null when unauthenticated or unavailable.
 */
import type { NextRequest } from "next/server";
import { createPublicClient, createServiceClient } from "@/lib/db/client";
import { checkCronAuth } from "@/lib/cron-auth";
import { istToday } from "@/lib/ist";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const today = istToday();

  let latestEdition: string | null = null;
  try {
    const sb = createPublicClient();
    const { data } = await sb
      .from("editions")
      .select("edition_date")
      .order("edition_date", { ascending: false })
      .limit(1)
      .maybeSingle();
    latestEdition = data?.edition_date ?? null;
  } catch {
    /* reported as null below */
  }

  let digestSentToday: boolean | null = null;
  try {
    const svc = createServiceClient();
    const { data, error } = await svc
      .from("digest_log")
      .select("send_date")
      .eq("send_date", today)
      .maybeSingle();
    if (error) throw error;
    digestSentToday = !!data;
  } catch {
    digestSentToday = null; // table missing (migration 0003) or query failed
  }

  // Subscriber count only for authed callers — checkCronAuth returns null when
  // the Bearer matches, a Response otherwise (which we ignore here rather than
  // 401'ing, so the endpoint stays publicly readable for the basics).
  let subscribers: number | null = null;
  let lastRuns: unknown = null;
  if (checkCronAuth(req) === null) {
    // The last 3 pipeline runs and their steps (migration 0015), so the
    // watchdog's log shows where a failed morning run stopped.
    try {
      const { data } = await createServiceClient()
        .from("pipeline_runs")
        .select("started_at, kind, trigger, status, duration_ms, steps")
        .order("started_at", { ascending: false })
        .limit(3);
      lastRuns = data ?? null;
    } catch {
      /* table missing: leave null */
    }
    try {
      const svc = createServiceClient();
      const { count, error } = await svc
        .from("subscribers")
        .select("email", { count: "exact", head: true })
        .eq("status", "active");
      if (error) throw error;
      subscribers = count ?? null;
    } catch {
      /* leave null (table missing / query failed) */
    }
  }

  return Response.json(
    {
      now: new Date().toISOString(),
      istDate: today,
      latestEdition,
      editionFresh: latestEdition === today,
      digestSentToday,
      subscribers, // null unless authed
      lastRuns, // null unless authed
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
