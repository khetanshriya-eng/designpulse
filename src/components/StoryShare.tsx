"use client";

import { useState, type MouseEvent } from "react";

/**
 * "Send to a designer friend" on a story card (2026-12-07; 12 of 19 surveyed
 * designers find content through colleagues sharing links).
 *
 * Phones: the native share sheet (WhatsApp, Slack, Messages…). Desktop or
 * no share sheet: copies "<title>\n<url>\nvia designatorapp.com" and shows
 * a toast. Logs a Clarity event "story_share" so we can count use.
 *
 * Cards are one big link (an overlay <Link> in PixelCard / HeroCard), so
 * this button sits above it (relative z-[2]) and stops the click from
 * reaching the link.
 */
export function StoryShare({
  title,
  url,
  className = "",
}: {
  title: string;
  url: string;
  className?: string;
}) {
  const [toast, setToast] = useState(false);

  async function onClick(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    track();
    const text = `${title} (via Designator, designatorapp.com)`;
    if (typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, text, url });
      } catch {
        /* closed the sheet: nothing to do */
      }
      return;
    }
    const body = `${title}\n${url}\nvia designatorapp.com`;
    try {
      await navigator.clipboard.writeText(body);
    } catch {
      return;
    }
    setToast(true);
    window.setTimeout(() => setToast(false), 2500);
  }

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-label={`Send "${title}" to a designer friend`}
        title="Send to a designer friend"
        className={`relative z-[2] -m-2 inline-flex items-center justify-center p-2 text-ink-subtle hover:text-accent focus-visible:text-accent ${className}`}
      >
        {/* Pixel paper plane */}
        <svg width="14" height="14" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden>
          <path d="M1 7h2v2H1zM3 6h2v4H3zM5 5h2v6H5zM7 4h2v3H7zM7 9h2v3H7zM9 3h2v3H9zM9 10h2v3H9zM11 2h2v3h-2zM11 11h2v3h-2zM13 1h2v14h-2z" fill="currentColor" />
        </svg>
      </button>
      {toast && (
        <div
          role="status"
          className="fixed z-[100] bottom-6 left-1/2 -translate-x-1/2 sm:bottom-auto sm:left-auto sm:top-6 sm:right-6 sm:translate-x-0 w-max max-w-[92vw] px-3.5 py-3 font-mono text-[13px] border-[3px] [animation:slideUp_0.2s_ease]"
          style={{
            background: "#1a1340",
            color: "#fffaf0",
            borderColor: "var(--color-lime)",
            boxShadow: "4px 4px 0 var(--card-shadow)",
          }}
        >
          <span style={{ color: "var(--color-lime)" }} aria-hidden>
            ✦{" "}
          </span>
          Link copied. Send it to a designer friend.
        </div>
      )}
    </>
  );
}

function track() {
  try {
    const w = window as unknown as { clarity?: (...a: unknown[]) => void };
    w.clarity?.("event", "story_share");
  } catch {
    /* analytics off (internal switch) */
  }
}
