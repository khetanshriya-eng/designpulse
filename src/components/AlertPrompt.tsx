"use client";

import { useState } from "react";
import { usePush, BellIcon } from "./usePush";

/**
 * Option C (2026-12-11): ask for the morning alert right after the reader has
 * been through today's must-reads, the moment the edition has proved itself.
 * Shows only where web push works and the alert isn't on yet; after turning
 * it on it confirms once, then stays gone on later visits.
 */
export function AlertPrompt() {
  const { state, turnOn } = usePush();
  const [asked, setAsked] = useState(false);
  if (state === "hidden" || state === "blocked") return null;
  if (state === "on" && !asked) return null;

  return (
    <section className="site-container pb-16" aria-label="Morning alert">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-y-2 border-dashed border-[color:var(--card-border)] py-4">
        <p className="text-[15px] leading-snug text-ink">
          {state === "on" ? (
            <span className="font-label font-bold text-accent">✦ Done. Tomorrow&apos;s top story lands at 6 am.</span>
          ) : (
            <>Liked these picks? Get tomorrow&apos;s top story as a 6 am notification.</>
          )}
        </p>
        {state !== "on" && (
          <button
            type="button"
            onClick={() => {
              setAsked(true);
              void turnOn();
            }}
            disabled={state === "busy"}
            className="self-start sm:self-auto inline-flex shrink-0 items-center gap-1.5 px-3 py-2 border-2 border-[color:var(--card-border)] bg-[color:var(--color-card)] text-ink shadow-[2px_2px_0_var(--card-shadow)] transition-all hover:-translate-x-px hover:-translate-y-px hover:shadow-[3px_3px_0_var(--card-shadow)] hover:text-accent focus-visible:text-accent active:translate-x-0 active:translate-y-0 disabled:opacity-60"
          >
            <BellIcon />
            <span className="font-pixel text-[11px] uppercase tracking-[0.06em]">
              {state === "busy" ? "…" : "Ping me at 6 am"}
            </span>
          </button>
        )}
      </div>
    </section>
  );
}
