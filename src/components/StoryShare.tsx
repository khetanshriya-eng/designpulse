"use client";

import { useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { SITE_URL } from "@/lib/site";

/**
 * "Share" on a story card (2026-12-07; 12 of 19 surveyed
 * designers find content through colleagues sharing links).
 *
 * Phones: the native share sheet (WhatsApp, Slack, Messages…). Desktop or
 * no share sheet: copies "<title>\n<link>" and shows a toast.
 *
 * The link is the story's Designator page (/s/<id>, 2026-12-23), not the
 * source article: shares used to send people straight to the source, so
 * Designator got nothing back from them. Logs a Clarity event "story_share" so we can count use.
 *
 * Cards are one big link (an overlay <Link> in PixelCard / HeroCard), so
 * this button sits above it (relative z-[2]) and stops the click from
 * reaching the link.
 */
export function StoryShare({
  title,
  id,
  path = `/s/${id}`,
  event = "story_share",
  className = "",
}: {
  title: string;
  /** Article id: the shared link is its Designator page. */
  id: string;
  /** Page to share instead of the story page (Shorts use /shorts/<slug>). */
  path?: string;
  /** Clarity event name. */
  event?: string;
  className?: string;
}) {
  const [toast, setToast] = useState(false);

  async function onClick(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    track(event);
    const url = `${SITE_URL}${path}`;
    const text = `${title} (via Designator)`;
    if (typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, text, url });
      } catch {
        /* closed the sheet: nothing to do */
      }
      return;
    }
    const body = `${title}\n${url}`;
    if (!(await copy(body))) return;
    setToast(true);
    window.setTimeout(() => setToast(false), 2500);
  }

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-label={`Share "${title}"`}
        title="Share with a designer friend"
        className={`relative z-[2] inline-flex items-center gap-1.5 px-2 py-1 border-2 border-[color:var(--card-border)] bg-[color:var(--color-card)] text-ink shadow-[2px_2px_0_var(--card-shadow)] transition-all hover:-translate-x-px hover:-translate-y-px hover:shadow-[3px_3px_0_var(--card-shadow)] hover:text-accent focus-visible:text-accent active:translate-x-0 active:translate-y-0 ${className}`}
      >
        <ShareIcon size={13} />
        {/* Label hides in narrow card footers (the row is a @container) so
            Share stays on the same line as the date (2026-12-23). */}
        <span className="font-pixel text-[11px] uppercase tracking-[0.06em] @max-[16rem]:hidden">Share</span>
      </button>
      {toast &&
        // Portal to <body>: cards move on hover (transform), which would
        // pin a fixed toast to the card instead of the window.
        createPortal(
        <div
          role="status"
          className="fixed z-[100] bottom-6 left-1/2 -translate-x-1/2 sm:bottom-auto sm:left-auto sm:top-6 sm:right-6 sm:translate-x-0 w-max max-w-[92vw] whitespace-nowrap px-3.5 py-3 font-mono text-[13px] border-[3px] [animation:slideUp_0.2s_ease]"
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
          Link copied. Share it with a designer friend.
        </div>,
          document.body,
        )}
    </>
  );
}

/** Clipboard, with the textarea fallback ShareEditionButton uses. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }
}

function track(event: string) {
  try {
    const w = window as unknown as { clarity?: (...a: unknown[]) => void };
    w.clarity?.("event", event);
  } catch {
    /* analytics off (internal switch) */
  }
}

/** Pixel share icon (arrow up out of an open box), used by every Share button. */
export function ShareIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden>
      <path d="M7 1h2v9H7zM5 3h2v2H5zM9 3h2v2H9zM3 5h2v2H3zM11 5h2v2h-2zM1 8h2v7H1zM13 8h2v7h-2zM1 13h14v2H1z" fill="currentColor" />
    </svg>
  );
}
