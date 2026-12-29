"use client";

import { SamePageLink } from "./SamePageLink";
import { usePathname } from "next/navigation";
import { CATEGORY_META, type SourceCategory } from "@/data/sources";

type Props = {
  categories: SourceCategory[];
  storyCount: number;
};

/**
 * Category nav row. Client component because it reads `usePathname()` to
 * highlight the active tab — server components can't access the request
 * path without a workaround.
 *
 * Active styling: `aria-current="page"` for assistive tech plus a stronger
 * `text-ink` color + a 2px underline using the brand accent. Matches the
 * Today link when the user is at `/`.
 */
export function CategoryNav({ categories, storyCount }: Props) {
  const pathname = usePathname();

  function isActive(href: string): boolean {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <nav
      aria-label="Categories"
      // overflow-x-auto enables horizontal scroll for the tab strip on mobile.
      // overflow-y-hidden is explicit: without it browsers compute overflow-y
      // to auto (because overflow-x is auto), which makes the nav its own
      // vertical scroll container — combined with the active tab's
      // border-b-2 spilling 1px below the parent's h-10, mobile users see a
      // vertical scrollbar inside the nav and the page jitters diagonally
      // while swiping. Bug report 2026-05-29.
      // touch-action: pan-x tells mobile browsers any swipe on the nav is
      // horizontal-only; vertical swipes pass through to the page scroll.
      className="bg-paper border-b border-rule overflow-x-auto overflow-y-hidden [touch-action:pan-x]"
    >
      <div className="site-container flex items-center justify-between h-10 gap-6">
        {/* No gaps between tabs: each link carries its own side padding so the
            whole strip is clickable (clicks between tabs were dead). The
            negative margin keeps "Today" aligned with the page edge. */}
        <ul className="flex items-center -ml-2.5 sm:-ml-3.5 text-[13px] whitespace-nowrap">
          <li>
            <NavLink href="/" active={isActive("/")} label="Today" emphasis />
          </li>
          <li>
            <NavLink href="/shorts" active={isActive("/shorts")} label="Shorts" />
          </li>
          {categories.map((slug) => {
            const href = `/category/${slug}`;
            return (
              <li key={slug}>
                <NavLink
                  href={href}
                  active={isActive(href)}
                  label={CATEGORY_META[slug].label}
                />
              </li>
            );
          })}
        </ul>
        {storyCount > 0 && (
          <span className="hidden md:inline-block text-[11px] uppercase tracking-[0.16em] text-ink-subtle whitespace-nowrap font-mono">
            {storyCount} stories curated
          </span>
        )}
      </div>
    </nav>
  );
}

function NavLink({
  href,
  active,
  label,
  emphasis = false,
}: {
  href: string;
  active: boolean;
  label: string;
  emphasis?: boolean;
}) {
  // The inactive baseline depends on whether this is the "Today" tab
  // (heavier ink) or a category tab (muted). Active state always promotes
  // to full ink + underline.
  const baseColor = emphasis ? "text-ink" : "text-ink-muted";
  const activeClasses = active ? "border-accent" : "border-transparent";
  return (
    <SamePageLink
      href={href}
      aria-current={active ? "page" : undefined}
      className={`font-label inline-flex h-10 px-2.5 sm:px-3.5 transition-colors ${active ? "text-ink font-semibold -mb-px" : `${baseColor} hover:text-ink`}`}
    >
      {/* Underline sits on the label, not the padded hit area. */}
      <span className={`inline-flex items-center h-full border-b-2 ${activeClasses}`}>
        {label}
        {active && (
          <span
            className="nav-cursor ml-1 -mr-1"
            style={{ color: "var(--color-accent)" }}
            aria-hidden
          >
            ▮
          </span>
        )}
      </span>
    </SamePageLink>
  );
}
