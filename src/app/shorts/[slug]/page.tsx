import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { SHORTS, shortCover } from "@/data/shorts";
import { SHORT_STORIES } from "@/data/short-stories";
import { allShorts } from "@/lib/shorts";
import { SITE_URL } from "@/lib/site";
import { ShortsPage } from "../ShortsPage";

type Params = { slug: string };

export const revalidate = 3600;

export function generateStaticParams(): Params[] {
  return SHORTS.map(({ slug }) => ({ slug }));
}

/** By slug, or by YouTube id: a video is shared under its id until it's in
 *  our list, and those links must keep working after that. */
async function find(slug: string) {
  return (await allShorts()).find((x) => x.slug === slug || x.youtubeId === slug);
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const s = await find(slug);
  if (!s) return { title: "Not found" };
  const title = `${s.title} · Designator`;
  const url = `/shorts/${s.slug}`;
  const image = s.cover
    ? { url: `https://i.ytimg.com/vi/${s.youtubeId}/hq720.jpg`, width: 1280, height: 720 }
    : { url: `/shorts/${s.slug}-share.jpg`, width: 1200, height: 630 };
  return {
    title: { absolute: title },
    description: SHORT_STORIES[s.slug]?.answer ?? s.note,
    alternates: { canonical: url },
    openGraph: { type: "website", url, title, description: s.note, images: [image] },
    twitter: { card: "summary_large_image", title, description: s.note, images: [image.url] },
  };
}

export default async function Page({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const s = await find(slug);
  if (!s) notFound();
  if (s.slug !== slug) permanentRedirect(`/shorts/${s.slug}`);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: s.title,
    description: s.note,
    thumbnailUrl: [new URL(shortCover(s).large, SITE_URL).href],
    uploadDate: s.publishedAt,
    ...(s.seconds !== undefined ? { duration: `PT${s.seconds}S` } : {}),
    ...(SHORT_STORIES[s.slug]
      ? { transcript: [SHORT_STORIES[s.slug].answer, ...SHORT_STORIES[s.slug].story, SHORT_STORIES[s.slug].takeaway].join(" ") }
      : {}),
    embedUrl: `https://www.youtube-nocookie.com/embed/${s.youtubeId}`,
  };
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <ShortsPage openSlug={s.slug} story={SHORT_STORIES[s.slug]} />
    </>
  );
}
