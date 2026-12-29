"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { Short } from "@/data/shorts";
import { ShortCover } from "./ShortCover";
import { ShortsLightbox } from "./ShortsLightbox";
import { StoryShare } from "./StoryShare";

export type ShortItem = Short & { when: string; isNew: boolean };

/**
 * Covers that open the video in a lightbox. `row`: small covers in one line
 * (homepage). `grid`: cards like the category pages (/shorts).
 *
 * Opening adds a history entry, so the phone's Back button closes the video
 * instead of leaving the page.
 */
export function ShortsGallery({
  items,
  layout,
  limit,
  initialSlug,
}: {
  items: ShortItem[];
  layout: "row" | "grid";
  /** Covers shown; the player still moves through all of them. */
  limit?: number;
  /** /shorts/<slug>: that video is open when the page loads. */
  initialSlug?: string;
}) {
  const start = items.findIndex((s) => s.slug === initialSlug);
  const [index, setIndex] = useState<number | null>(start >= 0 ? start : null);
  // The first video of a shared link waits for a tap: browsers block sound
  // that starts by itself.
  const [autoplay, setAutoplay] = useState(false);

  const show = useCallback(
    (i: number) => {
      setAutoplay(true);
      setIndex(i);
      track(items[i].slug);
    },
    [items]
  );

  function open(i: number) {
    window.history.pushState({ short: true }, "");
    show(i);
  }

  const close = useCallback(() => {
    if (window.history.state?.short) {
      window.history.back(); // popstate below closes it
      return;
    }
    setIndex(null);
    // Arrived on a shared link: the page underneath is the Shorts page.
    if (window.location.pathname !== "/shorts" && window.location.pathname.startsWith("/shorts/")) {
      window.history.replaceState(null, "", "/shorts");
    }
  }, []);

  useEffect(() => {
    const onPop = () => setIndex(null);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  return (
    <>
      {layout === "row" ? (
        // Six on wide screens: two covers are exactly as wide as one story card in
        // the three-column grid below. Narrower: scrolls sideways. The padding keeps
        // the hard shadows and the hover lift inside the scroll box.
        <ul data-side-scroll className="flex gap-3 sm:gap-4 xl:grid xl:grid-cols-6 xl:gap-7 overflow-x-auto xl:overflow-visible snap-x scroll-px-4 -mx-4 px-4 sm:scroll-px-6 sm:-mx-6 sm:px-6 xl:mx-0 xl:px-0 pt-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {items.slice(0, limit).map((s, i) => (
            <li key={s.slug} className="w-[132px] sm:w-[156px] xl:w-auto flex-shrink-0 snap-start">
              <OpenButton short={s} onOpen={() => open(i)} className="surface-card block w-full text-left">
                <ShortCover short={s} isNew={s.isNew} sizes="(min-width: 1280px) 182px, (min-width: 640px) 156px, 132px" />
              </OpenButton>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="boot grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 sm:gap-x-5 xl:gap-x-7 gap-y-7 xl:gap-y-9">
          {items.slice(0, limit).map((s, i) => (
            <li key={s.slug} className="group surface-card relative flex flex-col h-full">
              <OpenButton
                short={s}
                onOpen={() => open(i)}
                className="block w-full text-left border-b-[3px] border-[color:var(--card-border)] after:absolute after:inset-0 after:z-[1] after:content-['']"
              >
                <ShortCover short={s} isNew={s.isNew} sizes="(min-width: 1024px) 182px, (min-width: 768px) 25vw, (min-width: 640px) 33vw, 50vw" />
              </OpenButton>
              <div className="@container p-3 flex flex-col gap-2 flex-1">
                <h2 className="font-title text-[14px] lg:text-[13px] leading-[1.4] text-ink group-hover:text-accent transition-colors">
                  {s.title}
                </h2>
                <div className="mt-auto pt-1 flex items-center justify-between gap-2">
                  <span className="text-[12px] text-ink-subtle">{s.when}</span>
                  <StoryShare title={s.title} id={s.slug} path={`/shorts/${s.slug}`} event="short_share" />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {index !== null && (
        <ShortsLightbox items={items} index={index} autoplay={autoplay} onShow={show} onClose={close} />
      )}
    </>
  );
}

function OpenButton({
  short,
  onOpen,
  className,
  children,
}: {
  short: Short;
  onOpen: () => void;
  className: string;
  children: ReactNode;
}) {
  return (
    <button type="button" onClick={onOpen} aria-label={`Watch: ${short.title}`} className={`cursor-pointer ${className}`}>
      {children}
    </button>
  );
}

function track(slug: string) {
  try {
    const w = window as unknown as { clarity?: (...a: unknown[]) => void };
    w.clarity?.("event", "short_open");
    w.clarity?.("set", "short", slug);
  } catch {
    /* analytics off (internal switch) */
  }
}
