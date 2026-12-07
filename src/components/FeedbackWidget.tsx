"use client";

import { useEffect, useRef, useState } from "react";
import { useModalA11y } from "@/lib/use-modal-a11y";

/**
 * Low-friction feedback: a floating trigger opens a small modal with four
 * pixel-emoji ratings + an optional comment. Submitting POSTs to /api/feedback,
 * which emails it — the user never leaves the page or opens a mail client.
 * The hidden "website" field is a spam honeypot the API checks.
 */
type Status = "idle" | "sending" | "done" | "error";

export function FeedbackWidget() {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [honeypot, setHoneypot] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);
  // The floating button sat on top of card text while reading (phones first,
  // then desktop, 2026-11-24 audit). Tuck it away while scrolling down; bring
  // it back on scroll up or near the top.
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    // Touch devices scroll #app-scroll; desktop may scroll either it or the
    // window, so listen to both and read whichever moved.
    const sc = document.getElementById("app-scroll");
    const top = () => Math.max(sc?.scrollTop ?? 0, window.scrollY);
    // Hysteresis: tuck only after a deliberate 60px scroll down, reveal after
    // 24px up. Lazy images shift layout by tens of pixels, which with a
    // per-event check re-tucked the button right after the reader scrolled up.
    let isTucked = false;
    let anchor = top(); // lowest y while shown, highest y while tucked
    const set = (v: boolean, y: number) => {
      isTucked = v;
      anchor = y;
      setTucked(v);
    };
    const onScroll = () => {
      const y = top();
      if (y < 120) {
        if (isTucked) set(false, y);
        else anchor = y;
        return;
      }
      if (!isTucked) {
        if (y < anchor) anchor = y;
        else if (y - anchor > 60) set(true, y);
      } else {
        if (y > anchor) anchor = y;
        else if (anchor - y > 24) set(false, y);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    sc?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      sc?.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Also tuck it while the footer is on screen: on phones it sat over the
  // footer's text and logo (owner's screenshots, 30 Nov 2026).
  const [footerInView, setFooterInView] = useState(false);
  useEffect(() => {
    const footer = document.querySelector("footer");
    if (!footer || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setFooterInView(e.isIntersecting), {
      threshold: 0,
    });
    io.observe(footer);
    return () => io.disconnect();
  }, []);

  function close() {
    setOpen(false);
    // reset shortly after, once the modal has animated away
    window.setTimeout(() => {
      setRating(0);
      setComment("");
      setHoneypot("");
      setStatus("idle");
    }, 200);
  }

  // Focus trap + Escape + focus restoration while open.
  useModalA11y(open, panelRef, close);

  async function submit() {
    if (!rating && !comment.trim()) return;
    setStatus("sending");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment, website: honeypot }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setStatus("done");
      window.setTimeout(close, 2000);
    } catch {
      setStatus("error");
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Share feedback"
        className={`surface-card fixed bottom-5 left-5 z-40 inline-flex items-center gap-2 px-3 py-2 font-pixel text-[12px] uppercase tracking-[0.06em] text-ink transition-transform duration-200 motion-reduce:transition-none ${
          tucked || footerInView ? "translate-y-[calc(100%+2rem)]" : ""
        }`}
      >
        <PixelFace mood={3} />
        <span className="hidden sm:inline">Feedback</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Share feedback"
        >
          <button
            aria-label="Close"
            onClick={close}
            className="absolute inset-0 backdrop-blur-sm"
            style={{ backgroundColor: "var(--color-scrim)" }}
            tabIndex={-1}
          />
          <div
            ref={panelRef}
            className="relative w-full max-w-[380px] bg-paper text-ink rounded-xl ring-1 ring-rule shadow-2xl p-5"
          >
            {status === "done" ? (
              <div role="status" aria-live="assertive">
                <ThankYou />
              </div>
            ) : (
              <>
                <p className="font-label text-[12px] uppercase tracking-[0.12em] text-accent">
                  Feedback
                </p>
                <h2 className="font-heading text-[1.5rem] text-ink leading-tight mt-1 mb-4">
                  How&apos;s Designator?
                </h2>

                {/* Single-select rating → radiogroup semantics for AT. */}
                <div
                  role="radiogroup"
                  aria-label="Rate your experience"
                  className="flex justify-between gap-2 mb-4"
                >
                  {[1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      onClick={() => setRating(n)}
                      aria-label={LABELS[n]}
                      aria-checked={rating === n}
                      className={`flex-1 flex flex-col items-center gap-1.5 pt-2.5 pb-2 rounded-md border-2 transition-colors ${
                        rating === n
                          ? "border-[color:var(--color-accent)] bg-[color:var(--color-accent-soft)]"
                          : "border-rule hover:border-ink-subtle"
                      }`}
                    >
                      <PixelFace mood={n} size={32} />
                      <span aria-hidden className="font-label text-[11px] uppercase tracking-[0.06em] text-ink-muted">
                        {LABELS[n]}
                      </span>
                    </button>
                  ))}
                </div>

                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  aria-label="Additional feedback (optional)"
                  placeholder="Anything you'd change? (optional)"
                  rows={3}
                  className="w-full resize-none bg-paper-tint text-ink text-[14px] rounded-md p-3 outline-none ring-1 ring-rule focus:ring-accent placeholder:text-ink-subtle"
                />

                {/* Spam honeypot: visually hidden + untabbable; bots fill it. */}
                <input
                  type="text"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="absolute -left-[9999px] top-0 h-px w-px opacity-0"
                />

                {/* Kept mounted so the announcement isn't missed by AT. */}
                <p
                  className="mt-2 text-[12px] text-accent"
                  role="alert"
                  style={{ display: status === "error" ? undefined : "none" }}
                >
                  Couldn&apos;t send — please try again.
                </p>

                <div className="mt-4 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={close}
                    className="text-[13px] text-ink-subtle hover:text-ink transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={submit}
                    disabled={status === "sending" || (!rating && !comment.trim())}
                    className="font-pixel text-[13px] uppercase tracking-[0.08em] bg-accent text-[color:var(--color-paper)] px-4 py-2 rounded-md disabled:opacity-50 transition-opacity"
                  >
                    {status === "sending" ? "Sending…" : "Send"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/* Celebratory success state: a grinning pixel face pops in with a burst of
   pixel sparkles flying outward. */
const SPARKS: { dx: number; dy: number; c: string }[] = [
  { dx: -26, dy: -20, c: "var(--color-lime)" },
  { dx: 26, dy: -20, c: "var(--color-hot)" },
  { dx: -32, dy: 6, c: "var(--color-cyan)" },
  { dx: 32, dy: 6, c: "var(--color-amber)" },
  { dx: -14, dy: -32, c: "var(--color-accent)" },
  { dx: 14, dy: -32, c: "var(--color-lime)" },
];

function ThankYou() {
  return (
    <div className="py-7 flex flex-col items-center gap-3">
      <div className="relative grid place-items-center">
        <span className="fb-pop inline-grid">
          <PixelFace mood={4} size={54} />
        </span>
        {SPARKS.map((s, i) => (
          <span
            key={i}
            className="fb-spark"
            style={{
              ["--spark-to" as string]: `translate(${s.dx}px, ${s.dy}px)`,
              background: s.c,
              animationDelay: `${0.18 + i * 0.03}s`,
            }}
          />
        ))}
      </div>
      <p className="font-heading text-[1.5rem] text-ink fb-rise">
        Thanks for the feedback!
      </p>
    </div>
  );
}

/* Rating labels, shown under each face (owner feedback 7 Dec: the faces
   alone weren't identifiable). Index = rating sent to /api/feedback. */
const LABELS = ["", "Not great", "Okay", "Good", "Love it"];

/* Blocky yellow pixel emoji on a 12×12 grid; mood 1–4 = not great → love it.
   Each mood differs in mouth AND eyes so they read at a glance. */
const HEAD = [
  "...oooooo...",
  ".ooyyyyyyoo.",
  ".oyyyyyyyyo.",
  "oyyyyyyyyyyo",
  "oyyyyyyyyyyo",
  "oyyyyyyyyyyo",
  "oyyyyyyyyyyo",
  "oyyyyyyyyyyo",
  "oyyyyyyyyyyo",
  ".oyyyyyyyyo.",
  ".ooyyyyyyoo.",
  "...oooooo...",
];
type Px = [number, number];
const DOT_EYES: Px[] = [[4, 4], [4, 5], [7, 4], [7, 5]];
const FACES: Record<number, { eyes: Px[]; mouth: Px[] }> = {
  // sad brows + frown
  1: {
    eyes: [...DOT_EYES, [3, 3], [8, 3]],
    mouth: [[3, 9], [4, 8], [5, 8], [6, 8], [7, 8], [8, 9]],
  },
  // flat line
  2: { eyes: DOT_EYES, mouth: [[4, 8], [5, 8], [6, 8], [7, 8]] },
  // smile
  3: { eyes: DOT_EYES, mouth: [[3, 7], [4, 8], [5, 8], [6, 8], [7, 8], [8, 7]] },
  // ^^ eyes + open grin
  4: {
    eyes: [[3, 5], [4, 4], [5, 5], [6, 5], [7, 4], [8, 5]],
    mouth: [[3, 7], [4, 7], [5, 7], [6, 7], [7, 7], [8, 7], [4, 8], [5, 8], [6, 8], [7, 8]],
  },
};
const INK = "#2d2b52";

function PixelFace({ mood, size = 26 }: { mood: number; size?: number }) {
  const face = FACES[mood] ?? FACES[3];
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden>
      {HEAD.flatMap((row, y) =>
        row.split("").map((c, x) =>
          c === "." ? null : (
            <rect
              key={`${x}-${y}`}
              x={x}
              y={y}
              width="1.02"
              height="1.02"
              fill={c === "o" ? INK : "#ffd23f"}
            />
          )
        )
      )}
      {[...face.eyes, ...face.mouth].map(([x, y], i) => (
        <rect key={`f-${i}`} x={x} y={y} width="1.02" height="1.02" fill={INK} />
      ))}
    </svg>
  );
}
