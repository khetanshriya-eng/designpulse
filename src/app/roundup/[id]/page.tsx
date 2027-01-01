import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArticleCard } from "@/components/ArticleCard";
import { NewsletterCTA } from "@/components/NewsletterCTA";
import { SectionHeader } from "@/components/SectionHeader";
import type { Article } from "@/data/articles";
import { sourceById } from "@/data/sources";
import { getRoundup, listEditionDates } from "@/lib/data/queries";
import { listRoundups, roundupName, roundupPath, shortDate } from "@/lib/roundup";
import { SITE_URL } from "@/lib/site";

type Params = { id: string };

export const revalidate = 600;

export function generateStaticParams(): Params[] {
  return [];
}

const load = cache(async (id: string) => {
  const all = listRoundups(await listEditionDates(5000));
  const r = all.find((x) => x.id === id);
  if (!r) return null;
  const days = await getRoundup(r.from, r.to);
  const seen = new Set<string>();
  const fresh = (a: Article | null): a is Article => !!a && !seen.has(a.id) && !!seen.add(a.id);
  const heroes = days.map((d) => d.hero).filter(fresh);
  const picks = days.map((d) => d.pick).filter(fresh);
  const same = all.filter((x) => x.kind === r.kind);
  const i = same.indexOf(r);
  return { r, days, heroes, picks, newer: same[i - 1], older: same[i + 1], name: roundupName(r) };
});

const heading = (kind: "week" | "month", name: string) =>
  kind === "month" ? `The best design stories of ${name}` : `Design news of the week: ${name}`;

/** Leads with real headlines, so the line answers the question by itself. */
function summary(name: string, heroes: Article[], editions: number): string {
  const lead = heroes.slice(0, 3).map((a) => `${a.title} (${sourceById(a.sourceId)?.name ?? "source"})`);
  return `The design stories worth knowing from ${name} include ${lead.join("; ")}. They come from ${editions} daily editions of Designator, picked from design, UX and product sources.`;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const data = await load((await params).id);
  if (!data) return { title: "Not found" };
  const { r, name, heroes } = data;
  const title = `${heading(r.kind, name)} · Designator`;
  const description = summary(name, heroes, r.days).slice(0, 300);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: roundupPath(r) },
    openGraph: { type: "article", url: roundupPath(r), title, description },
  };
}

export default async function RoundupPage({ params }: { params: Promise<Params> }) {
  const data = await load((await params).id);
  if (!data || !data.heroes.length) notFound();
  const { r, days, heroes, picks, newer, older, name } = data;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: heading(r.kind, name),
    url: `${SITE_URL}${roundupPath(r)}`,
    datePublished: r.first,
    dateModified: r.last,
    isPartOf: { "@type": "WebSite", name: "Designator", url: SITE_URL },
    mainEntity: {
      "@type": "ItemList",
      itemListElement: [...heroes, ...picks].map((a, i) => ({ "@type": "ListItem", position: i + 1, url: a.url, name: a.title })),
    },
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="site-container pt-10 sm:pt-14 pb-12">
        <Link href="/roundup" className="font-label text-[12px] uppercase tracking-[0.16em] text-accent hover:underline">
          Roundups
        </Link>
        <h1 className="mt-3 font-heading text-[2.1rem] sm:text-[3rem] leading-[1.04] text-ink">{heading(r.kind, name)}</h1>
        <p className="mt-4 max-w-[720px] text-[16px] leading-relaxed text-ink-muted">{summary(name, heroes, r.days)}</p>
      </div>

      <Stories title="Top story of each day" articles={heroes} />
      {picks.length > 0 && <Stories title="Editor's picks" articles={picks} />}

      <section className="site-container pb-16">
        <h2 className="font-heading text-[1.6rem] text-ink">The daily editions</h2>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
          {days.map((d) => (
            <li key={d.date}>
              <Link href={`/edition/${d.date}`} className="inline-flex min-h-11 items-center text-[14px] text-ink-muted hover:text-accent transition-colors">
                {shortDate(d.date)}
              </Link>
            </li>
          ))}
        </ul>
        <nav aria-label="Other roundups" className="mt-8 flex flex-wrap justify-between gap-4 text-[14px] text-accent">
          {older ? <Link className="hover:underline" href={roundupPath(older)}>← {roundupName(older)}</Link> : <span />}
          {newer && <Link className="hover:underline" href={roundupPath(newer)}>{roundupName(newer)} →</Link>}
        </nav>
      </section>
      <NewsletterCTA />
    </>
  );
}

function Stories({ title, articles }: { title: string; articles: Article[] }) {
  return (
    <section className="site-container pb-16">
      <SectionHeader title={title} />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-10">
        {articles.map((a) => (
          <ArticleCard key={a.id} article={a} variant="default" />
        ))}
      </div>
    </section>
  );
}
