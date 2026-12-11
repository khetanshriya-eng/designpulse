"use client";

import { usePush, BellIcon } from "./usePush";

/**
 * Shown under the "You're in" message right after an email signup (design
 * canvas "Final · Nudge after email signup"): the moment a reader has just
 * said yes, offer the 9 am browser alert too. Renders only where the alert
 * works and isn't on yet; confirms once turned on.
 */
export function SignupNudge({ align = "center" }: { align?: "center" | "start" }) {
  // One line from md up (~620px wide) (the box sizes to its content, not the column).
  const { state, turnOn } = usePush();
  if (state === "hidden" || state === "blocked") return null;

  if (state === "on") {
    return (
      <p className={`mt-3 text-[13px] leading-normal text-ink-muted ${align === "center" ? "text-center" : ""}`}>
        ✦ The 9 am alert is on too.
      </p>
    );
  }

  return (
    <div
      className={`mt-3.5 inline-flex w-fit max-w-full flex-col md:flex-row md:items-center gap-3 md:gap-4 py-3 pl-4 pr-3 border-2 border-dashed border-[color:var(--card-border)] bg-[color:var(--color-card)] text-left`}
    >
      <p className="text-[13px] leading-snug text-ink md:whitespace-nowrap">Want a nudge at your desk too? The top story, at 9 am.</p>
      <button
        type="button"
        onClick={() => void turnOn()}
        disabled={state === "busy"}
        className="self-start md:self-auto shrink-0 inline-flex items-center gap-1.5 px-3 py-2 border-2 border-[color:var(--card-border)] bg-[color:var(--color-lime)] text-[#1a1340] shadow-[2px_2px_0_var(--card-shadow)] transition-transform hover:-translate-y-px disabled:opacity-60"
      >
        <BellIcon />
        <span className="font-pixel text-[11px] uppercase tracking-[0.06em]">{state === "busy" ? "…" : "Ping me at 9 am"}</span>
      </button>
    </div>
  );
}
