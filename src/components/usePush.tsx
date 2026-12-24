"use client";

import { useEffect, useState } from "react";

/**
 * Morning browser notification for this browser (src/lib/push.ts, public/sw.js,
 * migration 0011). Shared by the delivery switch in both signup boxes and the
 * "after reading" prompt.
 *
 * state "hidden" where web push can't work: no keys configured, browsers
 * without push, and iPhone Safari tabs (iOS allows it only for home-screen
 * apps). The service worker is registered on the first turn-on, not on page
 * load. Clarity events: push_on / push_off.
 */
/**
 * "ios": an iPhone/iPad Safari tab. iOS only allows web push from a site added
 * to the Home Screen (16.4+), so the header shows install steps instead
 * (canvas option 7A, 2026-12-24).
 */
export type PushState = "hidden" | "ios" | "off" | "busy" | "on" | "blocked";

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const CHANGED = "designator-push-changed";
const HOUR_KEY = "designator-alert-hour";
/** Opens the header alert menu on the time picker (signup nudge, caught-up popup). */
export const OPEN_ALERT = "designator-open-alert";
export const DEFAULT_HOUR = 9;

/** 9 -> "9 am", 12 -> "12 pm", 18 -> "6 pm". */
export function formatHour(h: number): string {
  const n = h % 12 === 0 ? 12 : h % 12;
  return `${n} ${h < 12 ? "am" : "pm"}`;
}

/** The browser's time zone, e.g. "Asia/Kolkata". */
export function timeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
  } catch {
    return "Asia/Kolkata";
  }
}

function storedHour(): number {
  try {
    const n = Number(localStorage.getItem(HOUR_KEY));
    return Number.isInteger(n) && n >= 0 && n <= 23 && localStorage.getItem(HOUR_KEY) !== null ? n : DEFAULT_HOUR;
  } catch {
    return DEFAULT_HOUR;
  }
}

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
}

/** Running as the installed Home Screen app. */
export function isStandalone(): boolean {
  try {
    return (
      matchMedia("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

function supported(): boolean {
  if (!VAPID) return false;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return false;
  return !isIos() || isStandalone();
}

function toKey(base64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function track(name: string) {
  try {
    (window as unknown as { clarity?: (...a: unknown[]) => void }).clarity?.("event", name);
  } catch {
    /* analytics off */
  }
}

async function save(method: "POST" | "DELETE", sub: PushSubscription, hour?: number) {
  const body = method === "POST" ? { ...sub.toJSON(), hour, tz: timeZone() } : sub.toJSON();
  await fetch("/api/push", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {});
}

async function current(): Promise<PushState> {
  // iPhone Safari tab (not the installed app): offer the install steps.
  if (!supported()) return VAPID && isIos() && !isStandalone() ? "ios" : "hidden";
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.getRegistration("/").catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  return sub && Notification.permission === "granted" ? "on" : "off";
}

export function usePush() {
  const [state, setState] = useState<PushState>("hidden");
  const [hour, setHourState] = useState<number>(DEFAULT_HOUR);

  useEffect(() => {
    let live = true;
    const sync = () => {
      setHourState(storedHour());
      current().then((s) => live && setState(s));
    };
    sync();
    // Keep every copy on the page in step (switch + after-reading prompt).
    window.addEventListener(CHANGED, sync);
    return () => {
      live = false;
      window.removeEventListener(CHANGED, sync);
    };
  }, []);

  const changed = () => window.dispatchEvent(new Event(CHANGED));

  function remember(h: number) {
    try {
      localStorage.setItem(HOUR_KEY, String(h));
    } catch {
      /* fine: the server has it */
    }
    setHourState(h);
  }

  /** Turn the alert on at hour h (local time, 0-23). */
  async function turnOn(h: number = hour) {
    setState("busy");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(VAPID) }));
      await save("POST", sub, h);
      remember(h);
      track("push_on");
      setState("on");
    } catch {
      setState("off");
    }
    changed();
  }

  async function turnOff() {
    setState("busy");
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await save("DELETE", sub);
        await sub.unsubscribe();
      }
      track("push_off");
    } finally {
      setState("off");
      changed();
    }
  }

  /** Change the time of an alert that's already on. */
  async function setHour(h: number) {
    remember(h);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) await save("POST", sub, h);
      track("push_time");
    } finally {
      changed();
    }
  }

  return { state, hour, turnOn, turnOff, setHour };
}

/** Pixel bell, same 16-grid style as ShareIcon. */
export function BellIcon({ size = 13, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden>
      <path
        d="M7 1h2v2H7zM5 3h6v2H5zM4 5h2v5H4zM10 5h2v5h-2zM6 5h4v2H6zM3 10h10v2H3zM2 12h12v1H2zM6 14h4v2H6z"
        fill="currentColor"
      />
    </svg>
  );
}
