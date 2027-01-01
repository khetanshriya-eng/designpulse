import { NewsletterCTA } from "@/components/NewsletterCTA";
import { SectionHeader } from "@/components/SectionHeader";
import { ShortsGallery } from "@/components/ShortsGallery";
import type { ShortStory } from "@/data/short-stories";
import { SHORTS_TITLE, YOUTUBE_SUBSCRIBE } from "@/data/shorts";
import { shortItems } from "@/lib/shorts";

/** /shorts, and /shorts/<slug> with that video already open. */
export async function ShortsPage({ openSlug, story }: { openSlug?: string; story?: ShortStory }) {
  const items = await shortItems();
  return (
    <>
      <div className="site-container pt-5 sm:pt-6 pb-14">
        {story && <WrittenStory story={story} />}
        <div className="sm:flex items-end justify-between gap-6">
          <SectionHeader
            as={story ? "h2" : "h1"}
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

/** The video's story in writing, above the grid on its own page: what a
 *  visitor reads once they close the video, and what search engines read. */
function WrittenStory({ story }: { story: ShortStory }) {
  return (
    <article className="max-w-[720px] pt-3 sm:pt-5 pb-12 sm:pb-14">
      <h1 className="font-heading text-[2rem] sm:text-[2.6rem] leading-[1.05] text-ink">{story.question}</h1>
      <p className="mt-4 text-[17px] sm:text-[18px] leading-relaxed text-ink">{story.answer}</p>
      {story.story.map((p) => (
        <p key={p} className="mt-4 text-[16px] leading-relaxed text-ink-muted">
          {p}
        </p>
      ))}
      <p className="surface-card mt-7 p-4 sm:p-5 text-[16px] leading-relaxed text-ink">
        <span className="font-label block mb-1.5 text-[12px] uppercase tracking-[0.12em] text-accent">For your own work</span>
        {story.takeaway}
      </p>
    </article>
  );
}
