import type { MetadataRoute } from "next";
import { listEditionDates } from "@/lib/data/queries";
import { CATEGORY_META, type SourceCategory } from "@/data/sources";
import { allShorts } from "@/lib/shorts";
import { listRoundups, roundupPath } from "@/lib/roundup";
import { SITE_URL } from "@/lib/site";

const BASE = SITE_URL;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Static pages.
  const entries: MetadataRoute.Sitemap = [
    { url: BASE, changeFrequency: "daily", priority: 1 },
    { url: `${BASE}/shorts`, changeFrequency: "weekly", priority: 0.7 },
    ...(await allShorts()).map((s) => ({
      url: `${BASE}/shorts/${s.slug}`,
      lastModified: new Date(s.publishedAt),
      changeFrequency: "yearly" as const,
      priority: 0.5,
    })),
    { url: `${BASE}/sources`, changeFrequency: "weekly", priority: 0.5 },
    { url: `${BASE}/about`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE}/privacy`, changeFrequency: "yearly", priority: 0.1 },
  ];

  // Category pages.
  for (const slug of Object.keys(CATEGORY_META) as SourceCategory[]) {
    entries.push({
      url: `${BASE}/category/${slug}`,
      changeFrequency: "daily",
      priority: 0.7,
    });
  }

  // Every edition: each is a distinct, rankable page (search and AI answers
  // already land visitors on old ones). Cached query; never block the
  // sitemap on a DB hiccup.
  try {
    const dates = await listEditionDates(5000);
    entries.push({ url: `${BASE}/roundup`, changeFrequency: "daily", priority: 0.7 });
    for (const r of listRoundups(dates)) {
      entries.push({ url: `${BASE}${roundupPath(r)}`, lastModified: new Date(`${r.last}T12:00:00Z`), changeFrequency: "weekly", priority: 0.6 });
    }
    for (const d of dates) {
      entries.push({
        url: `${BASE}/edition/${d}`,
        lastModified: new Date(`${d}T12:00:00Z`),
        changeFrequency: "never",
        priority: 0.4,
      });
    }
  } catch {
    // Sitemap still serves the static + category entries.
  }

  return entries;
}
