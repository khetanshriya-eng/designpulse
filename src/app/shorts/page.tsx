import type { Metadata } from "next";
import { ShortsPage } from "./ShortsPage";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: { absolute: "Shorts: design stories in a minute · Designator" },
  description:
    "One-minute videos on the stories behind designs you see every day: logos, packaging, apps and more.",
  // Page-level alternates replace the layout's, so RSS discovery is repeated.
  alternates: { canonical: "/shorts", types: { "application/rss+xml": "/api/rss" } },
};

export default function Page() {
  return <ShortsPage />;
}
