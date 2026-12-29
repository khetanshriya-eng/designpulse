/**
 * Designator's own one-minute videos ("Design stories in a minute"), newest
 * first. They live on YouTube (@Designatorapp) and play here in a lightbox.
 *
 * To add one: put <slug>-320.webp, <slug>-640.webp (9:16) and
 * <slug>-share.jpg (1200x630) in public/shorts, then add it at the top.
 */
export interface Short {
  slug: string;
  youtubeId: string;
  title: string;
  note: string;
  seconds: number;
  /** When it went live, ISO with offset. */
  publishedAt: string;
}

export const SHORTS_TITLE = "Design stories in a minute";
export const YOUTUBE_SUBSCRIBE = "https://www.youtube.com/@Designatorapp?sub_confirmation=1";

export const SHORTS: Short[] = [
  {
    slug: "tropicana",
    youtubeId: "nDVWz_mgXnU",
    title: "The carton nobody recognised",
    note: "Shoppers walked past Tropicana's new carton, so the old one came back.",
    seconds: 51,
    publishedAt: "2026-12-29T16:16:00+05:30",
  },
  {
    slug: "rupee",
    youtubeId: "kK5tPLpDy54",
    title: "A student drew the rupee symbol",
    note: "One contest, more than 3,000 entries, and a design student won.",
    seconds: 53,
    publishedAt: "2026-12-29T13:18:00+05:30",
  },
  {
    slug: "spotify",
    youtubeId: "MO6zgewI3ME",
    title: "Why Spotify became a disco ball",
    note: "The app icon that made people think something was broken.",
    seconds: 45,
    publishedAt: "2026-12-29T01:13:00+05:30",
  },
  {
    slug: "honda",
    youtubeId: "irD_OJnnuKU",
    title: "Honda kept the logo, not the cars",
    note: "A new logo for electric cars, most of which were then cancelled.",
    seconds: 51,
    publishedAt: "2026-12-28T23:20:00+05:30",
  },
  {
    slug: "duolingo",
    youtubeId: "W9nHLv-0YO8",
    title: "How Duolingo made streaks easier",
    note: "One small rule change kept more people learning.",
    seconds: 51,
    publishedAt: "2026-12-28T21:29:00+05:30",
  },
  {
    slug: "google",
    youtubeId: "eHuOaGg-tMQ",
    title: "Can you spot the new Google logo?",
    note: "The logo changed quietly. Most people never noticed.",
    seconds: 49,
    publishedAt: "2026-12-28T20:29:00+05:30",
  },
  {
    slug: "letterboxd",
    youtubeId: "EHugle2xpJE",
    title: "Why the NYT is buying a film diary",
    note: "Letterboxd does one thing well, and people keep coming back.",
    seconds: 60,
    publishedAt: "2026-12-28T15:57:00+05:30",
  },
];

export function shortLength(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
