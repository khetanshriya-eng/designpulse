"use client";

import { useRef } from "react";
import { useSubscribe } from "./useSubscribe";

export type IntroHeadline = { id: string; title: string; url: string };

/**
 * The first screen: what Designator promises, proof that today's edition
 * keeps it, and the signup right there (2026-12-05 synthesis: Reddit readers
 * found the old intro hard to scan, missed the signup, and asked what's
 * different today; 16 of 19 surveyed designers say too much of what they see
 * is about AI).
 *
 * - Promise: "Design news without the AI noise." The ranking rule is the hook.
 * - Today: how many stories came in and how many were about AI (getDayStats),
 *   then three more of the edition's picks (the top story sits right below as
 *   the hero card), so the reader sees in seconds what the five minutes buy.
 * - Signup beside it, with an inline note when the box is empty (the browser's
 *   own tooltip read as a dead click in Clarity).
 *
 * Known subscribers never see it: a pre-paint script in the layout sets
 * html[data-subscribed] and globals.css hides .site-intro.
 */
export function SiteIntro({
  sourceCount,
  stats,
  headlines = [],
  dayLabel = "Today",
}: {
  sourceCount: number;
  stats?: { incoming: number; ai: number } | null;
  headlines?: IntroHeadline[];
  dayLabel?: string;
}) {
  const { email, setEmail, website, setWebsite, status, message, submit } =
    useSubscribe();
  const inputRef = useRef<HTMLInputElement>(null);
  const showStats = !!stats && stats.incoming > 0;

  return (
    <section className="site-intro site-container pt-6 pb-4 sm:pt-8 sm:pb-6">
      <div className="surface-card grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-10">
        <div className="min-w-0">
          <h1
            className="font-heading text-[1.6rem] sm:text-[1.9rem] leading-tight text-ink"
            style={{ textWrap: "balance" }}
          >
            Design news without the AI noise.
          </h1>
          <p
            className="mt-1.5 max-w-[60ch] text-[14px] leading-normal text-ink-muted"
            style={{ textWrap: "pretty" }}
          >
            Every morning Designator reads {sourceCount} design, UX and product
            sources, puts design first, keeps AI to a few slots, and gives you
            the best in five minutes.
          </p>

          {(showStats || headlines.length > 0) && (
            <div className="mt-4 border-t-2 border-dashed border-[color:var(--card-border)] pt-3">
              {showStats && (
                <p className="font-label text-[12px] uppercase tracking-[0.08em] text-ink-subtle">
                  <span className="text-accent">{dayLabel}</span>
                  {" · "}
                  {stats!.incoming} new stories came in, {stats!.ai} about AI
                </p>
              )}
              {headlines.length > 0 && (
                <p className="mt-2 text-[13px] text-ink-muted">
                  Besides the top story below:
                </p>
              )}
              {headlines.length > 0 && (
                <ul className="mt-1.5 space-y-1.5">
                  {headlines.map((h) => (
                    <li key={h.id} className="flex gap-2 text-[14px] leading-snug">
                      <span aria-hidden className="text-accent">✦</span>
                      <a
                        href={h.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-w-0 truncate font-title text-ink hover:text-accent"
                        title={h.title}
                      >
                        {h.title}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="lg:self-center">
          {status === "success" ? (
            <div role="status">
              <p className="font-label text-[13px] uppercase leading-snug tracking-[0.06em] text-accent">
                ✦ {message}
              </p>
              <p className="mt-1.5 text-[13px] leading-normal text-ink-muted">
                Not there in a few minutes? Check Spam or Promotions.
              </p>
            </div>
          ) : (
            <>
              <p className="mb-2 font-label text-[12px] uppercase tracking-[0.08em] text-ink">
                Get it in your inbox at 6 am IST
              </p>
              <form
                onSubmit={(e) => {
                  if (!email.trim()) inputRef.current?.focus();
                  submit(e);
                }}
                noValidate
                className="flex w-full flex-col gap-2 sm:flex-row"
              >
                <input
                  type="text"
                  name="website"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="absolute -left-[9999px] top-0 h-px w-px opacity-0"
                />
                <input
                  ref={inputRef}
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@studio.com"
                  aria-label="Email address for the daily edition"
                  aria-invalid={status === "error"}
                  aria-describedby="intro-signup-note"
                  className="h-11 min-w-0 flex-1 bg-[color:var(--color-card)] px-3.5 text-[14px] text-ink outline-none border-[3px] border-[color:var(--card-border)] placeholder:text-ink-subtle focus-visible:border-accent"
                />
                <button
                  type="submit"
                  disabled={status === "loading"}
                  className="h-11 shrink-0 px-5 font-pixel text-[13px] uppercase tracking-[0.06em] text-[#1a1340] bg-[color:var(--color-lime)] border-[3px] border-[color:var(--card-border)] shadow-[3px_3px_0_var(--card-shadow)] transition-transform hover:-translate-y-0.5 disabled:opacity-60"
                >
                  {status === "loading" ? "…" : "Get it daily"}
                </button>
              </form>
              <p
                id="intro-signup-note"
                role={status === "error" ? "alert" : undefined}
                className={`mt-2 text-[13px] leading-normal ${status === "error" ? "text-accent" : "text-ink-subtle"}`}
              >
                {status === "error" ? message : "One email a day. Free. Unsubscribe in one click."}
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
