import type { MetadataRoute } from "next";

/**
 * Web app manifest (2026-12-24). Lets iPhone readers add Designator to the
 * Home Screen as an app, which is the only way iOS allows website
 * notifications (iOS 16.4+), so they can get the daily alert. Keep `id` and
 * `start_url` stable: changing them makes installed copies a different app.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Designator",
    short_name: "Designator",
    description: "Design news without the AI noise: one short briefing every morning.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f5f0e8",
    theme_color: "#5b3df5",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
