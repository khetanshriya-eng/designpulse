/**
 * Is a headline about AI itself (models, assistants, agents, AI companies)?
 * Used to keep the page a design briefing: AI-themed stories arrive through
 * design sources too, and a first visit read the site as AI news when they
 * filled every section (2026-11-26 audit). Deliberately headline-only and
 * conservative: "design systems" or "AI-assisted research" in a UX piece
 * still count, which is the point: they're capped, not hidden.
 */
const AI_TERMS =
  /\b(ai|a\.i\.|agi|llms?|gpt[-\s]?\d*|chatgpt|claude|gemini|copilot|openai|anthropic|deepmind|mistral|llama|agents?|agentic|genai|machine learning|neural)\b/i;

/**
 * Practical AI is let through (2026-12-11, from the survey): 16 of 19 readers
 * say there's too much AI, yet the AI they actually share is how it shows up
 * in their tools ("Figma MCP with Claude", Photoshop's new features, an AI
 * workflow). So an AI headline that names a design tool is not capped, unless
 * it's neither a how-to nor a change readers can use in the tool, or it's about
 * a model or AI company ("OpenAI's new model comes to Figma", "Figma's most
 * AI-forward markets" stay capped; "How to use Figma's MCP with Claude",
 * "The Figma agent is now available in FigJam" don't).
 */
const DESIGN_TOOLS =
  /\b(figma|figjam|adobe|photoshop|illustrator|indesign|lightroom|firefly|after effects|premiere|framer|canva|sketch|penpot|procreate|spline|webflow|rive|affinity|protopie|uizard|relume)\b/i;
const MODEL_TALK =
  /\b(openai|anthropic|deepmind|mistral|llama|gpt[-\s]?\d*|chatgpt|gemini|agi|llms?|model|funding|raises|valuation|ceo)\b/i;
const HOW_TO =
  /\b(how (to|i)|using|use|workflow|tutorial|guide|tips?|tricks?|step[- ]by[- ]step|walkthrough|mcp|plugins?|explained|hands[- ]on|in practice)\b/i;

/** A change inside the tool readers can use: a feature, an update, a launch. */
const TOOL_CHANGE =
  /\b(updates?|new|now (available|in|on)|introduc\w*|launch\w*|ships?|adds?|features?|manage|toolkit|what'?s new|release notes)\b/i;

export function isPracticalAi(title: string): boolean {
  if (!DESIGN_TOOLS.test(title)) return false;
  if (HOW_TO.test(title)) return true;
  return TOOL_CHANGE.test(title) && !MODEL_TALK.test(title);
}

/**
 * Fit for "In your tools": names a design tool and is practical. How-tos rank
 * first; a tool change counts only when it isn't AI talk ("New tools replacing
 * old workflows with AI!" was the first pick, 2026-12-23: the noise readers
 * asked us to cut). 0 = not a fit.
 */
export function toolTipScore(title: string): number {
  if (!DESIGN_TOOLS.test(title)) return 0;
  if (HOW_TO.test(title)) return 2;
  if (TOOL_CHANGE.test(title) && !MODEL_TALK.test(title) && !AI_TERMS.test(title)) return 1;
  return 0;
}

/** The design tool a headline names, in its usual spelling ("Figma"), or null. */
const TOOL_NAMES: Record<string, string> = {
  figjam: "FigJam", indesign: "InDesign", "after effects": "After Effects", protopie: "ProtoPie", webflow: "Webflow",
};
export function toolName(title: string): string | null {
  const m = title.match(DESIGN_TOOLS);
  if (!m) return null;
  const k = m[1].toLowerCase();
  return TOOL_NAMES[k] ?? k.charAt(0).toUpperCase() + k.slice(1);
}

export function isAiThemed(title: string): boolean {
  return AI_TERMS.test(title) && !isPracticalAi(title);
}

/** YouTube Shorts and other clips: fine in lists, never the lead story. */
export function isShortClip(url: string): boolean {
  return /youtube\.com\/shorts\//i.test(url);
}

/**
 * "How they did it" (2026-12-24, canvas 10A). A case study: a real project
 * written up (brand identities, redesigns, "how we built"). Survey: a quarter
 * of readers asked for real cases of how someone solved a problem.
 */
const CASE_STUDY =
  /\bcase study\b|\bbrand identity\b|\bidentity (for|by)\b|\brebrand|\bredesign(ed)?\b|\breimagined\b|\bhow we (built|brought|designed|made|redesigned|rebuilt)\b|\bbehind the (design|scenes)\b/i;
export function isCaseStudy(title: string): boolean {
  return CASE_STUDY.test(title) && !isAiThemed(title);
}
export function caseStudyKind(title: string): "Brand" | "UX" | null {
  if (/\bbrand|identity|packaging|typography|logo\b/i.test(title)) return "Brand";
  if (/\bux\b|\bui\b|app|website|product|redesign/i.test(title)) return "UX";
  return null;
}

/** Designer interview sources; titles look like "Name Surname - topic". */
export const INTERVIEW_SOURCES = new Set(["yt-ridd", "designmatters", "designdetails"]);
export function isInterview(sourceSlug: string, title: string): boolean {
  if (!INTERVIEW_SOURCES.has(sourceSlug)) return false;
  if (/^dive radio\b/i.test(title)) return false;
  return /^[A-Z][\w.'’-]+(?: [A-Z][\w.'’-]+){1,2}\s*[-–—:|]\s/.test(title) || /\binterview|conversation with\b/i.test(title);
}
