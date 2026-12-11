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
export type PushState = "hidden" | "off" | "busy" | "on" | "blocked";

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const CHANGED = "designator-push-changed";

function supported(): boolean {
  if (!VAPID) return false;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return false;
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
  return !ios || matchMedia("(display-mode: standalone)").matches;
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

async function current(): Promise<PushState> {
  if (!supported()) return "hidden";
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.getRegistration("/").catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  return sub && Notification.permission === "granted" ? "on" : "off";
}

export function usePush() {
  const [state, setState] = useState<PushState>("hidden");

  useEffect(() => {
    let live = true;
    const sync = () => current().then((s) => live && setState(s));
    sync();
    // Keep every copy on the page in step (switch + after-reading prompt).
    window.addEventListener(CHANGED, sync);
    return () => {
      live = false;
      window.removeEventListener(CHANGED, sync);
    };
  }, []);

  const changed = () => window.dispatchEvent(new Event(CHANGED));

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

  return { state, turnOn, turnOff };
}

/** Pixel bell, same 16-grid style as ShareIcon. */
export function BellIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden>
      <path
        d="M7 1h2v2H7zM5 3h6v2H5zM4 5h2v5H4zM10 5h2v5h-2zM6 5h4v2H6zM3 10h10v2H3zM2 12h12v1H2zM6 14h4v2H6z"
        fill="currentColor"
      />
    </svg>
  );
}
