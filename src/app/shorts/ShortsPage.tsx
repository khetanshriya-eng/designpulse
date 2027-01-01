import { NewsletterCTA } from "@/components/NewsletterCTA";
import { SectionHeader } from "@/components/SectionHeader";
import { ShortsGallery } from "@/components/ShortsGallery";
import { SHORTS_TITLE, YOUTUBE_SUBSCRIBE } from "@/data/shorts";
import { shortItems } from "@/lib/shorts";

/** /shorts, and /shorts/<slug> with that video already open. */
export async function ShortsPage({ openSlug }: { openSlug?: string }) {
  const items = await shortItems();
  return (
    <>
      <div className="site-container pt-5 sm:pt-6 pb-14">
        <div className="sm:flex items-end justify-between gap-6">
          <SectionHeader
            as="h1"
            kicker="Made by Designator"
            title={SHORTS_TITLE}
            description={`The stories behind things you see every day. ${items.length} stories so far.`}
          />
          <a
            href={YOUTUBE_SUBSCRIBE}
            target="_blank"
            rel="noopener noreferrer"
            className="font-label inline-block -mt-2 sm:mt-0 mb-5 text-[12px] text-ink-muted hover:text-accent transition-colors whitespace-nowrap"
          >
            Subscribe on YouTube →
          </a>
        </div>
        <ShortsGallery items={items} layout="grid" initialSlug={openSlug} />
      </div>
      <NewsletterCTA />
    </>
  );
}
