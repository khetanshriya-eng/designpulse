"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useModalA11y } from "@/lib/use-modal-a11y";
import { usePush, BellIcon, formatHour, timeZone, isStandalone, OPEN_ALERT } from "./usePush";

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
 * iPhone (canvas option 7A, 2026-12-24): in a Safari tab iOS can't do web
 * push, so the bell opens a bottom sheet with the Add to Home Screen steps
 * (same 30 s tip, "Get it on your phone"). The first time Designator opens
 * from the Home Screen, the hour grid opens on its own ("You're set up").
 *
 * Hidden where web push can't work at all (old browsers, no keys).
 */
const ACTIVE_KEY = "designator-active-ms";
const TIP_KEY = "designator-alert-tip-until";
const INTRO_KEY = "designator-alert-time-intro";
const INSTALLED_KEY = "designator-installed-intro";
const TIP_AFTER_MS = 30_000;
const SNOOZE_MS = 14 * 24 * 3600_000;

type Mode = "closed" | "pick" | "tip" | "intro" | "installed";

const ROWS: { label: string; hours: number[] }[] = [
  { label: "Morning", hours: [6, 7, 8, 9, 10, 11] },
  { label: "Afternoon", hours: [12, 13, 14, 15, 16, 17] },
  { label: "Evening", hours: [18, 19, 20, 21, 22, 23] },
];

/** Phones get bottom sheets; the header dropdown overflowed narrow screens (2026-12-24). */
const PHONE_QUERY = "(max-width: 639px)";
/** Matches .sheet-out in globals.css. */
const SHEET_OUT_MS = 220;
function subscribePhone(cb: () => void) {
  const m = window.matchMedia(PHONE_QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
const phoneSnapshot = () => window.matchMedia(PHONE_QUERY).matches;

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
  const [steps, setSteps] = useState(false); // iPhone install sheet
  const [stepsOut, setStepsOut] = useState(false); // install sheet sliding down
  // Phone sheets slide down on close: keep the last menu on screen for 220 ms.
  const [exitMode, setExitMode] = useState<Mode>("closed");
  const [prevMode, setPrevMode] = useState<Mode>(mode);
  const phone = useSyncExternalStore(subscribePhone, phoneSnapshot, () => false);
  const iosTab = useRef(false);
  useEffect(() => {
    iosTab.current = state === "ios";
  }, [state]);
  const wrap = useRef<HTMLDivElement>(null);
  // Opening the menu by hand counts as seeing the tip: no coachmark after.
  const seen = useRef(false);

  // Tip for readers without the alert: 30 s of visible reading in this tab.
  useEffect(() => {
    if (state !== "off" && state !== "ios") return;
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

  // First open from the iPhone Home Screen: straight to the hour grid.
  useEffect(() => {
    if (state !== "off" || !isStandalone() || store("local")?.getItem(INSTALLED_KEY)) return;
    const id = window.setTimeout(() => {
      store("local")?.setItem(INSTALLED_KEY, "seen");
      seen.current = true;
      track("push_installed_open");
      setMode((m) => (m === "closed" ? "installed" : m));
    }, 1200);
    return () => window.clearTimeout(id);
  }, [state]);

  // Other surfaces open the hour grid.
  useEffect(() => {
    const open = () => {
      seen.current = true;
      setSaved(false);
      // On an iPhone tab the hour grid can't work yet: show the install steps.
      if (iosTab.current) setSteps(true);
      else setMode("pick");
    };
    window.addEventListener(OPEN_ALERT, open);
    return () => window.removeEventListener(OPEN_ALERT, open);
  }, []);

  // Close on Escape or a click outside.
  useEffect(() => {
    if (mode === "closed") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMode("closed");
    const onDown = (e: PointerEvent) => {
      // Phones: the sheet's backdrop closes it (the sheet lives outside wrap).
      if (phone) return;
      if (wrap.current && !wrap.current.contains(e.target as Node)) setMode("closed");
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [mode, phone]);

  if (mode !== prevMode) {
    setPrevMode(mode);
    setExitMode(mode === "closed" ? prevMode : "closed");
  }
  useEffect(() => {
    if (exitMode === "closed") return;
    const t = window.setTimeout(() => setExitMode("closed"), SHEET_OUT_MS);
    return () => window.clearTimeout(t);
  }, [exitMode]);
  if (state === "hidden") return null;
  const on = state === "on";
  const ios = state === "ios";
  const open = mode !== "closed";
  const viewMode = open ? mode : exitMode;
  const closeSteps = () => {
    setSteps(false);
    setStepsOut(true);
    window.setTimeout(() => setStepsOut(false), SHEET_OUT_MS);
  };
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
  } else if (viewMode === "tip" || viewMode === "intro") {
    const intro = viewMode === "intro";
    body = (
      <>
        <p className="mb-1.5 font-pixel text-[11px] uppercase tracking-[0.14em] text-[#5b3df5]">✦ New</p>
        <Title>{intro ? "Pick your alert time" : ios ? "Get it on your phone" : "Reading every day?"}</Title>
        <Text>
          {intro
            ? `${formatHour(hour)} not working for you? Choose any hour, morning to night.`
            : ios
              ? "A daily alert with the top story, at the hour you pick."
              : "Get the top story as a notification, at a time that suits you."}
        </Text>
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => {
              if (ios) {
                setMode("closed");
                setSteps(true);
              } else setMode("pick");
            }}
            className={btn}
          >
            {intro ? "Pick a time" : ios ? "Show me how" : "Choose a time"}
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
        <Title>{on ? `Alert on · ${formatHour(hour)}` : viewMode === "installed" ? "You're set up" : "When should we ping you?"}</Title>
        <Text>
          {viewMode === "installed" && !on
            ? "Pick the hour for your daily alert."
            : on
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
          if (ios) {
            setMode("closed");
            setSteps(true);
            return;
          }
          setMode(open ? "closed" : "pick");
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={on ? `Daily alert on at ${formatHour(hour)}` : "Get a daily alert"}
        className={`relative inline-flex items-center gap-1.5 h-8 px-2 sm:px-2.5 font-label text-[14px] border-2 whitespace-nowrap transition-colors ${
          on
            ? "border-transparent sm:opacity-80 hover:opacity-100"
            : "border-[color:var(--color-lime)] text-[color:var(--color-lime)] hover:bg-[color:var(--color-lime)] hover:text-[#1a1340]"
        }`}
      >
        <BellIcon size={20} className="sm:w-[14px] sm:h-[14px]" />
        <span className="hidden sm:inline">{on ? `Alert · ${formatHour(hour)}` : "Daily alert"}</span>
        {on && (
          // Phones: a badge on the bell's corner. Wider screens: after the label.
          <span
            aria-hidden
            className="absolute top-[4px] right-[6px] sm:static w-[7px] h-[7px] bg-[color:var(--color-lime)] shadow-[0_0_0_2px_var(--nav-bg)] sm:shadow-none"
          />
        )}
      </button>

      {open && !phone && (
        <div
          role="dialog"
          aria-label={on ? "Alert time" : "Daily alert"}
          className={`absolute right-0 top-full mt-3 z-50 ${(mode === "pick" || mode === "installed") && state !== "blocked" ? "w-[400px]" : "w-[320px]"} max-w-[calc(100vw-24px)] [animation:slideUp_0.2s_ease]`}
        >
          <span
            aria-hidden
            className="absolute -top-[7px] right-5 w-3.5 h-3.5 rotate-45 bg-[#fffdf7] border-l-[3px] border-t-[3px] border-[#1a1340]"
          />
          <div className="bg-[#fffdf7] border-[3px] border-[#1a1340] shadow-[6px_6px_0_#1a1340] p-[18px] text-left">{body}</div>
        </div>
      )}
      {(open || exitMode !== "closed") &&
        phone &&
        createPortal(
          <PhoneSheet label={on ? "Alert time" : "Daily alert"} leaving={!open} onClose={() => setMode("closed")}>
            {body}
          </PhoneSheet>,
          document.body
        )}
      {(steps || stepsOut) && createPortal(<IosSteps leaving={!steps} onClose={closeSteps} />, document.body)}
    </div>
  );
}

const SHARE_ICON = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2f7cf6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 3v12" />
    <path d="M8 7l4-4 4 4" />
    <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
  </svg>
);
const ADD_ICON = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1a1340" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <rect x="3" y="3" width="18" height="18" rx="4" />
    <path d="M12 8v8M8 12h8" />
  </svg>
);

/** The alert menu as a bottom sheet on phones (same look as IosSteps). */
function PhoneSheet({
  label,
  leaving,
  onClose,
  children,
}: {
  label: string;
  leaving: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useModalA11y(!leaving, panel, onClose);
  return (
    <div className={`fixed inset-0 z-[120] ${leaving ? "pointer-events-none" : ""}`}>
      <div className={`absolute inset-0 bg-[rgba(26,19,64,0.45)] ${leaving ? "scrim-out" : "scrim-in"}`} onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`absolute inset-x-0 bottom-0 bg-[#fffdf7] text-[#1a1340] border-t-[3px] border-[#1a1340] px-5 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))] text-left ${leaving ? "sheet-out" : "sheet-in"}`}
      >
        <div aria-hidden className="mx-auto mb-3 h-1 w-10 bg-[#cfc6b6]" />
        {children}
      </div>
    </div>
  );
}

/** iPhone: how to add Designator to the Home Screen to get the alert. */
function IosSteps({ leaving, onClose }: { leaving: boolean; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  useModalA11y(!leaving, panel, onClose);
  useEffect(() => track("push_ios_steps"), []);
  const steps: { text: React.ReactNode; icon?: React.ReactNode }[] = [
    { text: <>Tap <b>Share</b> in Safari&apos;s toolbar</>, icon: SHARE_ICON },
    { text: <>Choose <b>Add to Home Screen</b>, then <b>Add</b></>, icon: ADD_ICON },
    { text: <>Open <b>Designator</b> from your Home Screen and pick your hour</> },
  ];
  return (
    <div className={`fixed inset-0 z-[120] ${leaving ? "pointer-events-none" : ""}`}>
      <div className={`absolute inset-0 bg-[rgba(26,19,64,0.45)] ${leaving ? "scrim-out" : "scrim-in"}`} onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ios-steps-title"
        className={`absolute inset-x-0 bottom-0 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[480px] sm:border-x-[3px] bg-[#fffdf7] text-[#1a1340] border-t-[3px] border-[#1a1340] px-5 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))] ${leaving ? "sheet-out" : "sheet-in"}`}
      >
        <div aria-hidden className="mx-auto mb-3 h-1 w-10 bg-[#cfc6b6]" />
        <p id="ios-steps-title" className="font-pixel font-bold text-[19px] leading-tight">
          Alerts on your iPhone
        </p>
        <p className="mt-1.5 mb-2 text-[13px] leading-[1.5] text-[#5c5470]">
          iPhones only allow alerts from apps on the Home Screen. It takes 20 seconds.
        </p>
        <ol>
          {steps.map((s, i) => (
            <li key={i} className="flex items-center gap-3 py-2.5 border-b border-dashed border-[#cfc6b6]">
              <span className="w-7 h-7 shrink-0 inline-flex items-center justify-center bg-[color:var(--color-lime)] border-2 border-[#1a1340] font-pixel font-bold text-[14px]">
                {i + 1}
              </span>
              <span className="flex-1 text-[13px] leading-snug">{s.text}</span>
              {s.icon}
            </li>
          ))}
        </ol>
        <div className="mt-4 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 font-pixel font-bold text-[14px] text-[#1a1340] bg-[color:var(--color-lime)] border-[3px] border-[#1a1340] shadow-[3px_3px_0_#1a1340]"
          >
            Got it
          </button>
          <button type="button" onClick={onClose} className="text-[13px] text-[#5c5470] underline underline-offset-2">
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return <p className="font-pixel font-bold text-[18px] leading-tight text-[#1a1340]">{children}</p>;
}

function Text({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 mb-3.5 text-[13px] leading-[1.55] text-[#5c5470]">{children}</p>;
}
