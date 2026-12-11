"use client";

import { useState } from "react";
import type { Article } from "@/data/articles";
import { CATEGORY_META, MOSAIC_SOURCE_SLUGS } from "@/data/sources";
import { PixelMosaic } from "./PixelMosaic";

type Aspect = "video" | "square" | "wide" | "portrait";
type Size = "sm" | "md" | "lg";

type Props = {
  article: Article;
  aspect?: Aspect;
  size?: Size;
  className?: string;
  /**
   * When true, the image fills the parent container instead of holding an
   * aspect ratio. Use for the hero card where the image should match the
   * text column's height. Parent MUST be `position: relative` and have
   * a height (e.g. `min-h-[300px]` or via flex `items-stretch`).
   */
  fill?: boolean;
  /**
   * Eager-load with high fetch priority. Set ONLY on the LCP image (the
   * homepage hero) — lazy-loading the largest above-the-fold image delays
   * Largest Contentful Paint.
   */
  priority?: boolean;
  /**
   * Tiny thumbnail (e.g. the 56x56 AI & Tools list strip). Shrinks the
   * fallback to a centered mosaic + the SHORT category label so the
   * graphic+text unit sits dead-center instead of the full label wrapping
   * ragged-left. Set explicitly — do NOT infer from size, since larger
   * cards (Must-read secondary, Product/Podcasts rows) also use size="sm".
   */
  compact?: boolean;
};

/**
 * Thumbnails come from each source's own server at full size (1280–1600px
 * originals in 150–450px tiles), which made pictures slow (2026-11-28). Cards
 * now load our own small WebP copies first (made when the story arrived, see
 * src/lib/thumbs.ts). Stories without one yet go through wsrv.nl, a free open-source image proxy on a global CDN,
 * which resizes and converts to WebP. Vercel's own optimizer was ruled out:
 * Hobby includes 5K transformations a month and returns 402 (no image) past
 * that. If the proxy fails, the card retries the original URL, then falls
 * back to the pixel mosaic, so pictures never break because of the proxy.
 */
const PROXY_WIDTHS = [400, 800, 1200, 1600];

// Rendered width per card size, measured on production (11 Dec) at 390, 768,
// 1024 and 1440px, for the browser to pick a srcset entry (it multiplies by
// the screen's pixel density itself). Two rules keep phones from pulling the
// 1280px file for a 350px card:
//  - widths match what's actually drawn (the old values said 1000px / 100vw);
//  - on 3x screens we ask for ~2x (the 0.67 factor). Above 2x the extra
//    detail isn't visible on a photo, but it nearly doubles the bytes.
const PHONE = "calc(100vw - 38px)";
const PHONE_CAPPED = "calc((100vw - 38px) * 0.67)";
const HI_DPR = "(max-width: 639px) and (min-resolution: 2.5dppx)";
const SIZES: Record<Size, string> = {
  sm: `(min-width: 640px) 280px, ${HI_DPR} ${PHONE_CAPPED}, ${PHONE}`,
  md: `(min-width: 1280px) 390px, (min-width: 1024px) 300px, (min-width: 640px) 50vw, ${HI_DPR} ${PHONE_CAPPED}, ${PHONE}`,
  lg: `(min-width: 1024px) 50vw, (min-width: 640px) calc(100vw - 54px), ${HI_DPR} ${PHONE_CAPPED}, ${PHONE}`,
};

/** Stored thumbnail widths: v2 copies (folder ends in /v2) add a 960 step. */
function storedWidths(base: string): number[] {
  return base.endsWith("/v2") ? [640, 960, 1280] : [640, 1280];
}

function proxied(src: string, width: number): string {
  return `https://wsrv.nl/?url=${encodeURIComponent(src)}&w=${width}&we&output=webp&q=75`;
}

function canProxy(src: string): boolean {
  return /^https?:\/\//i.test(src) && !/\.svg(\?|$)/i.test(src);
}

const ASPECT: Record<Aspect, string> = {
  video: "aspect-[16/10]",
  square: "aspect-square",
  wide: "aspect-[21/9]",
  portrait: "aspect-[4/5]",
};

// Mosaic sigil size per card size, as a fraction of the fallback area.
const MOSAIC_SIZE: Record<Size, string> = {
  sm: "w-[46%] max-w-[72px]",
  md: "w-[42%] max-w-[112px]",
  lg: "w-[38%] max-w-[150px]",
};

export function ArticleImage({
  article,
  aspect = "video",
  size = "md",
  className = "",
  fill = false,
  priority = false,
  compact = false,
}: Props) {
  const [failed, setFailed] = useState(false);
  // Fallback chain: our stored small WebP (made when the story arrived) →
  // the resizing proxy → the original → the pixel mosaic.
  const [stage, setStage] = useState(0);
  const stages = (["stored", "proxy", "direct"] as const).filter((st) =>
    st === "stored" ? !!article.thumbBase : st === "proxy" ? canProxy(article.thumbnailUrl ?? "") : true
  );
  const mode = stages[stage];
  const fail = () => (stage + 1 < stages.length ? setStage(stage + 1) : setFailed(true));
  // Some sources (e.g. Hugging Face) emit generic title-banner images that
  // look worse than the mosaic — force the fallback for those.
  const prefersMosaic = MOSAIC_SOURCE_SLUGS.has(article.sourceId);
  const hasImage = !!article.thumbnailUrl && !failed && !prefersMosaic;
  const aspectClass = ASPECT[aspect];

  // `fill` mode: the parent already constrains height (e.g. the hero's
  // `items-stretch` grid). Skip the aspect class and just fill the parent.
  const containerSizing = fill
    ? "absolute inset-0"
    : `relative w-full ${aspectClass}`;

  if (hasImage) {
    const src = article.thumbnailUrl ?? "";
    const base = article.thumbBase ?? "";
    const imgSrc =
      mode === "stored"
        ? `${base}/${size === "sm" ? 640 : storedWidths(base).includes(960) ? 960 : 1280}.webp`
        : mode === "proxy"
          ? proxied(src, size === "lg" ? 1200 : size === "md" ? 800 : 400)
          : src;
    const imgSrcSet =
      mode === "stored"
        ? storedWidths(base).map((w) => `${base}/${w}.webp ${w}w`).join(", ")
        : mode === "proxy"
          ? PROXY_WIDTHS.map((w) => `${proxied(src, w)} ${w}w`).join(", ")
          : undefined;
    return (
      <div
        data-image="real"
        className={`${containerSizing} overflow-hidden bg-paper-tint ${className}`}
      >
        {/* alt="" — the card's heading already announces the title; a non-empty
            alt would make screen readers read it twice per card. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={mode}
          src={imgSrc}
          srcSet={imgSrcSet}
          sizes={imgSrcSet ? SIZES[size] : undefined}
          decoding="async"
          alt=""
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          onError={fail}
          // The image can fail before React hydrates (fast 403/404 from a
          // hotlink-blocking CDN), and then onError never reaches us and the
          // browser's broken-image icon stays. Check once on mount.
          ref={(img) => {
            if (img && img.complete && img.naturalWidth === 0) fail();
          }}
          onLoad={(e) => {
            // Some sources (HN-linked sites, hotlink-blocked CDNs) return a 1x1
            // tracking pixel or a tiny "no image" graphic with HTTP 200 — so
            // onError never fires. Treat an effectively-empty image as missing
            // and fall back to the pixel mosaic, like every other card.
            const img = e.currentTarget;
            if (img.naturalWidth < 32 || img.naturalHeight < 32) fail();
          }}
          className="absolute inset-0 w-full h-full object-cover"
        />
      </div>
    );
  }

  // No-image fallback: a generative pixel mosaic seeded by the article id,
  // in the category color, on a themed tile (warm cream by day, deep navy at
  // night — the night dot palette is vivid, so mosaics read as native art on
  // the dark tile). Replaces the old faded favicon.
  // Compact thumbnails use the SHORT label ("AI", "Tools", "Inspo") so it fits
  // one centered line in a ~56px box; larger fallbacks keep the full label.
  const categoryLabel = compact
    ? CATEGORY_META[article.category]?.short ?? article.category
    : CATEGORY_META[article.category]?.label ??
      article.category.replace(/-/g, " ");

  return (
    <div
      data-image="fallback"
      className={`${containerSizing} overflow-hidden flex flex-col items-center justify-center ${compact ? "gap-1" : "gap-2"} ${className}`}
      style={{ background: "var(--mosaic-tile)" }}
    >
      <PixelMosaic
        seed={article.id || article.url}
        category={article.category}
        className={MOSAIC_SIZE[size]}
      />
      <span
        className="font-label text-[11px] uppercase tracking-[0.14em] text-center leading-none max-w-full px-1"
        style={{ color: CATEGORY_META[article.category].dotVar }}
      >
        {categoryLabel}
      </span>
    </div>
  );
}
