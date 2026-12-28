/**
 * Off-brand content filter.
 *
 * Designator is "a daily briefing for product designers" — but high-volume
 * feeds (Wired, The Verge, 9to5Google) mix in deal roundups, gadget reviews,
 * and shopping listicles that read like a tech-store flyer. This module flags
 * those by title/URL pattern so they can be dropped from the feed.
 *
 * Used at three layers (defense in depth, no DB column required):
 *   1. fetch pipeline — blocked items are never inserted (the clean default);
 *   2. curation eligibility — can never become hero / must-read;
 *   3. display pool — hides any that slipped in before this filter existed.
 *
 * Pure + framework-free so it runs in the fetcher, the curator, and queries.
 */

const BLOCKED_TITLE_PATTERNS: RegExp[] = [
  /\bdeals?\b/i,
  /\bsale\b/i,
  /\bprime day\b/i,
  /\bblack friday\b/i,
  /\bcyber monday\b/i,
  /\bdiscount(s|ed)?\b/i,
  /\bcoupon\b/i,
  /\bhalf[- ]off\b/i,
  /\b\d+%\s*off\b/i,
  /\bbuy\s+(one|1)\s+get\b/i,
  /\bbest\s+\d+\s+/i, // "Best 29 deals", "Best 16 powders"
  /\bworth shopping\b/i,
  /\bworth buying\b/i,
  /\bgift guide\b/i,
  /\bon sale\b/i,
  /\b(save|grab)\s+\$?\d+/i, // "Save $50", "Grab 30"
];

const BLOCKED_URL_PATTERNS: RegExp[] = [
  /\/gallery\//i, // Wired listicle/product galleries
  /\/story\/[^/]*deal/i,
  /\/story\/[^/]*prime-day/i,
  /\/story\/[^/]*sale/i,
  /\/deals?\//i,
];

/**
 * True if the article looks like a deal / shopping / listicle item that
 * doesn't belong in a design briefing.
 */
export function isOffBrand(title: string | null, url: string | null): boolean {
  const t = title ?? "";
  for (const re of BLOCKED_TITLE_PATTERNS) if (re.test(t)) return true;
  const u = url ?? "";
  for (const re of BLOCKED_URL_PATTERNS) if (re.test(u)) return true;
  return false;
}

/**
 * Off-topic news filter (2026-12-28). The AI and tech feeds are general news
 * desks: two stories about border deaths ran in AI & Tools on the homepage.
 * Flags politics, crime, courts, war, deaths and medicine by headline.
 *
 * Only for the AI & Tools and Tech News categories: a design source writing
 * "The death of the design portfolio" is on topic and must not be touched.
 */
const HARD_NEWS: RegExp[] = [
  /\b(deaths?|dead|died|dies|killed|killings?|murder\w*|suicides?|victims?|casualt\w+|abuse[ds]?|assault\w*|shootings?|violence|violent|crimes?|criminals?)\b/i,
  /\b(borders? (deaths?|patrol|agents?|crossings?|security|wall)|immigra\w+|migrants?|deport\w*|refugees?)\b/i,
  /\b(trump|biden|putin|republicans?|democrats?|congress\w*|senat(e|ors?)|white house|parliament|elections?|lawmakers?|tariffs?|sanctions?|export controls?|NATO)\b/i,
  /\b(wars?|warfare|military|missiles?|weapons?|troops|ukraine|russian?|taiwan|gaza|israeli?|terror\w*|hostages?)\b(?! room)/i,
  /\b(lawsuits?|sue[sd]?|indict\w*|police|prisons?|jailed|warrantless|smuggling|unmasking)\b/i,
  /\b(cancer|vaccines?|tumou?rs?|epidemics?|pandemics?|overdoses?|clinical trials?)\b/i,
];
const NEWS_CATEGORIES = new Set(["ai-tools", "tech-news"]);

export function isOffTopic(title: string | null, category: string | null): boolean {
  if (!category || !NEWS_CATEGORIES.has(category)) return false;
  return HARD_NEWS.some((re) => re.test(title ?? ""));
}

/**
 * How well an AI headline fits a design briefing, for the AI & Tools section:
 * 2 = about design, making or interfaces; 1 = general interest; 0 = model
 * engineering, enterprise or lab science, which readers never opened.
 */
const FOR_MAKERS =
  /\b(design\w*|ui|ux|interfaces?|figma|adobe|canva|framer|photoshop|prototyp\w*|creative\w*|artists?|images?|photos?|videos?|3d|animations?|motion|fonts?|typograph\w*|websites?|web design|apps?|games?|browser|canvas|illustrat\w*|vibe[- ]?cod\w*|artifacts?)\b/i;
const TOO_TECHNICAL =
  /\b(fine[- ]?tun\w*|token(s|izers?| pooling)?|embeddings?|benchmarks?|leaderboard|inference|adapters?|distillation|reinforcement|post-training|training|datasets?|tabular|vllm|llama\.cpp|lora|nemotron|granite|olmo|molmo\w*|tpus?|gpus?|rtx|jetson|quantum|ssh|asr|speech|text-to-speech|robot\w*|sim2real|cryptograph\w*|encryption|cyber\w*|security|protein|physic\w*|molecul\w*|biolog\w*|scientists?|scientific|math|drug|financial|finance|law|legal|enterprises?|infrastructure|networks?|partner(s|ship)?|safety cases?|alignment|evaluations?|evals?|post-quantum|\d+(\.\d+)?b)\b/i;

export function designFit(title: string): 0 | 1 | 2 {
  if (TOO_TECHNICAL.test(title)) return 0;
  return FOR_MAKERS.test(title) ? 2 : 1;
}
