"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useModalA11y } from "@/lib/use-modal-a11y";
import { usePush, OPEN_ALERT } from "./usePush";

/**
 * Read ticks and the "caught up" popup (2026-12-23, canvas option 5B).
 *
 * Opening any story marks it read in this browser only (localStorage, kept 7
 * days). Every story card shows a "Read" badge and dims once read
 * (ReadTracker records the clicks, ReadBadge shows them). When every
 * must-read in today's edition is read, a popup with confetti says you're
 * caught up, with links to past editions and the daily alert. Stories open on
 * the source site in a new tab, so the popup waits until the reader is back
 * on Designator. It shows once per edition.
 */
const KEY = "designator-read";
const SHOWN_KEY = "designator-caughtup";
const EVENT = "designator-read";
const KEEP_MS = 7 * 24 * 3600 * 1000;

type Reads = Record<string, number>; // url -> when it was opened

function parse(raw: string | null): Reads {
  if (!raw) return {};
  try {
    const r = JSON.parse(raw);
    return r && typeof r === "object" && !Array.isArray(r) ? (r as Reads) : {};
  } catch {
    return {};
  }
}

function load(): Reads {
  try {
    return parse(localStorage.getItem(KEY));
  } catch {
    return {};
  }
}

function markRead(url: string) {
  const now = Date.now();
  const r = load();
  if (r[url]) return;
  for (const [u, t] of Object.entries(r)) if (now - t > KEEP_MS) delete r[u];
  r[url] = now;
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    /* storage off: ticks just won't stick */
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
const snapshot = () => {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};

/**
 * "Read" badge for a story card; renders nothing until the story is read.
 * Default: pinned to the card's top-right corner (the card must be
 * `relative`). `inline` sits in a row, for list items. Put `read-card` on the
 * card so it dims.
 */
export function ReadBadge({ url, inline = false, className = "" }: { url: string; inline?: boolean; className?: string }) {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "");
  if (!raw || !parse(raw)[url]) return null;
  return (
    <span
      data-read-badge
      className={`${inline ? "relative shrink-0" : "absolute top-2.5 right-2.5 z-[3]"} inline-flex items-center gap-[5px] px-2 py-[3px] border-2 border-[#1a1340] bg-[color:var(--color-lime)] text-[#1a1340] shadow-[2px_2px_0_#1a1340] font-pixel text-[11px] font-bold leading-none pointer-events-none whitespace-nowrap ${className}`}
    >
      <PixelTick size={11} color="#1a1340" />
      Read
    </span>
  );
}

/** Records every story opened from Designator (mounted once, in the layout). */
export function ReadTracker() {
  useEffect(() => {
    try {
      localStorage.removeItem("designator-reads"); // first version's key
    } catch {
      /* fine */
    }
    const onClick = (e: MouseEvent) => {
      if (e.type === "auxclick" && e.button !== 1) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target !== "_blank" || !/^https?:/.test(a.href)) return;
      if (new URL(a.href).origin === location.origin) return;
      markRead(a.getAttribute("href") ?? a.href);
    };
    document.addEventListener("click", onClick, { capture: true });
    document.addEventListener("auxclick", onClick, { capture: true });
    return () => {
      document.removeEventListener("click", onClick, { capture: true });
      document.removeEventListener("auxclick", onClick, { capture: true });
    };
  }, []);
  return null;
}

export function MustReadTracker({ date, urls }: { date: string; urls: string[] }) {
  const [open, setOpen] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    if (urls.length === 0) return;
    const shownToday = () => {
      try {
        return localStorage.getItem(SHOWN_KEY) === date;
      } catch {
        return true; // no storage: don't risk showing it on every visit
      }
    };
    const allRead = () => {
      const r = load();
      return urls.every((u) => r[u]);
    };
    const show = () => {
      if (!pending.current || shownToday() || document.visibilityState !== "visible") return;
      pending.current = false;
      try {
        localStorage.setItem(SHOWN_KEY, date);
      } catch {
        /* fine */
      }
      setOpen(true);
    };
    const arm = () => {
      if (pending.current || shownToday() || !allRead()) return;
      pending.current = true;
      // Usually the story opened in a new tab and this one is hidden: show on
      // return. A background-tab open leaves this tab visible: show shortly.
      window.setTimeout(show, 1200);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") show();
    };

    arm(); // read them all earlier but never came back to see it
    window.addEventListener(EVENT, arm);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(EVENT, arm);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [date, urls]);

  if (!open) return null;
  return createPortal(<CaughtUp onClose={() => setOpen(false)} />, document.body);
}

function CaughtUp({ onClose }: { onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const { state } = usePush();
  useModalA11y(true, panel, onClose);
  const showAlert = state === "off" || state === "busy" || state === "ios";

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[rgba(26,19,64,0.55)]" onClick={onClose} aria-hidden />
      <Confetti />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="caught-up-title"
        className="relative w-full max-w-[560px] bg-[#fffaf0] text-[#1a1340] border-[3px] border-[#1a1340] shadow-[8px_8px_0_var(--color-lime)] px-5 py-7 sm:p-7 text-center [animation:slideUp_0.2s_ease]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-2.5 right-2.5 w-8 h-8 inline-flex items-center justify-center border-2 border-[#1a1340] bg-[#fffaf0] font-bold text-[16px] hover:bg-[color:var(--color-lime)]"
        >
          ✕
        </button>
        <div className="mx-auto mb-3.5 w-[60px] h-[60px] flex items-center justify-center bg-[#1a1340] shadow-[3px_3px_0_#5b3df5]">
          <PixelTick size={34} color="#d4ff3f" />
        </div>
        <h2
          id="caught-up-title"
          className="font-heading text-[2rem] sm:text-[2.5rem] leading-none sm:whitespace-nowrap [text-wrap-style:balance]"
        >
          You&apos;re caught up for today
        </h2>
        <p className="mt-2.5 mb-5 text-[13px] text-[#5c5470] whitespace-nowrap">Next edition lands at 6 am.</p>
        <div className="flex flex-wrap gap-3 justify-center">
          <Link
            href="/archive"
            onClick={onClose}
            className="inline-flex items-center whitespace-nowrap px-4 py-2.5 border-[3px] border-[#1a1340] bg-[#fffaf0] shadow-[3px_3px_0_#1a1340] font-pixel font-bold text-[14px] text-[#1a1340]"
          >
            Past editions
          </Link>
          {showAlert && (
            <button
              type="button"
              onClick={() => {
                onClose();
                window.dispatchEvent(new Event(OPEN_ALERT));
              }}
              className="inline-flex items-center whitespace-nowrap px-4 py-2.5 border-[3px] border-[#1a1340] bg-[#5b3df5] shadow-[3px_3px_0_#1a1340] font-pixel font-bold text-[14px] text-[#fffaf0]"
            >
              Get a daily alert
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const COLORS = ["#d4ff3f", "#5b3df5", "#ff9f1c", "#ff4fd8", "#fffaf0"];

/** Pixel confetti that falls once (about 2 s), skipped for reduced motion. */
function Confetti() {
  const [pieces] = useState(() =>
    Array.from({ length: 44 }, (_, i) => ({
      left: (i * 37) % 100,
      size: 6 + ((i * 7) % 3) * 3,
      tall: i % 3 === 0,
      color: COLORS[i % COLORS.length],
      delay: ((i * 53) % 60) / 100,
      dur: 1.4 + ((i * 29) % 70) / 100,
      spin: (i % 2 ? 1 : -1) * (180 + ((i * 41) % 360)),
    }))
  );
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setDone(true), 2400);
    return () => window.clearTimeout(t);
  }, []);
  if (done) return null;
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none motion-reduce:hidden" aria-hidden>
      {pieces.map((p, i) => (
        <i
          key={i}
          className="absolute top-[-24px] border-2 border-[#1a1340]"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.tall ? p.size * 1.6 : p.size,
            background: p.color,
            animation: `confetti-fall ${p.dur}s cubic-bezier(.3,.6,.6,1) ${p.delay}s both`,
            ["--spin" as string]: `${p.spin}deg`,
          }}
        />
      ))}
    </div>
  );
}

/** Pixel tick (same drawing as the canvas design). */
export function PixelTick({ size, color }: { size: number; color: string }) {
  const pts = [
    [0, 3], [1, 4], [2, 5], [3, 6], [4, 5], [5, 4], [6, 3], [7, 2], [8, 1], [9, 0],
  ];
  return (
    <svg width={size} height={Math.round((size * 8) / 11)} viewBox="0 0 11 8" shapeRendering="crispEdges" aria-hidden className="block">
      <path d={pts.map(([x, y]) => `M${x} ${y}h2v2h-2z`).join("")} fill={color} />
    </svg>
  );
}
