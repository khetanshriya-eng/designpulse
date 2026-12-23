"use client";

import { useEffect, useRef, useState } from "react";
import { usePush, BellIcon, formatHour, timeZone, OPEN_ALERT } from "./usePush";

/**
 * "Daily alert" in the purple header. Readers pick the hour it arrives, 6 am
 * to 11 pm in their own time zone (design canvas 6B "Hour grid", 2026-12-23).
 * Off: "Daily alert" opens the hour grid and "Turn on at 9 am". On: the button
 * reads "Alert · 9 am"; the same menu changes the hour or turns it off.
 *
 * Coachmarks:
 * - Not on yet: after 30 s of reading (counted across pages in this tab) the
 *   menu opens with a tip; any dismissal hides it for 14 days.
 * - Already on from before readers could pick (9 am): once, a few seconds
 *   into their next visit, "Pick your alert time".
 * Other surfaces (signup nudge, caught-up popup) open the hour grid with the
 * OPEN_ALERT event. Clarity events: push_tip_shown, push_on, push_off,
 * push_time.
 *
 * Hidden where web push can't work (iPhone tabs, old browsers, no keys).
 */
const ACTIVE_KEY = "designator-active-ms";
const TIP_KEY = "designator-alert-tip-until";
const INTRO_KEY = "designator-alert-time-intro";
const TIP_AFTER_MS = 30_000;
const SNOOZE_MS = 14 * 24 * 3600_000;

type Mode = "closed" | "pick" | "tip" | "intro";

const ROWS: { label: string; hours: number[] }[] = [
  { label: "Morning", hours: [6, 7, 8, 9, 10, 11] },
  { label: "Afternoon", hours: [12, 13, 14, 15, 16, 17] },
  { label: "Evening", hours: [18, 19, 20, 21, 22, 23] },
];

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

/** "Asia/Kolkata" -> "India Standard Time" (falls back to the city). */
function zoneName(tz: string): string {
  try {
    const part = new Intl.DateTimeFormat("en-GB", { timeZone: tz, timeZoneName: "long" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName");
    if (part?.value && !/^GMT[+-]/.test(part.value)) return part.value;
  } catch {
    /* fall through */
  }
  return (tz.split("/").pop() ?? tz).replace(/_/g, " ");
}

export function NavAlert() {
  const { state, hour, turnOn, turnOff, setHour } = usePush();
  const [mode, setMode] = useState<Mode>("closed");
  const [picked, setPick] = useState<number | null>(null);
  const pick = picked ?? hour;
  const [saved, setSaved] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  // Opening the menu by hand counts as seeing the tip: no coachmark after.
  const seen = useRef(false);

  // Tip for readers without the alert: 30 s of visible reading in this tab.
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

  // One-time intro for readers whose alert was on before they could pick.
  useEffect(() => {
    if (state !== "on" || store("local")?.getItem(INTRO_KEY)) return;
    const id = window.setTimeout(() => {
      if (document.visibilityState !== "visible" || seen.current) return;
      store("local")?.setItem(INTRO_KEY, "seen");
      track("push_time_intro");
      setMode((m) => (m === "closed" ? "intro" : m));
    }, 4000);
    return () => window.clearTimeout(id);
  }, [state]);

  // Other surfaces open the hour grid.
  useEffect(() => {
    const open = () => {
      seen.current = true;
      setSaved(false);
      setMode("pick");
    };
    window.addEventListener(OPEN_ALERT, open);
    return () => window.removeEventListener(OPEN_ALERT, open);
  }, []);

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
  // Anyone opening it after the change has picked or seen the picker.
  const markSeen = () => {
    seen.current = true;
    store("local")?.setItem(TIP_KEY, String(Date.now() + SNOOZE_MS));
    if (on) store("local")?.setItem(INTRO_KEY, "seen");
  };

  const btn =
    "h-10 px-4 font-pixel font-bold text-[14px] text-[#1a1340] bg-[color:var(--color-lime)] border-[3px] border-[#1a1340] shadow-[3px_3px_0_#1a1340] transition-transform hover:-translate-y-0.5 disabled:opacity-60 whitespace-nowrap";
  const link = "text-[13px] text-[#5c5470] underline underline-offset-2 hover:text-[#5b3df5] whitespace-nowrap";

  let body: React.ReactNode;
  if (state === "blocked") {
    body = (
      <>
        <Title>Notifications are blocked</Title>
        <Text>Allow notifications for this site in your browser&apos;s site settings, then try again.</Text>
        <button type="button" onClick={() => setMode("closed")} className={link}>
          Close
        </button>
      </>
    );
  } else if (mode === "tip" || mode === "intro") {
    const intro = mode === "intro";
    body = (
      <>
        <p className="mb-1.5 font-pixel text-[11px] uppercase tracking-[0.14em] text-[#5b3df5]">✦ New</p>
        <Title>{intro ? "Pick your alert time" : "Reading every day?"}</Title>
        <Text>
          {intro
            ? `${formatHour(hour)} not working for you? Choose any hour, morning to night.`
            : "Get the top story as a notification, at a time that suits you."}
        </Text>
        <div className="flex items-center gap-3.5">
          <button type="button" onClick={() => setMode("pick")} className={btn}>
            {intro ? "Pick a time" : "Choose a time"}
          </button>
          <button type="button" onClick={() => setMode("closed")} className={link}>
            {intro ? `Keep ${formatHour(hour)}` : "Maybe later"}
          </button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <Title>{on ? `Alert on · ${formatHour(hour)}` : "When should we ping you?"}</Title>
        <Text>
          {on
            ? saved
              ? `Saved. You'll get it at ${formatHour(hour)}.`
              : "Tap another hour to change it."
            : "The day's top story, once a day."}
        </Text>
        <div role="radiogroup" aria-label="Alert time" className="flex flex-col gap-1.5 mb-3.5">
          {ROWS.map((r) => (
            <div key={r.label} className="grid grid-cols-[64px_repeat(6,minmax(0,1fr))] sm:grid-cols-[80px_repeat(6,minmax(0,1fr))] gap-1.5 items-center">
              <span className="text-[10px] sm:text-[11px] uppercase tracking-[0.08em] text-[#5c5470]">{r.label}</span>
              {r.hours.map((h) => {
                const sel = (on ? hour : pick) === h;
                return (
                  <button
                    key={h}
                    type="button"
                    role="radio"
                    aria-checked={sel}
                    aria-label={formatHour(h)}
                    onClick={() => {
                      if (on) {
                        void setHour(h);
                        setSaved(true);
                      } else setPick(h);
                    }}
                    className={`h-8 font-pixel text-[13px] border-2 transition-colors ${
                      sel
                        ? "bg-[color:var(--color-lime)] border-[#1a1340] font-bold text-[#1a1340]"
                        : "bg-[#fffdf7] border-[#cfc6b6] text-[#1a1340] hover:border-[#1a1340]"
                    }`}
                  >
                    {h % 12 === 0 ? 12 : h % 12}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-3.5">
          {on ? (
            <>
              <button type="button" onClick={() => setMode("closed")} className={btn}>
                Done
              </button>
              <button type="button" onClick={() => void turnOff()} className={`${link} text-[#b3261e]`}>
                Turn off
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  // Picked a time just now: the "Pick your alert time" intro is for older alerts only.
                  store("local")?.setItem(INTRO_KEY, "seen");
                  void turnOn(pick);
                }}
                disabled={state === "busy"}
                className={btn}
              >
                {state === "busy" ? "…" : `Turn on at ${formatHour(pick)}`}
              </button>
              <button type="button" onClick={() => setMode("closed")} className={link}>
                Not now
              </button>
            </>
          )}
        </div>
        <p className="mt-3 text-[11px] leading-snug text-[#5c5470]">
          Times are in {zoneName(timeZone())}.
        </p>
      </>
    );
  }

  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        onClick={() => {
          if (!open) markSeen();
          setSaved(false);
          setMode(open ? "closed" : "pick");
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={on ? `Daily alert on at ${formatHour(hour)}` : "Get a daily alert"}
        className={`inline-flex items-center gap-1.5 h-8 px-2 sm:px-2.5 font-label text-[14px] border-2 whitespace-nowrap transition-colors ${
          on
            ? "border-transparent opacity-80 hover:opacity-100"
            : "border-[color:var(--color-lime)] text-[color:var(--color-lime)] hover:bg-[color:var(--color-lime)] hover:text-[#1a1340]"
        }`}
      >
        <BellIcon size={14} />
        <span className="hidden sm:inline">{on ? `Alert · ${formatHour(hour)}` : "Daily alert"}</span>
        {on && <span aria-hidden className="w-[7px] h-[7px] bg-[color:var(--color-lime)]" />}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={on ? "Alert time" : "Daily alert"}
          className={`absolute right-0 top-full mt-3 z-50 ${mode === "pick" && state !== "blocked" ? "w-[400px]" : "w-[320px]"} max-w-[calc(100vw-24px)] [animation:slideUp_0.2s_ease]`}
        >
          <span
            aria-hidden
            className="absolute -top-[7px] right-5 w-3.5 h-3.5 rotate-45 bg-[#fffdf7] border-l-[3px] border-t-[3px] border-[#1a1340]"
          />
          <div className="bg-[#fffdf7] border-[3px] border-[#1a1340] shadow-[6px_6px_0_#1a1340] p-[18px] text-left">{body}</div>
        </div>
      )}
    </div>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return <p className="font-pixel font-bold text-[18px] leading-tight text-[#1a1340]">{children}</p>;
}

function Text({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 mb-3.5 text-[13px] leading-[1.55] text-[#5c5470]">{children}</p>;
}
