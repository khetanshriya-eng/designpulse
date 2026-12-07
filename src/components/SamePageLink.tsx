"use client";

import Link from "next/link";
import type { ComponentProps, MouseEvent } from "react";

/**
 * A Link that scrolls back to the top when it points at the page you're
 * already on. Clicking the logo on the homepage, or the active category tab,
 * did nothing before (Clarity dead clicks, Dec 2026).
 */
export function SamePageLink({ onClick, ...props }: ComponentProps<typeof Link>) {
  function handle(e: MouseEvent<HTMLAnchorElement>) {
    onClick?.(e);
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    const href = typeof props.href === "string" ? props.href : props.href.pathname ?? "";
    if (href !== window.location.pathname) return;
    e.preventDefault();
    const behavior: ScrollBehavior = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth";
    // Touch devices scroll #app-scroll; desktop scrolls the window.
    document.getElementById("app-scroll")?.scrollTo({ top: 0, behavior });
    window.scrollTo({ top: 0, behavior });
  }
  return <Link {...props} onClick={handle} />;
}
