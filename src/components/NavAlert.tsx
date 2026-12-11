"use client";

import { useEffect, useRef, useState } from "react";
import { usePush, BellIcon } from "./usePush";

/**
 * "9 am alert" in the purple header (design canvas "Final · 9 am alert in the
 * nav", 2026-12-11). Clicking opens a short explainer before the browser asks
 * for permission; once on, it quiets to "Alert on" with a lime dot and the
 * same popover turns it off.
 *
 * Coachmark: after 30 s of reading (counted across pages in this tab) the
 * popover opens on its own with a tip. Shown to readers who can get the alert
 * and don't have it; any dismissal hides it for 14 days. Clarity events:
 * push_tip_shown, push_on, push_off.
 *
 * Hidden where web push can't work (iPhone tabs, old browsers, no keys).
 */
const ACTIVE_KEY = "designator-active-ms";
const TIP_KEY = "designator-alert-tip-until";
const TIP_AFTER_MS = 30_000;
const SNOOZE_MS = 14 * 24 * 3600_000;

type Mode = "closed" | "click" | "tip";

function store(kind: "session" | "local") {
  try {
    return kind === "session" ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

function track(name: string) {
  try {
    (window as unknown as { clarity?: (...a: unknown[]) => void }).clarity?.("event", name);
  } catch {
    /* analytics off */
  }
}

export function NavAlert() {
  const { state, turnOn, turnOff } = usePush();
  const [mode, setMode] = useState<Mode>("closed");
  const wrap = useRef<HTMLDivElement>(null);
  // Opening the popover by hand counts as seeing the tip: no coachmark after.
  const seen = useRef(false);

  // Coachmark timer: count visible time in this tab, open the tip once at 30 s.
  useEffect(() => {
    if (state !== "off") return;
    const until = Number(store("local")?.getItem(TIP_KEY) ?? 0);
    if (until > Date.now()) return;
    const ss = store("session");
    let active = Number(ss?.getItem(ACTIVE_KEY) ?? 0);
    const id = window.setInterval(() => {
      if (seen.current) return window.clearInterval(id);
      if (document.visibilityState !== "visible") return;
      active += 1000;
      ss?.setItem(ACTIVE_KEY, String(active));
      if (active >= TIP_AFTER_MS) {
        window.clearInterval(id);
        store("local")?.setItem(TIP_KEY, String(Date.now() + SNOOZE_MS));
        track("push_tip_shown");
        setMode((m) => (m === "closed" ? "tip" : m));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [state]);

  // Close on Escape or a click outside.
  useEffect(() => {
    if (mode === "closed") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMode("closed");
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setMode("closed");
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [mode]);

  if (state === "hidden") return null;
  const on = state === "on";
  const open = mode !== "closed";

  let kicker: string | null = null;
  let title: string;
  let body: string;
  if (on) {
    title = "The 9 am alert is on";
    body = "You'll get the top story in your browser every morning at 9.";
  } else if (state === "blocked") {
    title = "Notifications are blocked";
    body = "Allow notifications for this site in your browser's site settings, then try again.";
  } else if (mode === "tip") {
    kicker = "✦ Tip";
    title = "Reading every morning?";
    body = "Get tomorrow's top story at 9 am as a browser notification. No email, and you can turn it off from this bell.";
  } else {
    title = "Tomorrow's top story at 9 am";
    body = "One browser notification a day, when you're at your desk. No email needed. Turn it off here any time.";
  }

  const btn =
    "h-10 px-4 font-pixel font-bold text-[14px] text-[#1a1340] bg-[color:var(--color-lime)] border-[3px] border-[#1a1340] shadow-[3px_3px_0_#1a1340] transition-transform hover:-translate-y-0.5 disabled:opacity-60";
  const link = "text-[13px] text-[#5c5470] underline underline-offset-2 hover:text-[#5b3df5]";

  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        onClick={() => {
          if (!open && !seen.current) {
            seen.current = true;
            store("local")?.setItem(TIP_KEY, String(Date.now() + SNOOZE_MS));
          }
          setMode(open ? "closed" : "click");
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={on ? "9 am alert is on" : "Get a 9 am alert"}
        className={`inline-flex items-center gap-1.5 h-8 px-2 sm:px-2.5 font-label text-[14px] border-2 transition-colors ${
          on
            ? "border-transparent opacity-80 hover:opacity-100"
            : "border-[color:var(--color-lime)] text-[color:var(--color-lime)] hover:bg-[color:var(--color-lime)] hover:text-[#1a1340]"
        }`}
      >
        <BellIcon size={14} />
        <span className="hidden sm:inline">{on ? "Alert on" : "9 am alert"}</span>
        {on && <span aria-hidden className="w-[7px] h-[7px] bg-[color:var(--color-lime)]" />}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={title}
          className="absolute right-0 top-full mt-3 z-50 w-[320px] max-w-[calc(100vw-24px)] [animation:slideUp_0.2s_ease]"
        >
          <span
            aria-hidden
            className="absolute -top-[7px] right-5 w-3.5 h-3.5 rotate-45 bg-[#fffdf7] border-l-[3px] border-t-[3px] border-[#1a1340]"
          />
          <div className="bg-[#fffdf7] border-[3px] border-[#1a1340] shadow-[6px_6px_0_#1a1340] p-[18px] text-left">
            {kicker && (
              <p className="mb-1.5 font-pixel text-[11px] uppercase tracking-[0.14em] text-[#5b3df5]">{kicker}</p>
            )}
            <p className="font-pixel font-bold text-[18px] leading-tight text-[#1a1340]">{title}</p>
            <p className="mt-2 mb-3.5 text-[13px] leading-[1.55] text-[#5c5470]">{body}</p>
            <div className="flex items-center gap-3.5">
              {on ? (
                <>
                  <button type="button" onClick={() => void turnOff()} className={btn}>
                    Turn off
                  </button>
                  <button type="button" onClick={() => setMode("closed")} className={link}>
                    Close
                  </button>
                </>
              ) : state === "blocked" ? (
                <button type="button" onClick={() => setMode("closed")} className={link}>
                  Close
                </button>
              ) : (
                <>
                  <button type="button" onClick={() => void turnOn()} disabled={state === "busy"} className={btn}>
                    {state === "busy" ? "…" : "Turn on alert"}
                  </button>
                  <button type="button" onClick={() => setMode("closed")} className={link}>
                    {mode === "tip" ? "Maybe later" : "Not now"}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
