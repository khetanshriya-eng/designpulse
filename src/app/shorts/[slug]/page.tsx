import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SHORTS } from "@/data/shorts";
import { SITE_URL } from "@/lib/site";
import { ShortsPage } from "../ShortsPage";

type Params = { slug: string };

export const revalidate = 3600;
export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return SHORTS.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const s = SHORTS.find((x) => x.slug === slug);
  if (!s) return { title: "Not found" };
  const title = `${s.title} · Designator`;
  const url = `/shorts/${slug}`;
  const image = { url: `/shorts/${slug}-share.jpg`, width: 1200, height: 630 };
  return {
    title: { absolute: title },
    description: s.note,
    alternates: { canonical: url },
    openGraph: { type: "website", url, title, description: s.note, images: [image] },
    twitter: { card: "summary_large_image", title, description: s.note, images: [image.url] },
  };
}

export default async function Page({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const s = SHORTS.find((x) => x.slug === slug);
  if (!s) notFound();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: s.title,
    description: s.note,
    thumbnailUrl: [`${SITE_URL}/shorts/${slug}-640.webp`],
    uploadDate: s.publishedAt,
    duration: `PT${s.seconds}S`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${s.youtubeId}`,
  };
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <ShortsPage openSlug={slug} />
    </>
  );
}
