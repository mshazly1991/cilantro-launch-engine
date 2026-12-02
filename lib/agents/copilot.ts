/**
 * Station copilot (Pilot and Rollout, Level 1). Answers crew questions at the station from the approved
 * Training pack only, quoting it. If the pack doesn't cover the question it says so and points to the
 * trainer. It never invents a step, a standard or a food-safety answer.
 * Rule-based retrieval; with an API key, Claude may word the answer, but only lines it quotes word for word
 * from the pack are kept, and with none it falls back to the rule-based answer.
 */
import { aiConnected, askClaude, describeError } from "@/lib/agents/claude";

export interface PackLine {
  section: string;
  text: string;
}

export interface CopilotAnswer {
  kind: "quoted" | "not_covered";
  text: string;
  quotes: PackLine[];
  source: "ai" | "rules";
  model?: string;
  fallbackReason?: string;
}

export const NOT_COVERED = "The Training pack doesn't cover this. Ask your trainer or the shift manager; don't guess.";
const FOOD_SAFETY_NOT_COVERED =
  "The Training pack doesn't cover this, and it is a food-safety question. Stop and ask your trainer or the shift manager before serving.";

const STOP = new Set(
  "the a an and or of to in on for at is are do does did how what when where which who why can i we you it this that with my our your be should much many long".split(" "),
);

/** Food-safety words: these questions are answered only when the pack says it in so many words. */
const FOOD_SAFETY = ["allergen", "allergy", "allergic", "nut", "nuts", "gluten", "dairy", "lactose", "halal", "raw", "undercooked", "dropped", "floor", "sick", "ill", "mould", "mold", "expired", "contaminated", "safe", "pregnant"];

/** Plain crew words → the words the pack uses. */
const SYNONYMS: Record<string, string[]> = {
  make: ["build", "add"],
  build: ["add", "build"],
  steps: ["build", "add"],
  recipe: ["add", "build"],
  hot: ["temperature"],
  temp: ["temperature"],
  warm: ["temperature"],
  cold: ["temperature"],
  throw: ["discard", "shelf"],
  bin: ["discard", "shelf"],
  keep: ["shelf", "discard"],
  last: ["shelf", "discard"],
  expired: ["shelf", "discard"],
  old: ["shelf", "discard"],
  sell: ["selling", "tried"],
  say: ["selling", "script", "tried"],
  customer: ["selling", "tried"],
  machine: ["equipment"],
  tools: ["equipment"],
  weight: ["g", "weight"],
  grams: ["g"],
  size: ["weight", "volume", "ml"],
};

const clean = (s: string) =>
  s
    .replace(/\*\*/g, "")
    .replace(/^\s*(?:[-*]|\d+\.)\s+/, "")
    .replace(/\s+/g, " ")
    .trim();

export function parsePack(content: string): PackLine[] {
  const lines: PackLine[] = [];
  let section = "";
  for (const raw of content.split(/\r?\n/)) {
    const h = raw.match(/^#{1,3}\s+(.*)/);
    if (h) {
      section = clean(h[1]);
      continue;
    }
    const text = clean(raw);
    if (text) lines.push({ section, text });
  }
  return lines;
}

const words = (s: string): string[] => s.toLowerCase().match(/[a-z؀-ۿ]+/g) ?? [];

export function isFoodSafety(question: string): string[] {
  const w = new Set(words(question));
  return FOOD_SAFETY.filter((f) => w.has(f));
}

/** Rule-based: score each pack line by the question's words (and their pack synonyms). */
export function findInPack(question: string, content: string): CopilotAnswer {
  const lines = parsePack(content);
  const qWords = words(question).filter((w) => w.length > 1 && !STOP.has(w));
  const terms = new Set(qWords.flatMap((w) => [w, ...(SYNONYMS[w] ?? []), w.endsWith("s") ? w.slice(0, -1) : w]));
  const safety = isFoodSafety(question);
  const scored = lines
    .map((l, i) => {
      const lw = new Set(words(`${l.section} ${l.text}`));
      const hits = [...terms].filter((t) => lw.has(t)).length;
      return { l, i, hits };
    })
    .filter((s) => s.hits > 0);
  // A food-safety question needs a line that says it in so many words.
  const safe = safety.length ? scored.filter((s) => safety.some((f) => words(s.l.text).includes(f))) : scored;
  if (!safe.length) return { kind: "not_covered", text: safety.length ? FOOD_SAFETY_NOT_COVERED : NOT_COVERED, quotes: [], source: "rules" };
  const best = Math.max(...safe.map((s) => s.hits));
  let picked = safe.filter((s) => s.hits >= Math.max(1, best - 1));
  // "How do I make it?": the whole build section, in order.
  const top = picked.sort((a, b) => b.hits - a.hits)[0].l.section;
  const howToMake = ["make", "build", "steps", "recipe", "prepare"];
  if (/build|step/i.test(top) && qWords.some((w) => howToMake.includes(w))) {
    picked = scored.filter((s) => s.l.section === top);
  }
  const quotes = picked
    .sort((a, b) => a.i - b.i)
    .slice(0, 8)
    .map((s) => s.l);
  return { kind: "quoted", text: "From the Training pack:", quotes, source: "rules" };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, " ").trim();

export async function answerFromPack(question: string, content: string, productName: string): Promise<CopilotAnswer> {
  const rules = findInPack(question, content);
  if (!aiConnected()) return rules;
  try {
    const { text, model } = await askClaude(
      [
        `You are the station copilot for crew making "${productName}" at a Cilantro café.`,
        "Answer ONLY from the Training pack below. Never add a step, number, standard or food-safety advice that is not in it.",
        'First quote the pack lines you rely on, each on its own line starting with "> ", copied word for word.',
        "Then give a one- or two-sentence answer in plain English a new barista understands.",
        'If the pack does not answer the question, reply with exactly: NOT_COVERED',
      ].join("\n"),
      `Training pack:\n${content}\n\nCrew question: ${question}`,
    );
    if (/NOT_COVERED/.test(text)) return { ...rules, kind: "not_covered", quotes: [], text: rules.text === FOOD_SAFETY_NOT_COVERED || isFoodSafety(question).length ? FOOD_SAFETY_NOT_COVERED : NOT_COVERED, source: "ai", model };
    const packLines = parsePack(content);
    const quotes = text
      .split(/\r?\n/)
      .filter((l) => l.startsWith(">"))
      .map((l) => norm(clean(l.replace(/^>\s*/, ""))))
      .map((q) => packLines.find((p) => q.length > 3 && norm(p.text).includes(q)))
      .filter((p): p is PackLine => Boolean(p));
    // Nothing quoted word for word from the pack: don't trust the wording; use the rule-based answer.
    if (!quotes.length) return { ...rules, fallbackReason: "Claude's answer didn't quote the pack" };
    if (isFoodSafety(question).length && !quotes.some((q) => isFoodSafety(q.text).length)) return { ...rules, fallbackReason: "Food-safety answer not in the pack" };
    const answer = text
      .split(/\r?\n/)
      .filter((l) => !l.startsWith(">") && l.trim())
      .join(" ")
      .trim();
    return { kind: "quoted", text: answer || "From the Training pack:", quotes, source: "ai", model };
  } catch (e) {
    return { ...rules, fallbackReason: describeError(e) };
  }
}
