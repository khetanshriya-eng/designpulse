"use client";

import { useEffect, useState } from "react";

/**
 * Shown when /api/confirm sends a reader back to the site
 * (?confirmed=yes | already | expired | invalid). The reader lands on today's
 * edition, not a separate page, with one clear line about what happened.
 * The parameter is then stripped from the address.
 */
const COPY: Record<string, { title: string; body: string }> = {
  yes: {
    title: "You're in.",
    body: "Your first edition lands tomorrow at 6 am IST. Today's is right below.",
  },
  already: {
    title: "You're already in.",
    body: "This email is confirmed. See you at 6 am IST.",
  },
  expired: {
    title: "That link has expired.",
    body: "Sign up again below and we'll send a fresh one.",
  },
  invalid: {
    title: "That link didn't work.",
    body: "Sign up again below and use the newest email.",
  },
  error: {
    title: "Something went wrong.",
    body: "We couldn't confirm you just now. Open the link in the email again in a minute.",
  },
};

export function ConfirmBanner() {
  const [kind, setKind] = useState<string | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const k = url.searchParams.get("confirmed");
    if (!k || !COPY[k]) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKind(k);
    url.searchParams.delete("confirmed");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, []);

  if (!kind) return null;
  const { title, body } = COPY[kind];
  const good = kind === "yes" || kind === "already";
  return (
    <div className="site-container pt-6 sm:pt-8">
      <div
        role="status"
        className="surface-card flex items-start gap-4 p-5 sm:p-6"
      >
        <span
          aria-hidden
          className="font-pixel text-[22px] leading-none text-accent mt-1"
        >
          {good ? "✦" : "!"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-heading text-[1.5rem] sm:text-[1.7rem] leading-tight text-ink">
            {title}
          </p>
          <p className="mt-1 text-[14px] leading-normal text-ink-muted">{body}</p>
        </div>
        <button
          type="button"
          onClick={() => setKind(null)}
          aria-label="Dismiss"
          className="font-label text-[13px] text-ink-muted hover:text-ink px-1"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
