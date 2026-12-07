"use client";

import { useState, useSyncExternalStore } from "react";
import { isInternal } from "@/lib/internal";
import { POLL, type PollChoice } from "@/lib/poll";

/**
 * One-question poll on the homepage (Dec 2026): checks the survey's hint that
 * designers want "what changed in my tools" first, before we build a slot
 * for it. One tap, one vote per browser (localStorage). After voting the
 * card says thanks; on later visits it's gone. Votes from the owner's
 * browsers (?internal=on) aren't sent.
 */
const KEY = `designator-poll-${POLL.id}`;

const noSubscribe = () => () => {};
function readVote(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // storage blocked: just ask
  }
}

export function ReaderPoll() {
  // undefined on the server and first paint, so the card never flashes for
  // readers who already voted.
  const stored = useSyncExternalStore(noSubscribe, readVote, () => undefined);
  const [justVoted, setJustVoted] = useState(false);
  const state = justVoted ? "thanks" : stored === undefined ? null : stored === null ? "ask" : "hidden";

  function vote(choice: PollChoice) {
    setJustVoted(true);
    try {
      localStorage.setItem(KEY, choice);
    } catch {
      /* fine: they may be asked again next visit */
    }
    if (isInternal()) return;
    try {
      const w = window as unknown as { clarity?: (...a: unknown[]) => void };
      w.clarity?.("event", `poll_${choice}`);
    } catch {
      /* analytics off */
    }
    fetch("/api/poll", {
      method: "POST",
      body: JSON.stringify({ p: POLL.id, c: choice }),
      keepalive: true,
    }).catch(() => {});
  }

  if (state === null || state === "hidden") return null;

  return (
    <section className="site-container pb-16" aria-labelledby="reader-poll-q">
      <div className="surface-card static px-5 py-5 sm:px-7 sm:py-6">
        {state === "ask" ? (
          <>
            <p className="font-label text-[12px] uppercase tracking-[0.12em] text-accent">
              Quick question
            </p>
            <h2 id="reader-poll-q" className="font-heading text-[1.6rem] sm:text-[1.9rem] leading-tight text-ink mt-1">
              {POLL.question}
            </h2>
            <div className="mt-4 flex flex-wrap gap-3">
              {POLL.options.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => vote(o.id)}
                  className="font-label text-[13px] px-3.5 py-2 border-2 border-[color:var(--card-border)] bg-[color:var(--color-paper)] text-ink shadow-[2px_2px_0_var(--card-shadow)] transition-all hover:text-accent hover:-translate-x-px hover:-translate-y-px hover:shadow-[3px_3px_0_var(--card-shadow)]"
                >
                  {o.label}
                </button>
              ))}
            </div>
            <p className="mt-3 text-[12px] text-ink-subtle">One tap. It shapes what goes at the top of the edition.</p>
          </>
        ) : (
          <p role="status" id="reader-poll-q" className="font-heading text-[1.5rem] sm:text-[1.7rem] leading-tight text-ink">
            <span style={{ color: "var(--color-lime)" }} aria-hidden>✦ </span>
            Thanks. Noted for tomorrow&apos;s edition.
          </p>
        )}
      </div>
    </section>
  );
}
