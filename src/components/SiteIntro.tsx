"use client";

import { useRef } from "react";
import { useSubscribe } from "./useSubscribe";
import { SignupNudge } from "./SignupNudge";

/**
 * The first screen: one line, one box (option A, owner's pick 2026-12-05).
 *
 * The promise is the line ("Design news, minus the AI noise."); today's
 * edition right below is the proof, so nothing else is said here. A wordier
 * intro (promise + paragraph + stats + headlines) was tried and rejected as
 * too much text. Reddit readers had missed the old signup, so the box sits
 * directly under the line.
 *
 * Empty submit shows our own "Add your email first." (useSubscribe; the form
 * is noValidate) instead of the browser tooltip Clarity logged as a dead click.
 * Known subscribers never see this: a pre-paint script in the layout sets
 * html[data-subscribed] and globals.css hides .site-intro.
 */
export function SiteIntro() {
  const { email, setEmail, website, setWebsite, status, message, submit, submitWeekly } =
    useSubscribe();
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <section className="site-intro site-container">
      {/* Mockup "A1 · No line, just space": no band colour, no rule; space
          alone separates the promise from the edition. A purple band joined
          to the nav was tried and rejected (the light category bar splits
          it), as were tinted bands. */}
      <div className="flex flex-col items-center gap-[22px] pt-10 pb-12 text-center sm:pt-14 sm:pb-14">
        <h1
          className="font-heading text-[2.6rem] sm:text-[4rem] leading-[1] text-ink"
          style={{ textWrap: "balance" }}
        >
          Design news, minus the AI noise.
        </h1>

        {status === "success" ? (
          <div role="status" className="max-w-[680px]">
            {/* Sentence case at the form's width so it fits on one line on
                desktop (uppercase + tracking pushed it to two). */}
            <p className="font-label text-[14px] font-bold leading-snug text-accent">
              ✦ {message}
            </p>
            <p className="mt-1.5 text-[13px] leading-normal text-ink-muted">
              Not there in a few minutes? Check Spam or Promotions.
            </p>
            <SignupNudge />
          </div>
        ) : (
          <div className="w-full max-w-[560px]">
            <form
              onSubmit={(e) => {
                if (!email.trim()) inputRef.current?.focus();
                submit(e);
              }}
              noValidate
              className="flex w-full flex-col gap-2.5 sm:flex-row"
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
                aria-describedby={status === "error" ? "intro-signup-error" : undefined}
                data-snow
                className="h-12 w-full min-w-0 shrink-0 sm:w-auto sm:flex-1 bg-[color:var(--color-card)] px-3.5 text-[15px] text-ink outline-none border-[3px] border-[color:var(--card-border)] placeholder:text-ink-subtle focus-visible:border-accent"
              />
              <button
                type="submit"
                disabled={status === "loading"}
                data-snow
                className="h-12 shrink-0 px-[22px] font-pixel font-bold text-[15px] text-[#1a1340] bg-[color:var(--color-lime)] border-[3px] border-[color:var(--card-border)] shadow-[4px_4px_0_var(--card-shadow)] transition-transform hover:-translate-y-0.5 disabled:opacity-60"
              >
                {status === "loading" ? "…" : "Get it at 6 am"}
              </button>
            </form>
            {status === "error" && (
              <p
                id="intro-signup-error"
                role="alert"
                className="mt-2 text-left text-[13px] leading-normal text-accent"
              >
                {message}
              </p>
            )}
            {/* 9D (2026-12-24): weekly is one quiet click, not a step. */}
            <p className="mt-2.5 text-[13px] leading-normal text-ink-subtle">
              or{" "}
              <button
                type="button"
                onClick={() => {
                  if (!email.trim()) inputRef.current?.focus();
                  void submitWeekly();
                }}
                disabled={status === "loading"}
                className="underline underline-offset-2 text-accent hover:text-ink disabled:opacity-60"
              >
                get one email a week
              </button>
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
