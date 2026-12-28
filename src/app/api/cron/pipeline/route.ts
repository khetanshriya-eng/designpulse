/**
 * GET/POST /api/cron/pipeline
 *
 * Hobby-tier consolidated runner. Vercel Hobby limits the project to 2 daily
 * crons total, so we collapse the pipeline behind a single endpoint.
 *
 * Order: on the morning run (?digest=1) the DIGEST SENDS FIRST, then
 * fetch → summarize → curate. The email is the most important, most
 * time-sensitive output and the cheapest step (~2s); the heavy steps
 * (fetch/summarize/curate) have variable latency and can blow the 60s Hobby
 * budget — on 2026-07-23 summarize ran long and the function was killed before
 * the digest (which used to run last) ever fired, so no email went out.
 * Sending first makes delivery independent of that. Freshness cost is
 * negligible: summarize only processes 15 articles/run, so the digest's
 * candidate pool is nearly identical whether it runs before or after this
 * morning's fetch. The evening run (no ?digest) is just fetch/summarize/curate.
 *
 * Hard 60s function budget on Hobby. If a heavy step times out, the next run
 * picks up where this one left off (the runners are resumable — fetch upserts
 * on original_url, summarize only loads rows where summary IS NULL, curate
 * idempotently resets flags).
 */
import type { NextRequest } from "next/server";
import { revalidateTag, revalidatePath } from "next/cache";
import { runFetch } from "@/lib/pipeline/fetch";
import { runSummarize } from "@/lib/pipeline/summarize";
import { runCurate } from "@/lib/pipeline/curate";
import { runThumbs } from "@/lib/thumbs";
import { isWeeklyDay, runSendDigest, runSendWeekly } from "@/lib/newsletter";
import { logger } from "@/lib/logger";
import { sendAdminAlert } from "@/lib/notify";
import { checkCronAuth } from "@/lib/cron-auth";
import { RunLog } from "@/lib/run-log";
import { captureDailyMetrics, captureIfMissing, sendWeeklyReport } from "@/lib/metrics";

export const dynamic = "force-dynamic";
// Hobby plan caps at 60s.
export const maxDuration = 60;

/**
 * Race a RESUMABLE step against a deadline so the tail of the pipeline
 * (curate + cache revalidation + the admin alert) always gets its turn —
 * without this, one slow step ate the whole 60s and Vercel killed the
 * function before anything downstream ran (incident 2026-07-23). On timeout
 * the in-flight work is simply abandoned: fetch upserts on original_url and
 * summarize only loads summary-IS-NULL rows, so the next run resumes exactly
 * where this one stopped.
 */
async function withStepDeadline<T>(
  step: Promise<T>,
  deadlineMs: number
): Promise<{ result?: T; timedOut: boolean }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      step.then((result) => ({ result, timedOut: false as const })),
      new Promise<{ timedOut: true }>((resolve) => {
        timer = setTimeout(() => resolve({ timedOut: true }), deadlineMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// Absolute elapsed-time budgets (ms since function start). Fetch must yield
// by 30s, summarize by 45s — leaving ≥15s for curate, revalidation, the
// admin alert, and the response. The digest (sent first) typically uses ~5s.
const FETCH_BUDGET_AT = 30_000;
const SUMMARIZE_BUDGET_AT = 45_000;

async function handle(req: NextRequest) {
  const denied = checkCronAuth(req);
  if (denied) return denied;

  const log = logger("cron.pipeline");
  const t0 = Date.now();
  const out: Record<string, unknown> = {};
  // Collect step failures so we can send a single consolidated admin
  // alert at the end instead of one per step. ONLY genuine failures go here
  // (a missed digest, a failed curate, an unexpected throw).
  const failures: { step: string; error: string }[] = [];
  // Benign, self-healing events: a resumable step (fetch/summarize) hitting its
  // time budget under the 60s Hobby cap. Expected — the next run resumes where
  // this one stopped — so these are LOGGED, never emailed. Alerting on them just
  // trains the operator to ignore alerts (the daily false alarm this removed).
  const deadlines: string[] = [];
  const withDigest = !!new URL(req.url).searchParams.get("digest");
  // Durable step record (pipeline_runs): survives Vercel's ~1 h log window.
  const run = new RunLog();
  await run.start(withDigest ? "morning" : "content", req);

  // ── Digest FIRST (morning run only) — see the header comment for why. ──
  // A non-send for ANY reason (thrown, or a returned reason like a
  // Resend error / too-few-articles) is pushed to `failures` so it triggers the
  // admin alert — no more silent misses.
  if (withDigest) {
    await run.begin("digest");
    try {
      const result = await runSendDigest({ log: logger("cron.pipeline.digest") });
      out.digest = result;
      await run.end("digest", result.sent || result.reason === "already sent today" ? "ok" : "failed", result.reason ?? (result.sent ? "sent" : undefined));
      // "already sent today" = the idempotency guard doing its job (e.g. the
      // watchdog recovered before this run) — success, not a failure.
      if (!result.sent && result.reason !== "already sent today") {
        failures.push({ step: "digest", error: result.reason ?? "not sent" });
      }
    } catch (err) {
      const error = (err as Error).message;
      out.digest = { error };
      log.error("digest step crashed", { error });
      failures.push({ step: "digest", error });
      await run.end("digest", "failed", error);
    }
  }

  // Saturdays: the weekly email for readers who chose it (9D + 9F). Right
  // after the daily; exactly once per Saturday (weekly_digest_log).
  if (withDigest && isWeeklyDay()) {
    await run.begin("weekly");
    try {
      const result = await runSendWeekly({ log: logger("cron.pipeline.weekly") });
      out.weekly = result;
      const fine = result.sent || ["already sent today", "no subscribers"].includes(result.reason ?? "");
      await run.end("weekly", fine ? "ok" : "failed", result.reason ?? (result.sent ? "sent" : undefined));
      if (!fine) failures.push({ step: "weekly", error: result.reason ?? "not sent" });
    } catch (err) {
      const error = (err as Error).message;
      out.weekly = { error };
      failures.push({ step: "weekly", error });
      await run.end("weekly", "failed", error);
    }
  }

  // ── Metrics (morning run only): save yesterday's Clarity + subscriber
  // numbers, and on Mondays email the weekly report. Started now and awaited
  // at the end, so it runs alongside fetch instead of eating its budget.
  // Capped at 10s and never alerted on: it must not cost the pipeline or the
  // digest anything.
  const metricsLog = logger("cron.pipeline.metrics");
  // Runs without ?digest (the watchdog's recovery) only fill a gap the morning
  // run left; both calls below are safe to repeat, so nothing sends twice.
  const metricsRun = withStepDeadline(
    (async () => {
      const captured = withDigest ? await captureDailyMetrics(metricsLog) : await captureIfMissing(metricsLog);
      const weekly = await sendWeeklyReport(metricsLog);
      return { captured, weekly };
    })().catch((err: Error) => ({ error: err.message })),
    10_000
  );

  // Each step is independent re: errors. If one throws we still return
  // partial progress for the others — the next run will retry.
  await run.begin("fetch");
  try {
    // Concurrency 4 fits ~60 RSS sources inside ~15-20s on a Vercel function.
    const fetched = await withStepDeadline(
      runFetch({ concurrency: 8, log: logger("cron.pipeline.fetch") }),
      Math.max(1_000, t0 + FETCH_BUDGET_AT - Date.now())
    );
    if (fetched.timedOut) {
      out.fetch = { timedOut: true };
      // Benign: resumable, next run continues. Log, don't alert.
      log.warn("fetch step hit its deadline — moving on (resumable)");
      deadlines.push("fetch");
      await run.end("fetch", "timed_out");
    } else {
      out.fetch = fetched.result;
      await run.end("fetch", "ok", fetched.result);
    }
  } catch (err) {
    const error = (err as Error).message;
    out.fetch = { error };
    log.error("fetch step failed", { error });
    failures.push({ step: "fetch", error });
    await run.end("fetch", "failed", error);
  }

  await run.begin("summarize");

  try {
    const summarized = await withStepDeadline(
      runSummarize({
        limit: 15,
        concurrency: 3,
        log: logger("cron.pipeline.summarize"),
      }),
      Math.max(1_000, t0 + SUMMARIZE_BUDGET_AT - Date.now())
    );
    if (summarized.timedOut) {
      out.summarize = { timedOut: true };
      // Benign: resumable, next run continues. Log, don't alert.
      log.warn("summarize step hit its deadline — moving on (resumable)");
      deadlines.push("summarize");
      await run.end("summarize", "timed_out");
    } else {
      out.summarize = summarized.result;
      await run.end("summarize", "ok", summarized.result);
    }
  } catch (err) {
    const error = (err as Error).message;
    out.summarize = { error };
    log.error("summarize step failed", { error });
    failures.push({ step: "summarize", error });
    await run.end("summarize", "failed", error);
  }

  await run.begin("curate");
  try {
    const curated = await runCurate({ log: logger("cron.pipeline.curate") });
    out.curate = curated;
    await run.end("curate", curated.editionDate ? "ok" : "skipped", {
      edition: curated.editionDate,
      candidates: curated.candidates,
    });
  } catch (err) {
    const error = (err as Error).message;
    out.curate = { error };
    log.error("curate step failed", { error });
    failures.push({ step: "curate", error });
    await run.end("curate", "failed", error);
  }

  // Small thumbnails for the stories curate just featured (src/lib/thumbs.ts),
  // with whatever time is left, capped at 8 s. Resumable: the GitHub booster
  // finishes the rest; until then cards fall back to the resizing proxy.
  const thumbBudget = Math.min(8_000, 52_000 - (Date.now() - t0));
  if (thumbBudget > 2_000) {
    try {
      const thumbs = await withStepDeadline(
        runThumbs({ limit: 12, concurrency: 4, budgetMs: thumbBudget - 1_000, log: logger("cron.pipeline.thumbs") }),
        thumbBudget
      );
      out.thumbs = thumbs.timedOut ? { timedOut: true } : thumbs.result;
    } catch (err) {
      // Never fails the run: thumbnails are an optimisation.
      out.thumbs = { error: (err as Error).message };
      log.warn("thumbs step failed", { error: (err as Error).message });
    }
  }

  // Content just changed — bust the site's caches so the NEXT visitor sees the
  // new edition immediately, instead of waiting out the 10-min ISR + data-cache
  // windows (and the stale-while-revalidate double-load on a low-traffic site).
  // expire:0 = immediate expiry, the documented pattern for an external caller
  // (Vercel Cron) hitting a Route Handler. Everything content-facing is tagged
  // "content"; the homepage/archive shells are revalidated by path.
  if (!(out.curate as { error?: string })?.error) {
    try {
      revalidateTag("content", { expire: 0 });
      revalidatePath("/");
      revalidatePath("/archive");
      // Category and edition pages are now ISR-cached too: refresh them with
      // the new content instead of waiting out the 10-minute window.
      revalidatePath("/category/[slug]", "page");
      revalidatePath("/category/[slug]/page/[n]", "page");
      revalidatePath("/edition/[date]", "page");
      log.info("caches revalidated after curate");
    } catch (err) {
      log.error("revalidation failed", { error: (err as Error).message });
    }
  }

  const metrics = await metricsRun;
  out.metrics = metrics.timedOut ? { timedOut: true } : metrics.result;
  const metricsBad = metrics.timedOut || (!!metrics.result && "error" in metrics.result);
  if (metricsBad) metricsLog.warn("metrics step did not finish", { result: out.metrics });
  // On the run record, so a missing day in the weekly email can be traced.
  await run.end("metrics", metrics.timedOut ? "timed_out" : metricsBad ? "failed" : "ok", out.metrics);

  const durationMs = Date.now() - t0;
  await run.finish(failures.length === 0);
  log.info("pipeline complete", {
    durationMs,
    failureCount: failures.length,
    // Visible in logs for tuning (are we regularly bumping the 60s cap?),
    // but not an alert-worthy event on its own.
    deadlineHits: deadlines,
  });

  // Admin alert: any step that hard-failed is worth an email. We don't
  // alert on partial summarize results (some articles failing to
  // summarize is normal — the next run retries them).
  if (failures.length > 0) {
    await sendAdminAlert({
      subject: `Pipeline failed (${failures.length} step${failures.length === 1 ? "" : "s"})`,
      body: [
        `Run at ${new Date().toISOString()} took ${durationMs}ms.`,
        "",
        "Failed steps:",
        ...failures.map((f) => `  - ${f.step}: ${f.error}`),
        "",
        `Logs: https://vercel.com/dashboard → designpulse-app → Logs, filter by /api/cron/pipeline`,
      ].join("\n"),
    });
  }

  return Response.json({
    success: failures.length === 0,
    durationMs,
    deadlineHits: deadlines,
    ...out,
  });
}

export const GET = handle;
export const POST = handle;
