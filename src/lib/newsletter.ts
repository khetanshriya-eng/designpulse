/**
 * Daily email digest — selection + rendering + send via Resend.
 *
 * Selection guarantees a floor of {@link DIGEST_MIN} stories (target
 * {@link DIGEST_TARGET}) by progressively relaxing constraints across
 * {@link PASSES} instead of silently sending whatever survives the strictest
 * filter. Rendering is email-safe inline-styled HTML (tables, no web fonts,
 * no CSS vars) that carries the pixel brand into Gmail.
 *
 * `runSendDigest` is called by the /api/send-digest route (manual trigger,
 * supports ?dry=1 and ?to=) and the morning pipeline run (the scheduled
 * path — Hobby's 2-cron limit means the send is folded into the pipeline).
 * Sends via Resend from our own verified domain; subscribers come from our
 * own Supabase list. Deploy-safe: if RESEND_API_KEY is unset it logs + skips.
 */
import "server-only";
import { createPublicClient, createServiceClient } from "@/lib/db/client";
import { sourcePriority, CATEGORY_META, MOSAIC_SOURCE_SLUGS, SOURCES, type SourceCategory } from "@/data/sources";
import { isAiThemed, isShortClip } from "@/lib/ai-themed";
import { getEditionName } from "@/lib/editionName";
import { isOffBrand } from "@/lib/content/filter";
import { frequencyUrl, unsubscribeUrl, type Frequency } from "@/lib/unsubscribe";
import { safeHttpUrl } from "@/lib/url";
import { logger, type Logger } from "@/lib/logger";
import { SITE_URL } from "@/lib/site";
import { IST_OFFSET_MS, istToday } from "@/lib/ist";
import { sendAdminAlert } from "@/lib/notify";

const SITE = SITE_URL;

/** Swapped for a per-recipient HMAC unsubscribe link at send time. */
const UNSUB_PLACEHOLDER = "%%UNSUBSCRIBE_URL%%";
/** Swapped for a per-recipient signed daily/weekly switch link. */
const FREQ_PLACEHOLDER = "%%FREQUENCY_URL%%";

const DIGEST_TARGET = 7; // aim for this many stories
const DIGEST_MIN = 5; // below this we log a warning (but still send)
const DIGEST_HARD_MIN = 3; // below this we skip the day entirely

export type DigestArticle = {
  title: string;
  summary: string;
  url: string;
  sourceName: string;
  category: string; // category slug
  readMinutes: number | null;
  /** Shown for the lead story only, when it's a real picture. */
  thumbnailUrl?: string | null;
};

/* ------------------------------------------------------------------ *
 * Selection — progressive relaxation                                  *
 * ------------------------------------------------------------------ */

type Candidate = {
  id: string;
  thumbnail: string | null;
  /** 0 = today's top story, 1 = today's must-read, 2 = everything else. */
  rank: number;
  title: string;
  summary: string;
  url: string;
  category: string;
  readMinutes: number | null;
  srcName: string;
  srcSlug: string;
  tier: number;
  publishedMs: number;
};

/**
 * Relaxation ladder: each pass may only ADD articles (dedup by url), never
 * remove — so the strictest picks always lead the email. Pass 1 is the
 * original strict filter; later passes widen the window, loosen the category
 * cap, then finally admit tier-3 sources to fill remaining slots.
 */
const PASSES = [
  { hours: 24, maxTier: 2, maxPerCat: 2, maxPerSource: 2, requireSummary: true },
  { hours: 48, maxTier: 2, maxPerCat: 2, maxPerSource: 2, requireSummary: true },
  { hours: 48, maxTier: 2, maxPerCat: 3, maxPerSource: 2, requireSummary: true },
  { hours: 48, maxTier: 3, maxPerCat: 3, maxPerSource: 2, requireSummary: true },
  // Last resort so a thin/weekend morning NEVER skips the day. Admits fresh
  // articles that simply haven't been summarized yet (the AI summarize backlog
  // is rate-limited, so on low-inflow days the summarized pool can dip below the
  // floor before the morning send). These render as title + source with no
  // summary line — an on-time curated link beats a missed send that the
  // watchdog then recovers hours late (the afternoon-delivery bug this fixes).
  // Normal days fill from the summarized passes above and never reach here.
  { hours: 48, maxTier: 9, maxPerCat: 3, maxPerSource: 3, requireSummary: false },
] as const;

/** Weekly email (2026-12-24): the week's best 7, summarized stories only. */
const WEEKLY_PASSES = [
  { hours: 168, maxTier: 2, maxPerCat: 2, maxPerSource: 2, requireSummary: true },
  { hours: 168, maxTier: 3, maxPerCat: 3, maxPerSource: 2, requireSummary: true },
] as const;

type Pass = { hours: number; maxTier: number; maxPerCat: number; maxPerSource: number; requireSummary: boolean };

/** Greedy multi-pass pick. Returns the selection and the last pass used. */
function selectDigestArticles(
  candidates: Candidate[],
  now: number,
  passes: readonly Pass[] = PASSES
): { selected: Candidate[]; pass: number } {
  const selected: Candidate[] = [];
  const seen = new Set<string>();
  const catCount: Record<string, number> = {};
  const srcCount: Record<string, number> = {};
  let passUsed = 0;
  // Same rule as the site: at most two AI-themed headlines among the picks.
  const MAX_AI = 2;
  let aiCount = 0;

  for (let i = 0; i < passes.length; i++) {
    const p = passes[i];
    const cutoff = now - p.hours * 60 * 60 * 1000;
    for (const c of candidates) {
      if (selected.length >= DIGEST_TARGET) break;
      if (seen.has(c.url)) continue;
      if (p.requireSummary && !c.summary) continue;
      if (c.tier > p.maxTier) continue;
      if (c.publishedMs < cutoff) continue;
      if ((catCount[c.category] ?? 0) >= p.maxPerCat) continue;
      if ((srcCount[c.srcSlug] ?? 0) >= p.maxPerSource) continue;
      const ai = isAiThemed(c.title);
      if (ai && aiCount >= MAX_AI) continue;
      if (ai) aiCount++;
      selected.push(c);
      seen.add(c.url);
      catCount[c.category] = (catCount[c.category] ?? 0) + 1;
      srcCount[c.srcSlug] = (srcCount[c.srcSlug] ?? 0) + 1;
    }
    passUsed = i + 1;
    if (selected.length >= DIGEST_TARGET) break;
  }

  // The lead story must read as design: no AI-themed headline or Short at #1.
  const leadOk = (c: Candidate) => !isAiThemed(c.title) && !isShortClip(c.url);
  if (selected.length && !leadOk(selected[0])) {
    const j = selected.findIndex(leadOk);
    if (j > 0) selected.unshift(...selected.splice(j, 1));
  }

  return { selected, pass: passUsed };
}

/* ------------------------------------------------------------------ *
 * Rendering                                                           *
 * ------------------------------------------------------------------ */

// Literal hexes for email (CSS vars don't exist in Gmail). Mirrors the
// deepened category colors in globals.css.
const EMAIL_CAT_COLORS: Record<string, string> = {
  "design-tools": "#7a6000",
  "ux-thinking": "#5b48d8",
  inspiration: "#0d7a52",
  youtube: "#cc0000",
  product: "#b51483",
  "tech-news": "#00708a",
  "ai-tools": "#9a5f00",
  newsletters: "#7f43c6",
  podcasts: "#c13434",
};

const PURPLE = "#5b3df5";
const NAVY = "#1a1340";
const LIME = "#d4ff3f";
const CREAM = "#fffaf0";
// "One template, two editions" palette (researched + adversarially verified
// 2026-07-19): Gmail iOS dark runs a full hue-preserving lightness inversion
// with no opt-out, so the AUTHORED light email uses cool porcelain/lavender
// neutrals whose inversion lands ON brand: porcelain card → ≈deep canvas
// #0f0a2a, navy text → night lavender, purple chips → #9e8cff family. Warm
// cream is reserved for text on purple/navy (its inversion stays readable).
const PAGE_BG = "#eeeaf7"; // lavender porcelain → inverts to deep violet
const CARD_BG = "#f7f5ff"; // cool porcelain → inverts to ≈ brand canvas
const GRAY = "#5c5470"; // summaries/date → inverts to mauve-gray, 7.8:1
const INTRO = "#3f3556"; // intro sits between title and summary in hierarchy
const BYLINE = "#6b6382";
const MONO = "'Courier New', Courier, monospace";
// Headlines and summaries in the reader's system sans: Courier for whole
// paragraphs was hard to read and made every story twice as tall (2026-11-26
// review). Courier stays for the small labels (number, category, byline),
// which keeps the pixel/typewriter flavour where it's decoration, not reading.
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

// Pixel wordmark PNG — the ONLY way lime + cream survive Gmail dark exactly
// (Gmail never repaints large images; ≥54px declared height defeats its
// small-image negative-invert). Generated by scripts/generate-email-wordmark.mjs.
// The real logo, cut from the brand banner (src/app/opengraph-image.png) with
// its purple keyed out. New file name so mail proxies don't serve the old art.
const WORDMARK_URL = "https://www.designatorapp.com/email/wordmark-v2.png";

// Night category label colors for clients that honor real dark CSS (Apple
// Mail / Outlook) — the site's vivid night stripe palette.
const NIGHT_CAT_COLORS: Record<string, string> = {
  "design-tools": "#d4ff3f",
  "ux-thinking": "#7c6bf5",
  inspiration: "#4fffb0",
  youtube: "#ff5252",
  product: "#ff4fd8",
  "tech-news": "#00e5ff",
  "ai-tools": "#ffb800",
  newsletters: "#b06bff",
  podcasts: "#ff6b6b",
};

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Em/en dashes read as machine-written — swap for plain commas. Applied to
 * our AI summaries at render time (the prompt now bans them going forward,
 * but the DB still holds older ones). Publisher titles are left alone. */
function stripDashes(s: string): string {
  return s.replace(/\s*[—–]\s*/g, ", ");
}

/**
 * Email-safe HTML digest — "one template, two editions" (verified strategy,
 * see the research audit 2026-07-19):
 *
 * - Gmail iOS dark full-inverts every declared color (no opt-out), so the
 *   authored light edition is designed so its INVERSION is the intended night
 *   edition: porcelain surfaces → brand deep canvas, navy text → night
 *   lavender, purple chips/buttons → the #9e8cff accent family.
 * - The only pixel-exact brand elements are (a) the wordmark PNG (images are
 *   never repainted at this size) on (b) a gradient-PINNED purple band, plus
 *   pinned lime keylines. Pinned surfaces carry NO live text — text on a
 *   pinned background still inverts (verified failure mode). Gradients are
 *   declared BOTH inline and as a class (Gmail Android corrupts inline-only
 *   gradients — email-bugs #135).
 * - Apple Mail / Outlook (~65% of opens) honor the prefers-color-scheme block
 *   and get the hand-authored TRUE night edition (deep canvas, lime chips).
 * - No decoy background-colors, no blend-mode dependence (refuted/fragile).
 */
export function renderDigestHtml(
  articles: DigestArticle[],
  editionName: string,
  dateLabel: string,
  /** Today's edition page: a stable link readers can pass on. */
  editionUrl: string = SITE,
  /** One-off note to readers for this day only (see DAY_NOTES). */
  note: { lead: string; body: string } | null = null,
  /** "weekly" = the Saturday email: its own kicker, intro, CTA and switch link. */
  kind: Frequency = "daily"
): string {
  const weekly = kind === "weekly";
  // utm tags let Clarity/GA tell email-driven visits (and passed-on links)
  // apart from search and direct traffic.
  const utm = (url: string, campaign: string) =>
    `${url}${url.includes("?") ? "&" : "?"}utm_source=designator-email&utm_medium=email&utm_campaign=${campaign}`;
  const shareUrl = utm(editionUrl, "forward");
  const shareLabel = editionUrl.replace(/^https?:\/\/(www\.)?/, "");
  const rows = articles
    .map((a, i) => {
      const cat = CATEGORY_META[a.category as SourceCategory]?.label ?? a.category;
      const catColor = EMAIL_CAT_COLORS[a.category] ?? PURPLE;
      // Say what the reader is getting: watch a video, listen to a podcast,
      // read an article. ("quick read" on a video was wrong.)
      const kind = a.category === "youtube" ? "watch" : a.category === "podcasts" ? "listen" : "read";
      const length = a.readMinutes
        ? `${a.readMinutes} min ${kind === "read" ? "read" : kind}`
        : kind === "watch" ? "video" : kind === "listen" ? "podcast" : "quick read";
      const action = kind === "watch" ? "Watch" : kind === "listen" ? "Listen" : "Read";
      // Only the lead story gets a picture: one strong image, then a fast list.
      const leadImage =
        i === 0 && a.thumbnailUrl
          ? `<a href="${esc(a.url)}" style="text-decoration:none;"><img src="${esc(a.thumbnailUrl)}" width="552" alt="" style="display:block;width:100%;max-width:552px;height:auto;border:2px solid ${NAVY};margin:0 0 18px;" /></a>`
          : "";
      // Hierarchy: (1) number + category; (2) headline (the link); (3) summary;
      // (4) source · length · text link. No button per story: seven identical
      // buttons were noise; the headline is the main link.
      return `
      <tr>
        <td class="dm-cell" style="padding:24px 24px 26px;border-top:2px solid ${NAVY};">
          ${leadImage}
          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td class="dm-chip" style="background:${PURPLE};border:2px solid ${NAVY};font-family:${MONO};font-size:12px;line-height:1;font-weight:bold;color:${CREAM};padding:3px 9px;">${i + 1}</td>
              <td class="dm-cat-${esc(a.category)}" style="padding-left:12px;font-family:${MONO};font-size:11px;line-height:1;font-weight:bold;letter-spacing:2px;color:${catColor};white-space:nowrap;">${esc(cat.toUpperCase())}</td>
            </tr>
          </table>
          <div style="height:14px;line-height:14px;font-size:0;">&nbsp;</div>
          <a href="${esc(a.url)}" class="dm-title" style="font-family:${SANS};font-size:20px;line-height:1.3;font-weight:bold;color:${NAVY};text-decoration:none;">${esc(a.title)}</a>
          ${
            a.summary
              ? `<p class="dm-sum" style="font-family:${SANS};font-size:15px;line-height:1.55;color:${GRAY};margin:10px 0 0;">${esc(stripDashes(a.summary))}</p>`
              : ""
          }
          <div style="height:14px;line-height:14px;font-size:0;">&nbsp;</div>
          <div class="dm-byline" style="font-family:${MONO};font-size:12px;line-height:1.4;color:${BYLINE};">${esc(a.sourceName)} &nbsp;·&nbsp; ${esc(length)} &nbsp;·&nbsp; <a href="${esc(a.url)}" class="dm-link" style="color:${PURPLE};font-weight:bold;text-decoration:none;">${action}&nbsp;→</a></div>
        </td>
      </tr>`;
    })
    .join("");

  const nightCatRules = Object.entries(NIGHT_CAT_COLORS)
    .map(([slug, hex]) => `    .dm-cat-${slug} { color: ${hex} !important; }`)
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="color-scheme" content="light dark" />
<meta name="supported-color-schemes" content="light dark" />
<style>
  /* Gradient pins must ALSO live in a class: Gmail Android corrupts
     inline-only gradients (email-bugs #135). Pinned surfaces are text-free. */
  .gp-purple { background-image: linear-gradient(${PURPLE}, ${PURPLE}); }
  .gp-lime { background-image: linear-gradient(${LIME}, ${LIME}); }
  /* Real dark mode for clients that honor it (Apple Mail, Outlook): the
     hand-authored night edition — deep canvas, lime chips/CTAs, vivid
     category hues. Gmail ignores this block entirely; there the authored
     palette is DESIGNED to invert into the night edition on its own. */
  @media (prefers-color-scheme: dark) {
    .dm-page { background: #0a0620 !important; }
    .dm-card { background: #0f0a2a !important; border-color: #7668c2 !important; }
    .dm-edname { color: #f0ecff !important; }
    .dm-date { color: #9b93a8 !important; }
    .dm-intro { color: #c4bdd3 !important; }
    .dm-title { color: #f0ecff !important; }
    .dm-sum { color: #b6aecf !important; }
    .dm-byline { color: #9e8cff !important; }
    .dm-cell { border-color: #7668c2 !important; }
    .dm-chip { background: ${LIME} !important; color: ${NAVY} !important; }
    .dm-btn { background: ${LIME} !important; color: ${NAVY} !important; }
    .dm-link { color: ${LIME} !important; }
    .dm-kicker { color: #9e8cff !important; }
    .dm-ctabtn { color: ${LIME} !important; border-color: ${LIME} !important; }
${nightCatRules}
  }
</style>
</head>
<body style="margin:0;padding:0;">
<!-- designator digest -->
<!-- Preheader: the inbox preview line after the subject. Lists the next
     stories so the preview pitches the edition instead of repeating the
     wordmark's alt text. Hidden in the opened email. -->
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${CARD_BG};opacity:0;">${esc(
  [note?.lead, articles.slice(1, 4).map((a) => a.title).join(" · ")].filter(Boolean).join(" ")
)}&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="dm-page" style="background:${PAGE_BG};padding:16px 8px;">
  <tr>
    <td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="dm-card" style="max-width:600px;width:100%;background:${CARD_BG};border:3px solid ${NAVY};">
        <!-- Header band: gradient-pinned purple, image-only content — the one
             surface that stays brand-exact in every client and mode. -->
        <tr>
          <td class="gp-purple" align="center" style="background-color:${PURPLE};background-image:linear-gradient(${PURPLE},${PURPLE});padding:24px;">
            <img src="${WORDMARK_URL}" width="280" height="61" alt="designator" style="display:block;border:0;max-width:100%;height:auto;color:${CREAM};font-family:${MONO};font-size:24px;font-weight:bold;" />
          </td>
        </tr>
        <!-- Pinned lime keyline (text-free): exact lime everywhere. -->
        <tr>
          <td class="gp-lime" style="background-color:${LIME};background-image:linear-gradient(${LIME},${LIME});height:4px;line-height:4px;font-size:0;">&nbsp;</td>
        </tr>
        <!-- Edition identity lives on the CARD (unpinned): navy inverts into
             the night-lavender family, which reads designed, not accidental. -->
        <tr>
          <td style="padding:20px 24px 0;">
            <div class="dm-kicker" style="font-family:${MONO};font-size:11px;line-height:1;font-weight:bold;letter-spacing:1.5px;color:${PURPLE};">${weekly ? "THIS WEEK ON DESIGNATOR" : "TODAY'S EDITION"} &nbsp;·&nbsp; ${esc(dateLabel.toUpperCase())}</div>
            <div class="dm-edname" style="font-family:${SANS};font-size:22px;line-height:1.25;font-weight:bold;color:${NAVY};margin-top:6px;">${esc(editionName)}</div>
          </td>
        </tr>
${
  note
    ? `        <!-- One-off note to readers (DAY_NOTES) -->
        <tr>
          <td style="padding:16px 24px 0;">
            <p class="dm-intro" style="font-family:${SANS};font-size:15px;line-height:1.55;color:${INTRO};margin:0;"><b>${esc(note.lead)}</b> ${esc(note.body)}</p>
          </td>
        </tr>
`
    : ""
}        <!-- Intro line (keeps the email from being 100% links) -->
        <tr>
          <td style="padding:16px 24px 20px;">
            <p class="dm-intro" style="font-family:${SANS};font-size:15px;line-height:1.55;color:${INTRO};margin:0;">${
              weekly
                ? `Good morning. Here are the week's ${articles.length} best design stories, picked from ${SOURCES.length} sources, for a slow Saturday read.`
                : `Good morning. Here are today's ${articles.length} best design stories, picked from ${SOURCES.length} sources and summarised so you can catch up in five minutes.`
            }</p>
          </td>
        </tr>
        <!-- Stories -->
        ${rows}
        <!-- Share ask: word of mouth is the main way a daily briefing grows. -->
        <tr>
          <td class="dm-cell" style="padding:22px 24px 24px;border-top:2px solid ${NAVY};">
            <p class="dm-sum" style="font-family:${SANS};font-size:15px;line-height:1.55;color:${GRAY};margin:0;">Know a designer who'd like this? Forward this email, or send them ${weekly ? "the site" : "today's edition"}:</p>
            <div style="height:10px;line-height:10px;font-size:0;">&nbsp;</div>
            <a href="${esc(shareUrl)}" class="dm-title" style="font-family:${MONO};font-size:14px;font-weight:bold;color:${PURPLE};text-decoration:underline;">${esc(shareLabel)}</a>
          </td>
        </tr>
        <!-- CTA band: unpinned navy — inverts to a lavender callout card. -->
        <tr>
          <td align="center" style="background:${NAVY};padding:24px;">
            <a href="${esc(utm(weekly ? `${SITE}/archive` : SITE, weekly ? "weekly-archive" : "full-edition"))}" class="dm-ctabtn" style="font-family:${MONO};font-size:14px;font-weight:bold;color:${CREAM};border:2px solid ${CREAM};padding:12px 20px;text-decoration:none;display:inline-block;">${weekly ? "See this week's editions" : "See today's full edition"}&nbsp;→</a>
          </td>
        </tr>
        <!-- Pinned lime keyline above the footer -->
        <tr>
          <td class="gp-lime" style="background-color:${LIME};background-image:linear-gradient(${LIME},${LIME});height:4px;line-height:4px;font-size:0;">&nbsp;</td>
        </tr>
        <!-- Footer: unpinned navy, solid colors only. -->
        <tr>
          <td style="background:${NAVY};padding:18px 24px;">
            <p style="font-family:${MONO};font-size:12px;line-height:1.7;color:#e3def0;margin:0;">
              You're getting this because you subscribed to <a href="${SITE}" style="color:${CREAM};font-weight:bold;text-decoration:none;">Designator</a>${weekly ? ": the week's best design stories, every Saturday" : ", the daily briefing for product designers"}.<br />
              ${
                weekly
                  ? `Want it every morning? <a href="${FREQ_PLACEHOLDER}" style="color:${CREAM};font-weight:bold;text-decoration:underline;">Switch to daily</a>`
                  : `Too much email? <a href="${FREQ_PLACEHOLDER}" style="color:${CREAM};font-weight:bold;text-decoration:underline;">Switch to weekly</a> (Saturdays, the week's best 7).`
              }<br />
              <a href="${UNSUB_PLACEHOLDER}" style="color:${CREAM};text-decoration:underline;">Unsubscribe</a>
              &nbsp;·&nbsp; <a href="${SITE}" style="color:${CREAM};text-decoration:underline;">designatorapp.com</a>
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

/**
 * Welcome email — same visual language as the digest (mono type, gradient-
 * pinned purple band with the pixel wordmark, porcelain card, lime keylines,
 * navy footer, and the same prefers-color-scheme dark edition). Shares the
 * digest's palette constants so the two never drift.
 */
export function renderWelcomeEmail(
  opts: { returning?: boolean; confirmUrl?: string; weekly?: boolean } = {}
): {
  subject: string;
  html: string;
  text: string;
} {
  // With confirmUrl this is the double opt-in email: same welcome, but the
  // main button confirms the address. Nothing is sent to the address again
  // until that link is opened.
  const confirm = opts.confirmUrl;
  const heading = confirm
    ? "One tap and you're in."
    : opts.returning
      ? "Welcome back."
      : "You're in.";
  const subject = confirm
    ? "✦ Confirm your email for Designator"
    : opts.returning
      ? "✦ Welcome back to Designator"
      : "✦ Welcome to Designator";
  const weekly = !!opts.weekly;
  const nextLine = confirm
    ? weekly
      ? "Tap the button to confirm it's you. Your first weekly email lands on Saturday morning."
      : "Tap the button to confirm it's you. Your first edition lands the next morning."
    : "Your first edition lands tomorrow morning. Today's is already live.";
  const what = weekly
    ? "Every Saturday morning you'll get Designator: the week's 7 best design and product stories, summarized for a slow weekend read."
    : "Each morning you'll get Designator: the day's best design and product stories, summarized so you can catch up in five minutes.";
  const btnHref = confirm ?? SITE;
  const btnLabel = confirm ? "Confirm my email" : "Read today's edition";

  const text = [
    `${heading} ✦`,
    "",
    what,
    "",
    ...(confirm
      ? [weekly ? "Confirm it's you, and your first weekly email lands on Saturday:" : "Confirm it's you, and your first edition lands the next morning:", confirm]
      : ["Your first edition lands tomorrow morning. Today's is already live:", SITE]),
    "",
    ...(confirm ? ["Didn't sign up? Ignore this and you won't hear from us.", ""] : []),
    "One question: which design source do you read that Designator should",
    "add? Just hit reply. I read every one.",
    "",
    "P.S. If this lands in Spam or Promotions, drag it to your Primary inbox",
    "so you don't miss an edition.",
    "",
    "Aditya, Confused Designer",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="color-scheme" content="light dark" />
<meta name="supported-color-schemes" content="light dark" />
<style>
  .gp-purple { background-image: linear-gradient(${PURPLE}, ${PURPLE}); }
  .gp-lime { background-image: linear-gradient(${LIME}, ${LIME}); }
  @media (prefers-color-scheme: dark) {
    .dm-page { background: #0a0620 !important; }
    .dm-card { background: #0f0a2a !important; border-color: #7668c2 !important; }
    .dm-title { color: #f0ecff !important; }
    .dm-sum { color: #c4bdd3 !important; }
    .dm-foot { color: #9e8cff !important; }
    .dm-ctabtn { background: ${LIME} !important; color: ${NAVY} !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="dm-page" style="background:${PAGE_BG};padding:16px 8px;">
  <tr>
    <td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="dm-card" style="max-width:600px;width:100%;background:${CARD_BG};border:3px solid ${NAVY};">
        <tr>
          <td class="gp-purple" align="center" style="background-color:${PURPLE};background-image:linear-gradient(${PURPLE},${PURPLE});padding:24px;">
            <img src="${WORDMARK_URL}" width="280" height="61" alt="designator" style="display:block;border:0;max-width:100%;height:auto;color:${CREAM};font-family:${MONO};font-size:24px;font-weight:bold;" />
          </td>
        </tr>
        <tr>
          <td class="gp-lime" style="background-color:${LIME};background-image:linear-gradient(${LIME},${LIME});height:4px;line-height:4px;font-size:0;">&nbsp;</td>
        </tr>
        <tr>
          <td style="padding:26px 24px 8px;">
            <div class="dm-title" style="font-family:${SANS};font-size:24px;line-height:1.25;font-weight:bold;color:${NAVY};">${heading} <span style="color:${PURPLE};">✦</span></div>
          </td>
        </tr>
        <tr>
          <td style="padding:12px 24px 0;">
            <p class="dm-sum" style="font-family:${SANS};font-size:15px;line-height:1.55;color:${GRAY};margin:0 0 14px;">${what}</p>
            <p class="dm-sum" style="font-family:${SANS};font-size:15px;line-height:1.55;color:${GRAY};margin:0 0 20px;">${nextLine}</p>
          </td>
        </tr>
        <tr>
          <td style="padding:0 24px 22px;">
            <a href="${btnHref}" class="dm-ctabtn" style="font-family:${MONO};font-size:14px;font-weight:bold;color:${NAVY};background:${LIME};padding:12px 20px;border:2px solid ${NAVY};text-decoration:none;display:inline-block;">${btnLabel}&nbsp;→</a>${
  confirm
    ? `<p class="dm-sum" style="font-family:${SANS};font-size:13px;line-height:1.55;color:${GRAY};margin:12px 0 0;">Didn't sign up? Ignore this and you won't hear from us.</p>`
    : ""
}
          </td>
        </tr>
        <tr>
          <td style="padding:0 24px 18px;">
            <p class="dm-sum" style="font-family:${SANS};font-size:15px;line-height:1.55;color:${GRAY};margin:0;"><strong style="color:${NAVY};" class="dm-title">One question:</strong> which design source do you read that Designator should add? Just hit reply. I read every one.</p>
          </td>
        </tr>
        <tr>
          <td style="padding:0 24px 26px;">
            <p class="dm-sum" style="font-family:${SANS};font-size:13px;line-height:1.55;color:${GRAY};margin:0;">P.S. If this lands in Spam or Promotions, drag it to your Primary inbox so you don't miss an edition.</p>
          </td>
        </tr>
        <tr>
          <td style="background:${NAVY};padding:16px 24px;">
            <p class="dm-foot" style="font-family:${MONO};font-size:12px;line-height:1;color:${CREAM};margin:0;">Aditya, Confused Designer</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { subject, html, text };
}

/* ------------------------------------------------------------------ *
 * Send                                                                *
 * ------------------------------------------------------------------ */

/** Editorial day key — the digest is a per-IST-day broadcast. */
/**
 * Idempotency guard (digest_log, migration 0003): exactly one broadcast per
 * IST day, no matter how many times the send path is invoked — the pipeline,
 * a manual recovery, and the external watchdog can all call it safely.
 * Deploy-safe: if the table doesn't exist yet, reads/writes fail soft and the
 * behavior is exactly the pre-guard behavior.
 */
async function digestAlreadySentToday(log: Logger): Promise<boolean> {
  try {
    const svc = createServiceClient();
    const { data, error } = await svc
      .from("digest_log")
      .select("send_date")
      .eq("send_date", istToday())
      .maybeSingle();
    if (error) throw error;
    return !!data;
  } catch (err) {
    log.warn("digest_log read failed (run migration 0003?)", {
      error: (err as Error).message,
    });
    return false;
  }
}

/**
 * Subscriber-drop alarm. Compares today's recipient count with the most
 * recent earlier send in digest_log and emails the admin if the list shrank
 * sharply (a wiped table, a bad migration, a bounce storm). Thresholds keep
 * it quiet at small scale: at least 2 fewer AND at least 20% fewer.
 */
async function checkSubscriberDrop(recipients: number, log: Logger): Promise<void> {
  try {
    const svc = createServiceClient();
    const { data, error } = await svc
      .from("digest_log")
      .select("send_date, recipients")
      .lt("send_date", istToday())
      .order("send_date", { ascending: false })
      .limit(1);
    if (error || !data?.[0]) return;
    const prev = data[0].recipients as number;
    const drop = prev - recipients;
    if (drop >= 2 && drop / prev >= 0.2) {
      log.warn("subscriber drop", { prev, now: recipients });
      await sendAdminAlert({
        subject: `[Designator] Subscribers dropped ${prev} → ${recipients}`,
        body:
          `Today's digest went to ${recipients} subscribers, down from ${prev} on ${data[0].send_date}.\n\n` +
          `Check the Supabase subscribers table (status / unsub_reason) for what changed: ` +
          `a burst of 'bounced' or 'complained' points at deliverability; missing rows point at data loss.`,
      });
    }
  } catch (err) {
    log.warn("subscriber drop check failed", { error: (err as Error).message });
  }
}

async function recordDigestSent(
  recipients: number,
  storyCount: number,
  log: Logger
): Promise<void> {
  await checkSubscriberDrop(recipients, log);
  try {
    const svc = createServiceClient();
    const { error } = await svc.from("digest_log").upsert(
      { send_date: istToday(), recipients, story_count: storyCount },
      { onConflict: "send_date" }
    );
    if (error) throw error;
  } catch (err) {
    log.warn("digest_log write failed (run migration 0003?)", {
      error: (err as Error).message,
    });
  }
}

export type SendDigestResult = {
  sent: boolean;
  count: number;
  subject?: string;
  reason?: string;
  /** Which relaxation pass filled the quota (1 = strict 24h). */
  pass?: number;
  /** Delivery channel (always resend now). */
  via?: "resend";
  /** How many addresses the digest went to (Resend path). */
  recipients?: number;
  /** Populated on Resend failures. */
  resend?: { status: number; detail: string };
};

/**
 * Active subscriber emails from our own Supabase `subscribers` table
 * (status = 'active').
 */
async function fetchActiveSubscribers(log: Logger, kind: Frequency = "daily"): Promise<string[]> {
  try {
    const svc = createServiceClient();
    let rows: { email?: string; frequency?: string | null }[] | null;
    const res = await svc.from("subscribers").select("email, frequency").eq("status", "active");
    rows = res.data;
    let error = res.error;
    // Before migration 0016 there is no frequency column: everyone is daily.
    if (error && /frequency/.test(error.message)) {
      if (kind === "weekly") return [];
      const old = await svc.from("subscribers").select("email").eq("status", "active");
      rows = old.data;
      error = old.error;
    }
    if (error) throw error;
    const data = rows;
    const out: string[] = [];
    for (const r of data ?? []) {
      const f = (r as { frequency?: string | null }).frequency === "weekly" ? "weekly" : "daily";
      if (f !== kind) continue;
      const email = String((r as { email?: string }).email ?? "").toLowerCase();
      // Skip malformed / reserved test domains — one bad address makes Resend
      // 422 the whole batch it lands in.
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
      if (/@(example|test)\.(com|org|net)$|@example\./.test(email)) continue;
      out.push(email);
    }
    return [...new Set(out)];
  } catch (err) {
    log.error("subscriber fetch failed", { error: (err as Error).message });
    return [];
  }
}

/**
 * Deliver via Resend from our own verified domain — the same sender identity
 * as the welcome email, which already reaches inboxes. Per-recipient HMAC
 * unsubscribe link in the footer plus List-Unsubscribe headers (Gmail's
 * one-click), both strong deliverability signals.
 */
async function sendViaResend(
  resendKey: string,
  subject: string,
  htmlTemplate: string,
  recipients: string[],
  log: Logger,
  kind: Frequency = "daily"
): Promise<{ sentCount: number; failure?: { status: number; detail: string } }> {
  const from =
    process.env.RESEND_FROM_EMAIL ?? "Designator <hello@designatorapp.com>";
  const authHeaders = {
    Authorization: `Bearer ${resendKey}`,
    "Content-Type": "application/json",
  };
  const itemFor = (email: string) => {
    const unsub = unsubscribeUrl(email);
    return {
      from,
      to: [email],
      subject,
      html: htmlTemplate
        .split(UNSUB_PLACEHOLDER).join(unsub)
        .split(FREQ_PLACEHOLDER).join(frequencyUrl(email, kind === "daily" ? "weekly" : "daily")),
      headers: {
        "List-Unsubscribe": `<${unsub}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    };
  };

  let sentCount = 0;
  let failure: { status: number; detail: string } | undefined;
  // Resend's batch endpoint caps at 100 emails per call.
  for (let i = 0; i < recipients.length; i += 100) {
    const chunk = recipients.slice(i, i + 100);
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify(chunk.map(itemFor)),
    });
    if (res.ok) {
      sentCount += chunk.length;
      continue;
    }
    // Resend rejects a WHOLE batch if any single item fails validation — so
    // on failure, retry this chunk one address at a time. One bad subscriber
    // must never cost everyone else their edition.
    const detail = await res.text().catch(() => "");
    log.warn("resend batch rejected — retrying individually", {
      status: res.status,
      detail: detail.slice(0, 300),
    });
    for (const email of chunk) {
      const single = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify(itemFor(email)),
      });
      if (single.ok) {
        sentCount++;
      } else {
        const d = await single.text().catch(() => "");
        failure = { status: single.status, detail: d.slice(0, 300) };
        log.error("resend send failed for recipient", {
          email,
          status: single.status,
          detail: d.slice(0, 200),
        });
      }
    }
  }
  return { sentCount, failure };
}

/**
 * Build and send the daily digest. Selection: multi-pass relaxation (see
 * {@link PASSES}) with a floor of {@link DIGEST_MIN}; below
 * {@link DIGEST_HARD_MIN} the day is skipped.
 */
/**
 * One-off notes shown above the intro (and first in the inbox preview) on a
 * single IST day. Remove an entry once its day has passed.
 */
const DAY_NOTES: Record<string, { lead: string; body: string }> = {
  // The watchdog ran 21 h late and sent an early version at 04:12 IST.
  "2026-12-03": {
    lead: "Quick note from Aditya:",
    body:
      "a scheduling glitch sent you an early email at 4 AM, before today's stories were picked. Sorry for the wake-up. This one's the real edition, and it's fixed.",
  },
};

export async function runSendDigest(
  opts: {
    log?: Logger;
    dryRun?: boolean;
    /** Send the real rendered email to ONE address only (design review). */
    to?: string;
  } = {}
): Promise<SendDigestResult> {
  const log = opts.log ?? logger("newsletter.send");

  // One 48h fetch; the 24h strict pass filters in memory (fewer round trips
  // than querying per pass).
  const sb = createPublicClient();
  const now = Date.now();
  const since = new Date(now - 48 * 60 * 60 * 1000).toISOString();
  const { data, error } = await sb
    .from("articles")
    .select(
      "id, title, summary, original_url, category, read_minutes, published_at, thumbnail_url, is_must_read, sources(name, slug)"
    )
    .gte("published_at", since)
    // No summary filter: unsummarized fresh articles are eligible as a
    // last-resort backfill (see PASSES) so the morning digest never skips when
    // the rate-limited summarize backlog is behind. Summarized articles are
    // still strongly preferred — passes 1-4 require a summary; only the final
    // pass admits summary-less ones. Fetch more rows to compensate.
    .not("title", "is", null)
    .neq("title", "")
    .not("title", "ilike", "http%")
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(150);
  if (error) throw error;

  // Today's edition leads the email too: its top story first, then its
  // must-reads, so the email and the site open on the same stories (they were
  // picked separately, newest-first, until 2026-11-26).
  const { data: edition } = await sb
    .from("editions")
    .select("hero_article_id")
    .eq("edition_date", istToday())
    .maybeSingle();
  const heroId = edition?.hero_article_id ?? null;

  type Row = {
    id: string;
    thumbnail_url: string | null;
    is_must_read: boolean | null;
    title: string;
    summary: string | null;
    original_url: string;
    category: string;
    read_minutes: number | null;
    published_at: string | null;
    sources: { name: string; slug: string } | { name: string; slug: string }[] | null;
  };

  // On-brand candidates, all tiers (tier filtering happens per pass).
  const candidates: Candidate[] = [];
  for (const r of (data ?? []) as Row[]) {
    const src = Array.isArray(r.sources) ? r.sources[0] : r.sources;
    if (!src) continue;
    // Scheme guard: the URL becomes an href in the email — drop non-http(s).
    const safeUrl = safeHttpUrl(r.original_url);
    if (!safeUrl) continue;
    if (isOffBrand(r.title, r.original_url)) continue;
    const publishedMs = r.published_at ? Date.parse(r.published_at) : NaN;
    if (!Number.isFinite(publishedMs)) continue;
    candidates.push({
      id: r.id,
      thumbnail: r.thumbnail_url,
      rank: r.id === heroId ? 0 : r.is_must_read ? 1 : 2,
      title: r.title,
      summary: r.summary ?? "",
      url: safeUrl,
      category: r.category,
      readMinutes: r.read_minutes,
      srcName: src.name,
      srcSlug: src.slug,
      tier: sourcePriority(src.slug),
      publishedMs,
    });
  }
  // Today's top story, then must-reads, then tier 1 first; recency order is
  // preserved within each group (stable sort).
  candidates.sort((a, b) => a.rank - b.rank || a.tier - b.tier);

  const { selected, pass } = selectDigestArticles(candidates, now);

  // Stage log: how the funnel narrowed and how hard we had to relax. Makes
  // thin days diagnosable from Vercel logs instead of a silent 2-story email.
  log.info("digest selection", {
    fetched: (data ?? []).length,
    eligible: candidates.length,
    selected: selected.length,
    pass,
  });

  if (selected.length < DIGEST_HARD_MIN) {
    log.warn("digest skipped — too few articles after all passes", {
      count: selected.length,
    });
    return {
      sent: false,
      count: selected.length,
      pass,
      reason: "too few articles",
    };
  }
  if (selected.length < DIGEST_MIN) {
    log.warn(`digest thin — only ${selected.length} articles after all passes`);
  }

  // IST editorial day, written the way the site writes it (26 November).
  const isoDate = istToday();
  const dateLabel = new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-GB", {
    // Short ("3 DEC 2026"): the long weekday+date wrapped onto two lines on phones.
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  // Test sends get a UNIQUE subject (time-stamped) — a same-subject test
  // threads into the previous one, and Gmail then trims the near-identical
  // body as "quoted content", which renders as an empty-looking email.
  const testStamp = new Date().toISOString().slice(11, 16).replace(":", "");
  // Lead with the story, not the date: the inbox line is the email's only
  // pitch. "✦ <lead headline> + 6 more" (headline trimmed to stay readable).
  const lead = selected[0]?.title.trim() ?? "";
  const leadShort = lead.length > 70 ? `${lead.slice(0, 67).trimEnd()}…` : lead;
  const baseSubject = `✦ ${leadShort} + ${selected.length - 1} more`;
  const subject = opts.to ? `${baseSubject} · test ${testStamp}` : baseSubject;
  const html = renderDigestHtml(
    selected.map((c) => ({
      title: c.title,
      summary: c.summary,
      url: c.url,
      sourceName: c.srcName,
      category: c.category,
      readMinutes: c.readMinutes,
      thumbnailUrl: c.thumbnail && !MOSAIC_SOURCE_SLUGS.has(c.srcSlug) ? safeHttpUrl(c.thumbnail) : null,
    })),
    getEditionName(isoDate),
    dateLabel,
    `${SITE}/edition/${istToday()}`,
    DAY_NOTES[istToday()] ?? null
  );

  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) {
    log.error("digest cannot send — RESEND_API_KEY not set");
    return { sent: false, count: selected.length, subject, pass, reason: "no resend key" };
  }

  // Design-review send: the real rendered email to ONE address, never the list.
  if (opts.to && !opts.dryRun) {
    const { sentCount, failure } = await sendViaResend(
      resendKey,
      subject,
      html,
      [opts.to.toLowerCase()],
      log
    );
    log.info("digest test send", { to: opts.to, ok: sentCount === 1 });
    return sentCount === 1
      ? { sent: true, count: selected.length, subject, pass, via: "resend", recipients: 1, reason: "test send" }
      : { sent: false, count: selected.length, subject, pass, via: "resend", reason: "resend error", resend: failure };
  }

  // Dry run: selection + rendering ran for real; nothing sent. Reports the
  // live recipient count from our own list.
  if (opts.dryRun) {
    const recipients = (await fetchActiveSubscribers(log)).length;
    log.info("digest dry run — send skipped", {
      count: selected.length, subject, pass, recipients,
      sources: selected.map((c) => c.srcSlug),
    });
    return { sent: false, count: selected.length, subject, pass, via: "resend", recipients, reason: "dry run" };
  }

  // Idempotency: exactly one real broadcast per IST day (digest_log).
  if (await digestAlreadySentToday(log)) {
    log.info("digest already sent today — skipping duplicate send");
    return { sent: false, count: selected.length, subject, pass, via: "resend", reason: "already sent today" };
  }

  // Broadcast via Resend from our verified domain, to our active list.
  const recipients = await fetchActiveSubscribers(log);
  if (recipients.length === 0) {
    log.warn("digest skipped — no active subscribers");
    return { sent: false, count: selected.length, subject, pass, via: "resend", reason: "no subscribers" };
  }
  const { sentCount, failure } = await sendViaResend(resendKey, subject, html, recipients, log);
  if (sentCount === 0) {
    return { sent: false, count: selected.length, subject, pass, via: "resend", reason: "resend error", resend: failure };
  }
  await recordDigestSent(sentCount, selected.length, log);
  log.info("digest sent via resend", { count: selected.length, subject, pass, recipients: sentCount });
  return { sent: true, count: selected.length, subject, pass, via: "resend", recipients: sentCount };
}

/* ------------------------------------------------------------------ *
 * Weekly email (canvas 9D + 9F, 2026-12-24)                           *
 * ------------------------------------------------------------------ */

/** Saturday on the IST calendar: the weekly goes out with that morning's run. */
export function isWeeklyDay(now: number = Date.now()): boolean {
  return new Date(now + IST_OFFSET_MS).getUTCDay() === 6;
}

async function weeklyAlreadySent(log: Logger): Promise<boolean> {
  try {
    const { data, error } = await createServiceClient()
      .from("weekly_digest_log")
      .select("send_date")
      .eq("send_date", istToday())
      .maybeSingle();
    if (error) throw error;
    return !!data;
  } catch (err) {
    // No table yet (migration 0016) = no weekly subscribers either; the
    // recipient query returns none, so nothing can double-send.
    log.warn("weekly_digest_log read failed (run migration 0016?)", { error: (err as Error).message });
    return false;
  }
}

/**
 * The Saturday email for readers who chose weekly: the week's best 7. Heroes
 * and editor's picks of the last 7 editions lead, then tier 1 sources; same
 * caps as the daily (2 per category and source, 2 AI-themed at most).
 * Runs on the morning pipeline; does nothing on other days unless forced.
 */
export async function runSendWeekly(
  opts: { log?: Logger; dryRun?: boolean; to?: string; force?: boolean } = {}
): Promise<SendDigestResult> {
  const log = opts.log ?? logger("newsletter.weekly");
  if (!opts.force && !opts.dryRun && !opts.to && !isWeeklyDay()) {
    return { sent: false, count: 0, reason: "not saturday" };
  }

  const sb = createPublicClient();
  const now = Date.now();
  const since = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  const [{ data, error }, { data: eds }] = await Promise.all([
    sb
      .from("articles")
      .select("id, title, summary, original_url, category, read_minutes, published_at, thumbnail_url, is_must_read, sources(name, slug)")
      .gte("published_at", since)
      .not("summary", "is", null)
      .neq("summary", "")
      .not("title", "is", null)
      .neq("title", "")
      .not("title", "ilike", "http%")
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(500),
    sb.from("editions").select("hero_article_id, editors_pick_id").gte("edition_date", istToday(now - 7 * 24 * 60 * 60 * 1000)),
  ]);
  if (error) throw error;
  const picked = new Set<string>();
  for (const e of eds ?? []) {
    if (e.hero_article_id) picked.add(e.hero_article_id);
    if (e.editors_pick_id) picked.add(e.editors_pick_id);
  }

  type Row = {
    id: string;
    thumbnail_url: string | null;
    title: string;
    summary: string | null;
    original_url: string;
    category: string;
    read_minutes: number | null;
    published_at: string | null;
    sources: { name: string; slug: string } | { name: string; slug: string }[] | null;
  };
  const candidates: Candidate[] = [];
  for (const r of (data ?? []) as Row[]) {
    const src = Array.isArray(r.sources) ? r.sources[0] : r.sources;
    if (!src) continue;
    const safeUrl = safeHttpUrl(r.original_url);
    if (!safeUrl || isOffBrand(r.title, r.original_url)) continue;
    const publishedMs = r.published_at ? Date.parse(r.published_at) : NaN;
    if (!Number.isFinite(publishedMs)) continue;
    candidates.push({
      id: r.id,
      thumbnail: r.thumbnail_url,
      rank: picked.has(r.id) ? 0 : 2,
      title: r.title,
      summary: r.summary ?? "",
      url: safeUrl,
      category: r.category,
      readMinutes: r.read_minutes,
      srcName: src.name,
      srcSlug: src.slug,
      tier: sourcePriority(src.slug),
      publishedMs,
    });
  }
  candidates.sort((a, b) => a.rank - b.rank || a.tier - b.tier);
  const { selected, pass } = selectDigestArticles(candidates, now, WEEKLY_PASSES);
  log.info("weekly selection", { eligible: candidates.length, selected: selected.length, pass });
  if (selected.length < DIGEST_HARD_MIN) {
    return { sent: false, count: selected.length, pass, reason: "too few articles" };
  }

  const isoDate = istToday(now);
  const dateLabel = new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const lead = selected[0]?.title.trim() ?? "";
  const leadShort = lead.length > 60 ? `${lead.slice(0, 57).trimEnd()}…` : lead;
  const testStamp = new Date().toISOString().slice(11, 16).replace(":", "");
  const baseSubject = `✦ This week: ${leadShort} + ${selected.length - 1} more`;
  const subject = opts.to ? `${baseSubject} · test ${testStamp}` : baseSubject;
  const html = renderDigestHtml(
    selected.map((c) => ({
      title: c.title,
      summary: c.summary,
      url: c.url,
      sourceName: c.srcName,
      category: c.category,
      readMinutes: c.readMinutes,
      thumbnailUrl: c.thumbnail && !MOSAIC_SOURCE_SLUGS.has(c.srcSlug) ? safeHttpUrl(c.thumbnail) : null,
    })),
    `The week's best ${selected.length}`,
    dateLabel,
    SITE,
    null,
    "weekly"
  );

  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) return { sent: false, count: selected.length, subject, pass, reason: "no resend key" };

  if (opts.to && !opts.dryRun) {
    const { sentCount, failure } = await sendViaResend(resendKey, subject, html, [opts.to.toLowerCase()], log, "weekly");
    return sentCount === 1
      ? { sent: true, count: selected.length, subject, pass, via: "resend", recipients: 1, reason: "test send" }
      : { sent: false, count: selected.length, subject, pass, via: "resend", reason: "resend error", resend: failure };
  }
  if (opts.dryRun) {
    const recipients = (await fetchActiveSubscribers(log, "weekly")).length;
    return { sent: false, count: selected.length, subject, pass, via: "resend", recipients, reason: "dry run" };
  }
  if (await weeklyAlreadySent(log)) {
    return { sent: false, count: selected.length, subject, pass, via: "resend", reason: "already sent today" };
  }
  const recipients = await fetchActiveSubscribers(log, "weekly");
  if (recipients.length === 0) {
    return { sent: false, count: selected.length, subject, pass, via: "resend", reason: "no subscribers" };
  }
  const { sentCount, failure } = await sendViaResend(resendKey, subject, html, recipients, log, "weekly");
  if (sentCount === 0) {
    return { sent: false, count: selected.length, subject, pass, via: "resend", reason: "resend error", resend: failure };
  }
  try {
    await createServiceClient()
      .from("weekly_digest_log")
      .upsert({ send_date: isoDate, recipients: sentCount, story_count: selected.length }, { onConflict: "send_date" });
  } catch (err) {
    log.warn("weekly_digest_log write failed", { error: (err as Error).message });
  }
  log.info("weekly sent", { count: selected.length, recipients: sentCount });
  return { sent: true, count: selected.length, subject, pass, via: "resend", recipients: sentCount };
}
