import type { Article } from "@/data/articles";
import { sourceById } from "@/data/sources";
import { caseStudyKind } from "@/lib/ai-themed";
import { formatReadTime, formatRelativeTime } from "@/lib/format";
import { ArticleImage } from "./ArticleImage";
import { PixelCard } from "./PixelCard";
import { SectionHeader } from "./SectionHeader";
import { SourceBadge } from "./SourceBadge";
import { StoryShare } from "./StoryShare";

/**
 * "How they did it" (canvas 10A, 2026-12-24): today's case study next to
 * the latest designer interview. Survey: a quarter of readers asked for real
 * cases of how someone solved a problem. Picked by getHowTheyDidIt.
 */
export function HowTheyDidIt({ caseStudy, interview }: { caseStudy: Article | null; interview: Article | null }) {
  const cards = [
    caseStudy && { a: caseStudy, kicker: ["Case study", caseStudyKind(caseStudy.title)].filter(Boolean).join(" · ") },
    interview && { a: interview, kicker: `Interview · ${sourceById(interview.sourceId).name}` },
  ].filter((c): c is { a: Article; kicker: string } => !!c);
  if (!cards.length) return null;
  return (
    <section className="site-container pb-16">
      <SectionHeader kicker="How they did it" title="Case studies and interviews" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
        {cards.map(({ a, kicker }) => {
          const readTime = formatReadTime(a);
          return (
            <PixelCard key={a.id} href={a.url} title={a.title} category={a.category}>
              <ArticleImage article={a} aspect="video" size="md" />
              <div className="p-4 sm:p-5 flex flex-col gap-2 flex-1">
                <p className="font-label text-[11px] uppercase tracking-[0.12em] text-accent">{kicker}</p>
                <h3 className="font-title text-[16px] sm:text-[17px] leading-[1.4] text-ink group-hover:text-accent transition-colors line-clamp-3">
                  {a.title}
                </h3>
                {a.summary && <p className="text-[13px] leading-relaxed text-ink-muted line-clamp-2">{a.summary}</p>}
                <div className="@container flex flex-wrap items-center gap-x-2 gap-y-2 text-[11px] text-ink-subtle pt-1 mt-auto">
                  <SourceBadge sourceId={a.sourceId} />
                  <span className="inline-flex items-center gap-2 whitespace-nowrap">
                    <span aria-hidden>·</span>
                    <span className="whitespace-nowrap">{formatRelativeTime(a.publishedAt)}</span>
                    {readTime && (
                      <>
                        <span aria-hidden>·</span>
                        <span className="whitespace-nowrap">{readTime}</span>
                      </>
                    )}
                  </span>
                  <StoryShare title={a.title} id={a.id} className="ml-auto" />
                </div>
              </div>
            </PixelCard>
          );
        })}
      </div>
    </section>
  );
}
