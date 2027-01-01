import type { Short } from "@/data/shorts";
import { shortCover, shortLength } from "@/data/shorts";

/** 9:16 cover with its length and a pixel play button. Decorative: the
 *  button around it carries the name. */
export function ShortCover({ short, sizes, isNew = false }: { short: Short; sizes: string; isNew?: boolean }) {
  const cover = shortCover(short);
  return (
    <span className="relative block aspect-[9/16] bg-[#1a1340]" aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={cover.src}
        srcSet={cover.srcSet}
        sizes={sizes}
        alt=""
        width={320}
        height={568}
        loading="lazy"
        decoding="async"
        className="absolute inset-0 w-full h-full object-cover"
      />
      {/* Bottom left, clear of the cover's own words. */}
      <span className="absolute left-2 bottom-2 flex flex-col items-start font-mono text-[12px] leading-none">
        {isNew && <span className="bg-lime text-[#1a1340] font-pixel font-bold px-1.5 py-1">New</span>}
        {short.seconds !== undefined && (
          <span className="bg-[#1a1340] text-[#fffaf0] px-1.5 py-1">{shortLength(short.seconds)}</span>
        )}
      </span>
      <span className="absolute right-2 bottom-2 w-9 h-9 grid place-items-center bg-lime border-[3px] border-[#1a1340]">
        <svg width="14" height="14" viewBox="0 0 14 14" shapeRendering="crispEdges">
          <path d="M3 1h2v12H3zM5 2h2v10H5zM7 4h2v6H7zM9 6h2v2H9z" fill="#1a1340" />
        </svg>
      </span>
    </span>
  );
}
