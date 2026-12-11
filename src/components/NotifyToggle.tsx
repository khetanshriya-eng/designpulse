"use client";

import { useEffect, useState } from "react";

/**
 * "Notify me at 6 am": turns the morning browser notification on or off for
 * this browser (src/lib/push.ts, public/sw.js, migration 0011).
 *
 * Renders nothing where web push can't work: no keys configured, browsers
 * without push, and iPhone Safari tabs (iOS only allows it for sites added to
 * the home screen). The service worker is registered on the first click, not
 * on page load, so readers who never use this get no worker at all.
 * Clarity events: push_on / push_off.
 */
type State = "hidden" | "off" | "busy" | "on" | "blocked";

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function supported(): boolean {
  if (!VAPID) return false;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
  const standalone = matchMedia("(display-mode: standalone)").matches;
  return !ios || standalone;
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

async function save(method: "POST" | "DELETE", sub: PushSubscription) {
  await fetch("/api/push", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(sub.toJSON()),
    keepalive: true,
  }).catch(() => {});
}

export function NotifyToggle({ className = "" }: { className?: string }) {
  const [state, setState] = useState<State>("hidden");

  useEffect(() => {
    if (!supported()) return;
    let live = true;
    (async () => {
      let next: State = Notification.permission === "denied" ? "blocked" : "off";
      const reg = await navigator.serviceWorker.getRegistration("/").catch(() => undefined);
      const sub = await reg?.pushManager.getSubscription().catch(() => null);
      if (sub && Notification.permission === "granted") {
        next = "on";
        void save("POST", sub); // refresh the stored copy (keys can rotate)
      }
      if (live) setState(next);
    })();
    return () => {
      live = false;
    };
  }, []);

  async function turnOn() {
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
      await save("POST", sub);
      track("push_on");
      setState("on");
    } catch {
      setState("off");
    }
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
    }
  }

  if (state === "hidden") return null;

  if (state === "blocked") {
    return (
      <p className={`font-label text-[11px] uppercase tracking-[0.08em] text-ink-subtle ${className}`}>
        Notifications are blocked for this site. Allow them in your browser settings to get the 6 am alert.
      </p>
    );
  }

  const on = state === "on";
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 ${className}`}>
      <button
        type="button"
        onClick={on ? turnOff : turnOn}
        disabled={state === "busy"}
        aria-pressed={on}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border-2 border-[color:var(--card-border)] bg-[color:var(--color-card)] text-ink shadow-[2px_2px_0_var(--card-shadow)] transition-all hover:-translate-x-px hover:-translate-y-px hover:shadow-[3px_3px_0_var(--card-shadow)] hover:text-accent focus-visible:text-accent active:translate-x-0 active:translate-y-0 disabled:opacity-60"
      >
        <BellIcon />
        <span className="font-pixel text-[11px] uppercase tracking-[0.06em]">
          {state === "busy" ? "…" : on ? "Alert on · Turn off" : "Notify me at 6 am"}
        </span>
      </button>
      <span className="font-label text-[11px] uppercase tracking-[0.08em] text-ink-subtle">
        {on ? "Today's top story, every morning" : "No email needed"}
      </span>
    </div>
  );
}

/** Pixel bell, same 16-grid style as ShareIcon. */
function BellIcon() {
  return (
    <svg width={13} height={13} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden>
      <path
        d="M7 1h2v2H7zM5 3h6v2H5zM4 5h2v5H4zM10 5h2v5h-2zM6 5h4v2H6zM3 10h10v2H3zM2 12h12v1H2zM6 14h4v2H6z"
        fill="currentColor"
      />
    </svg>
  );
}
