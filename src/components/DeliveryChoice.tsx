"use client";

import type { ReactNode } from "react";
import { usePush, BellIcon } from "./usePush";

/**
 * "Get it at 6 am, by Email | Browser" (option A, 2026-12-11). Sits on both
 * signup boxes (SiteIntro, NewsletterCTA). Email shows the box's own form
 * (children); Browser swaps it for one button that turns on the morning
 * notification, no email asked. Where push can't work (iPhone tabs, old
 * browsers) the switch disappears and only the email form shows.
 */
export function DeliveryChoice({
  mode,
  onMode,
  align = "start",
  children,
}: {
  mode: "email" | "push";
  onMode: (m: "email" | "push") => void;
  align?: "start" | "center";
  children: ReactNode;
}) {
  const { state, turnOn, turnOff } = usePush();
  if (state === "hidden") return <>{children}</>;

  const tab = (m: "email" | "push", label: string, icon: ReactNode) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === m}
      onClick={() => onMode(m)}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-pixel text-[11px] uppercase tracking-[0.06em] border-2 transition-colors ${
        mode === m
          ? "border-[color:var(--card-border)] bg-[color:var(--color-card)] text-ink shadow-[2px_2px_0_var(--card-shadow)]"
          : "border-transparent text-ink-subtle hover:text-accent"
      }`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className={`w-full flex flex-col gap-3 ${align === "center" ? "items-center" : "items-start"}`}>
      <div role="tablist" aria-label="How to get it" className="flex items-center gap-1">
        {tab("email", "Email", <MailIcon />)}
        {tab("push", "Browser alert", <BellIcon size={12} />)}
      </div>

      <div className="w-full">
        {mode === "email" ? (
          children
        ) : state === "on" ? (
          <div role="status" className={align === "center" ? "text-center" : ""}>
            <p className="font-label text-[14px] font-bold leading-snug text-accent">
              ✦ Alert on. Tomorrow&apos;s top story lands at 6 am.
            </p>
            <button
              type="button"
              onClick={turnOff}
              className="mt-1.5 text-[13px] leading-normal text-ink-muted underline underline-offset-2 hover:text-accent"
            >
              Turn it off
            </button>
          </div>
        ) : state === "blocked" ? (
          <p className={`text-[13px] leading-normal text-ink-muted ${align === "center" ? "text-center" : ""}`}>
            Notifications are blocked for this site. Allow them in your browser settings, then try again.
          </p>
        ) : (
          <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:items-stretch">
            <p className="flex h-12 w-full sm:flex-1 items-center px-3.5 text-left text-[14px] leading-none whitespace-nowrap overflow-hidden text-ink-muted border-[3px] border-dashed border-[color:var(--card-border)]">
              One 6 am notification. No email.
            </p>
            <button
              type="button"
              onClick={turnOn}
              disabled={state === "busy"}
              className="h-12 shrink-0 px-[22px] font-pixel font-bold text-[15px] text-[#1a1340] bg-[color:var(--color-lime)] border-[3px] border-[color:var(--card-border)] shadow-[4px_4px_0_var(--card-shadow)] transition-transform hover:-translate-y-0.5 disabled:opacity-60"
            >
              {state === "busy" ? "…" : "Turn on alert"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function MailIcon() {
  return (
    <svg width={12} height={12} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden>
      <path d="M1 3h14v2H1zM1 5h2v8H1zM13 5h2v8h-2zM1 11h14v2H1zM3 5h2v2H3zM11 5h2v2h-2zM5 7h2v2H5zM9 7h2v2H9zM7 8h2v2H7z" fill="currentColor" />
    </svg>
  );
}
