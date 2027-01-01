"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useModalA11y } from "@/lib/use-modal-a11y";
import { shortCover, YOUTUBE_SUBSCRIBE } from "@/data/shorts";
import type { ShortItem } from "./ShortsGallery";
import { StoryShare } from "./StoryShare";

const noop = () => () => {};
const ARROW_LEFT = <path d="M8 2h2v2H8zM6 4h2v2H6zM4 6h2v2H4zM6 8h2v2H6zM8 10h2v2H8z" />;
const ARROW_RIGHT = <path d="M4 2h2v2H4zM6 4h2v2H6zM8 6h2v2H8zM6 8h2v2H6zM4 10h2v2H4z" />;

/**
 * A Short in a lightbox: the page stays dimmed behind it, arrows move between
 * videos, and ✕, Escape, a click outside or Back closes it. On a phone it
 * fills the screen. YouTube is only contacted once this is open.
 */
export function ShortsLightbox({
  items,
  index,
  autoplay,
  onShow,
  onClose,
}: {
  items: ShortItem[];
  index: number;
  autoplay: boolean;
  onShow: (i: number) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const short = items[index];
  const prev = (index + items.length - 1) % items.length;
  const next = (index + 1) % items.length;

  useModalA11y(mounted, panel, onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") onShow(prev);
      if (e.key === "ArrowRight") onShow(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onShow, prev, next]);

  // The page behind stays put. The gutter keeps it from shifting sideways
  // when the scrollbar goes.
  useEffect(() => {
    const root = document.documentElement;
    const { overflow, paddingRight } = root.style;
    const gap = window.innerWidth - root.clientWidth;
    root.style.overflow = "hidden";
    if (gap > 0) root.style.paddingRight = `${gap}px`;
    return () => {
      root.style.overflow = overflow;
      root.style.paddingRight = paddingRight;
    };
  }, []);

  if (!mounted) return null;

  return createPortal(
    <div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-label={short.title}
      className="fixed inset-0 z-[90] text-[#f5f0e8] scrim-in"
    >
      <div
        className="absolute inset-0 bg-[#120c30] player-wide:bg-[rgba(10,6,30,0.95)]"
        onClick={onClose}
        aria-hidden
      />

      <div className="relative h-full flex flex-col player-wide:flex-row items-center player-wide:justify-center gap-3 player-wide:gap-5 px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-[calc(env(safe-area-inset-bottom)+14px)] player-wide:p-6 pointer-events-none [&>*]:pointer-events-auto">
        {/* Phone: count and close above the video. Wide: close top right. */}
        <div className="w-full flex items-center justify-between player-wide:w-auto player-wide:absolute player-wide:right-6 player-wide:top-6">
          <span className="player-wide:hidden font-pixel text-[14px] text-lime">
            {index + 1} of {items.length}
          </span>
          <PixelButton label="Close" onClick={onClose}>
            <path d="M2 2h2v2H2zM4 4h2v2H4zM6 6h2v2H6zM8 8h2v2H8zM10 10h2v2h-2zM10 2h2v2h-2zM8 4h2v2H8zM4 8h2v2H4zM2 10h2v2H2z" />
          </PixelButton>
        </div>

        <PixelButton label="Previous video" onClick={() => onShow(prev)} className="hidden player-wide:grid">
          {ARROW_LEFT}
        </PixelButton>

        {/* As tall as the room allows, never wider than the screen. The two
            arrows are the same width, so it sits exactly in the middle. */}
        <div
          className="relative flex-shrink-0 aspect-[9/16] w-[min(100%,calc((100dvh-196px-env(safe-area-inset-top)-env(safe-area-inset-bottom))*9/16))] player-wide:w-[min(440px,calc((100dvh-72px)*9/16))] border-[3px] border-lime bg-black max-w-full bg-cover bg-center"
          style={{ backgroundImage: `url(${shortCover(short).large})` }}
        >
          <iframe
            key={short.youtubeId}
            src={`https://www.youtube-nocookie.com/embed/${short.youtubeId}?playsinline=1&rel=0${autoplay ? "&autoplay=1" : ""}`}
            title={short.title}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            className="absolute inset-0 w-full h-full"
          />
        </div>

        {/* Wide: the text hangs off the next arrow, right beside the video
            (14A). Short screens drop the note, then the count. */}
        <div className="hidden player-wide:block relative flex-shrink-0">
          <PixelButton label="Next video" onClick={() => onShow(next)}>
            {ARROW_RIGHT}
          </PixelButton>
          <div className="absolute left-0 top-full mt-5 w-[min(300px,calc(50vw-260px))] min-w-[230px] flex flex-col items-start gap-3">
            <span className="text-[12px] leading-none text-[#c9c0ff] [@media(max-height:500px)]:hidden">
              {index + 1} of {items.length}
            </span>
            <p className="font-heading text-[2rem] leading-[1.05] [@media(max-height:500px)]:text-[1.5rem]">{short.title}</p>
            <p className="text-[13px] leading-relaxed text-[#d9d3ee] [@media(max-height:660px)]:hidden">{short.note}</p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <Subscribe />
              <ShareShort short={short} />
            </div>
          </div>
        </div>

        {/* Phone and upright tablet: below the video. */}
        <div className="w-full max-w-[420px] flex items-center gap-2 player-wide:hidden max-[359px]:[&_button>span]:hidden">
          <ShareShort short={short} />
          <Subscribe />
          <div className="ml-auto flex gap-2">
            <PixelButton label="Previous video" onClick={() => onShow(prev)}>
              {ARROW_LEFT}
            </PixelButton>
            <PixelButton label="Next video" onClick={() => onShow(next)}>
              {ARROW_RIGHT}
            </PixelButton>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

function Subscribe() {
  return (
    <a
      href={YOUTUBE_SUBSCRIBE}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center h-11 px-3.5 bg-lime text-[#1a1340] font-pixel font-bold text-[14px] whitespace-nowrap transition-transform hover:-translate-y-px"
    >
      <span className="xl:hidden">Subscribe</span>
      <span className="hidden xl:inline">Subscribe on YouTube</span>
    </a>
  );
}

function ShareShort({ short }: { short: ShortItem }) {
  return (
    <StoryShare
      title={short.title}
      id={short.slug}
      path={`/shorts/${short.slug}`}
      event="short_share"
      className="h-11 px-3.5 !text-[#1a1340] !bg-[#fffdf7] !border-[#fffdf7] !shadow-none"
    />
  );
}

function PixelButton({
  label,
  onClick,
  className = "grid",
  children,
}: {
  label: string;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`${className} place-items-center flex-shrink-0 w-11 h-11 lg:w-12 lg:h-12 bg-[#fffdf7] text-[#1a1340] border-[3px] border-[#1a1340] cursor-pointer hover:bg-lime transition-colors`}
    >
      <svg width="20" height="20" viewBox="0 0 14 14" shapeRendering="crispEdges" fill="currentColor" aria-hidden>
        {children}
      </svg>
    </button>
  );
}
