"use client";

import { useRef } from "react";
import { useSubscribe } from "./useSubscribe";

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
  const { email, setEmail, website, setWebsite, status, message, submit } =
    useSubscribe();
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <section
      className="site-intro"
      style={{ background: "var(--nav-bg)", color: "var(--nav-ink)" }}
    >
      {/* Mockup "A3 · Purple, joined to the nav": a full-width band in the
          nav's own colour (purple by day, navy at night), headline in the
          nav's ink, lime button. Replaced the 3px rule (owner, 2026-12-05). */}
      <div className="site-container flex flex-col items-center gap-[22px] pt-10 pb-10 text-center sm:pt-14 sm:pb-12">
        <h1
          className="font-heading text-[2.6rem] sm:text-[4rem] leading-[1]"
          style={{ textWrap: "balance" }}
        >
          Design news, minus the AI noise.
        </h1>

        {status === "success" ? (
          <div role="status" className="max-w-[440px]">
            <p className="font-label text-[13px] uppercase leading-snug tracking-[0.06em]" style={{ color: "var(--color-lime)" }}>
              ✦ {message}
            </p>
            <p className="mt-1.5 text-[13px] leading-normal opacity-85">
              Not there in a few minutes? Check Spam or Promotions.
            </p>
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
                className="h-12 min-w-0 flex-1 bg-[color:var(--color-card)] px-3.5 text-[15px] text-ink outline-none border-[3px] border-[color:var(--card-border)] placeholder:text-ink-subtle focus-visible:border-accent"
              />
              <button
                type="submit"
                disabled={status === "loading"}
                className="h-12 shrink-0 px-[22px] font-pixel font-bold text-[15px] text-[#1a1340] bg-[color:var(--color-lime)] border-[3px] border-[color:var(--card-border)] shadow-[4px_4px_0_var(--card-shadow)] transition-transform hover:-translate-y-0.5 disabled:opacity-60"
              >
                {status === "loading" ? "…" : "Get it at 6 am"}
              </button>
            </form>
            {status === "error" && (
              <p
                id="intro-signup-error"
                role="alert"
                className="mt-2 text-left text-[13px] leading-normal"
                style={{ color: "var(--color-lime)" }}
              >
                {message}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
