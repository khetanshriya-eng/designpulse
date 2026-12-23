/**
 * GET /api/cron/push — send the daily alert to browsers whose chosen hour it is.
 *
 * Production: called every 30 min by a Supabase pg_cron job (migrations 0012, 0014)
 * with `Authorization: Bearer $CRON_SECRET`; sends to production subscribers
 * who haven't had today's yet, so a repeat call sends nothing twice.
 * Preview: open (previews sit behind Vercel login) but test-only: it sends to
 * browsers that subscribed on THAT preview host, never to real readers.
 */
import type { NextRequest } from "next/server";
import { runMorningPush } from "@/lib/push";
import { logger } from "@/lib/logger";
import { checkCronAuth } from "@/lib/cron-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  const preview = process.env.VERCEL_ENV === "preview";
  if (!preview) {
    const denied = checkCronAuth(req);
    if (denied) return denied;
  }
  try {
    const result = await runMorningPush({
      log: logger("cron.push"),
      ...(preview ? { hosts: [new URL(req.url).host], test: true } : {}),
      budgetMs: 20000,
    });
    return Response.json({ success: true, ...result });
  } catch (err) {
    return Response.json({ success: false, error: (err as Error).message }, { status: 500 });
  }
}
