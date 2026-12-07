/**
 * The current one-question reader poll (homepage, below Latest). Change `id`
 * when the question changes so old votes don't mix with new ones and every
 * browser gets asked again.
 */
export const POLL = {
  id: "morning-first-2026-12",
  question: "What do you want first each morning?",
  options: [
    { id: "tools", label: "What changed in my tools" },
    { id: "inspiration", label: "Inspiration" },
    { id: "industry", label: "Industry and market news" },
    { id: "craft", label: "Deep reads on craft" },
  ],
} as const;

export type PollChoice = (typeof POLL.options)[number]["id"];

export function isPollChoice(v: unknown): v is PollChoice {
  return typeof v === "string" && POLL.options.some((o) => o.id === v);
}
