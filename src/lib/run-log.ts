import { createServiceClient } from "@/lib/db/client";

/**
 * Durable record of a pipeline run (table pipeline_runs, migration 0015).
 *
 * Vercel Hobby keeps runtime logs for about an hour, so when the 24 Dec
 * morning run stopped after the digest, nothing showed why. The run now
 * writes a row at start and rewrites its `steps` as each step starts and
 * ends. A killed run is left with status 'running' and its last step
 * 'started', which is the clue.
 *
 * Never throws and never waits more than ~1.5 s per write: the record must not
 * cost the pipeline its 60 s budget. Before the migration runs, every write
 * just fails quietly.
 */
type Step = { step: string; at: string; ms?: number; status: "started" | "ok" | "failed" | "timed_out" | "skipped"; detail?: string };

const WRITE_CAP_MS = 1_500;

async function capped<T>(p: PromiseLike<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(p),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), WRITE_CAP_MS);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function short(v: unknown): string | undefined {
  if (v === undefined) return undefined;
  try {
    const s = typeof v === "string" ? v : JSON.stringify(v);
    return s.length > 400 ? `${s.slice(0, 399)}…` : s;
  } catch {
    return undefined;
  }
}

export class RunLog {
  private id: number | null = null;
  private steps: Step[] = [];
  private starts = new Map<string, number>();
  private t0 = Date.now();

  async start(kind: "morning" | "content", req: Request) {
    const ua = req.headers.get("user-agent") ?? "";
    const trigger = /vercel-cron/i.test(ua) ? "vercel-cron" : /curl|github/i.test(ua) ? "github-watchdog" : "manual";
    const sb = createServiceClient();
    const res = await capped(
      sb
        .from("pipeline_runs")
        .insert({ kind, trigger, host: new URL(req.url).host })
        .select("id")
        .single()
    );
    this.id = (res?.data as { id?: number } | null)?.id ?? null;
    // Keep 60 days.
    void capped(
      sb.from("pipeline_runs").delete().lt("started_at", new Date(Date.now() - 60 * 86_400_000).toISOString())
    );
  }

  private async save(extra: Record<string, unknown> = {}) {
    if (this.id === null) return;
    await capped(
      createServiceClient()
        .from("pipeline_runs")
        .update({ steps: this.steps, ...extra })
        .eq("id", this.id)
    );
  }

  async begin(step: string) {
    this.starts.set(step, Date.now());
    this.steps.push({ step, at: new Date().toISOString(), status: "started" });
    await this.save();
  }

  async end(step: string, status: Step["status"], detail?: unknown) {
    const began = this.starts.get(step);
    const entry: Step = {
      step,
      at: new Date().toISOString(),
      status,
      ...(began ? { ms: Date.now() - began } : {}),
      ...(detail !== undefined ? { detail: short(detail) } : {}),
    };
    const i = this.steps.findIndex((s) => s.step === step && s.status === "started");
    if (i >= 0) this.steps[i] = entry;
    else this.steps.push(entry);
    await this.save();
  }

  async finish(ok: boolean) {
    await this.save({ status: ok ? "ok" : "failed", finished_at: new Date().toISOString(), duration_ms: Date.now() - this.t0 });
  }
}
