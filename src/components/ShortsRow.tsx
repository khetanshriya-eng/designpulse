import Link from "next/link";
import { SHORTS_TITLE } from "@/data/shorts";
import { shortItems } from "@/lib/shorts";
import { ShortsGallery } from "./ShortsGallery";

/** Homepage: our own videos, small and in one line, so the top story above
 *  stays the biggest thing on the page. */
export async function ShortsRow() {
  return (
    <>
      <header className="flex items-end justify-between gap-4 mb-3">
        <h2 className="font-heading text-[1.6rem] sm:text-[1.85rem] tracking-tight text-ink leading-tight">
          {SHORTS_TITLE}
        </h2>
        <Link
          href="/shorts"
          className="font-label text-[12px] text-ink-muted hover:text-accent transition-colors whitespace-nowrap pb-1"
        >
          See all →
        </Link>
      </header>
      <ShortsGallery items={await shortItems()} layout="row" limit={6} />
    </>
  );
}
