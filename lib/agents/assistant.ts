/**
 * "Ask the Launch Engine" assistant (every page, Level 1: read and explain). Server-only.
 * Two questions are answered by rules, from the records, and labelled "not AI": why is a launch blocked,
 * and what's waiting for me. Anything else goes to Claude when connected, with adaptive thinking over the same
 * role-scoped facts, inside the person's daily allowance (milestone 12: lib/rules/aiCost.ts);
 * without a key it says "AI not connected" instead of guessing. It never approves, vetoes, overrides,
 * edits a record or moves a gate, and it only uses what the viewer's role can see.
 */
import type { Idea, Launch, User } from "@/lib/types";
import { gateChecks, gateTitle, nextGate, requiredSeats, seatStatus, type GateContext } from "@/lib/rules/gates";
import { GATE_STATUS_LABEL, ROLE_LABEL, STAGE_LABEL } from "@/lib/labels";
import { financeStatus } from "@/lib/agents/finance";
import { isPickable } from "@/lib/rules/ideas";
import { waitingFor } from "@/lib/rules/waiting";
import { agentModel, aiConnected, askClaudeMetered, type AskMetered } from "@/lib/agents/claude";
import { capacityStatus } from "@/lib/rules/capacity";
import { marginPct } from "@/lib/rules/cost";
import { costUsd, estimateInputTokens, outputAllowance, usd, type TokenUsage } from "@/lib/rules/aiCost";

export interface AssistantWorld {
  launches: Launch[];
  ideas: Idea[];
  ctxFor: (l: Launch) => GateContext;
}

export interface AssistantAnswer {
  intent: "blocked" | "waiting" | "other";
  text: string;
  sources: string[];
  /** "capped": the daily AI allowance is used up (or an answer is still running). */
  kind: "rules" | "ai" | "not_connected" | "capped";
  model?: string;
  /** What this answer cost; present whenever Claude was called, even if it failed. */
  cost?: { model: string; usage: TokenUsage; costUsd: number };
  /** The viewer's allowance after this answer (AI questions only). */
  allowance?: { capUsd: number; spentUsd: number };
}

const LAUNCH_ID = /\bL-\d{3}\b/i;

export function detectIntent(q: string): AssistantAnswer["intent"] {
  const s = q.toLowerCase();
  if (/(waiting (for|on) me|my (tasks|to-?do|queue)|what do i (need|have)|for me today|on my plate|what should i do)/.test(s)) return "waiting";
  if (/(block|stuck|held up|why (can't|cannot|isn't|is not|won't)|what does .* (still )?need|what's missing|what is missing)/.test(s)) return "blocked";
  return "other";
}

/** The launch a question is about: an id in it, a name in it, or the page the viewer is on. */
export function findLaunch(q: string, launches: Launch[], pageLaunchId?: string): Launch | undefined {
  const id = q.match(LAUNCH_ID)?.[0].toUpperCase();
  if (id) return launches.find((l) => l.id === id);
  const s = q.toLowerCase();
  const named = launches.filter((l) => s.includes(l.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0];
  return named ?? launches.find((l) => l.id === pageLaunchId);
}

/** Why a launch can't move on: the next gate's failing checks, agent blocks and the gate's state. */
export function whyBlocked(l: Launch, ctx: GateContext): AssistantAnswer {
  const g = nextGate(l);
  const lines: string[] = [];
  const sources = [`${l.id} Launch Record (version ${l.version})`];
  if (!g || l.stage === "stopped" || l.stage === "retired") {
    lines.push(`**${l.name}** (${l.id}) is ${STAGE_LABEL[l.stage].toLowerCase()}. No gate is ahead of it.`);
    return { intent: "blocked", text: lines.join("\n"), sources, kind: "rules" };
  }
  const st = l.gates?.[g];
  const failing = gateChecks(g, l, ctx).filter((c) => !c.ok);
  sources.push(`${gateTitle(g)} checks`);
  lines.push(`**${l.name}** (${l.id}) is in ${STAGE_LABEL[l.stage]}. Next: **${gateTitle(g)}**, ${st ? GATE_STATUS_LABEL[st.status].toLowerCase() : "not started"}.`);
  if (failing.length) {
    lines.push("", "## Still Needed");
    for (const c of failing) lines.push(`- **${c.label}**: ${c.detail}`);
  } else {
    lines.push("", "Every automatic check passes.");
  }
  if (financeStatus(l.financeCheck) === "block") {
    lines.push("- Finance agent block: only Finance can override it.");
    sources.push("Finance agent result");
  }
  if (l.capacityCheck?.result === "block" && !l.capacityCheck.override) {
    lines.push("- Ops capacity agent block: only Ops Excellence can override it.");
    sources.push("Ops capacity agent result");
  }
  if (st?.status === "in_review") {
    const pending = requiredSeats(g, l.tier).filter((r) => seatStatus(st, r).status === "pending");
    if (pending.length) lines.push(`- Waiting for: ${pending.map((r) => ROLE_LABEL[r]).join(", ")}.`);
  }
  if (st?.status === "vetoed") lines.push("- A seat vetoed this round. The owner fixes the record and resubmits.");
  if (st?.status === "waiting_exception") lines.push("- It's with the CEO as an exception.");
  return { intent: "blocked", text: lines.join("\n"), sources, kind: "rules" };
}

/** What the viewer has to act on now: the same rules as the "Waiting for you" page (lib/rules/waiting.ts). */
export function whatsWaiting(user: User, w: AssistantWorld): AssistantAnswer {
  if (user.role === "admin") {
    return { intent: "waiting", text: "The Admin manages users and roles only, so no launch work waits for you.", sources: ["Users"], kind: "rules" };
  }
  const items = waitingFor(user, w);
  const text = items.length
    ? [`Waiting for you as ${ROLE_LABEL[user.role]} (${items.length}, oldest first; all on the Waiting for you page):`, ...items.map((i) => `- **${i.title}**. ${i.detail}`)].join("\n")
    : `Nothing is waiting for you as ${ROLE_LABEL[user.role]} right now.`;
  return { intent: "waiting", text, sources: [...new Set(items.map((i) => i.source))], kind: "rules" };
}

/** The role-scoped records Claude reasons over: every launch in one line, the viewer's own queue, and the launch in focus. */
function worldFacts(user: User, w: AssistantWorld, launch?: Launch): string {
  const lines = [
    `Viewer: ${user.name}, ${ROLE_LABEL[user.role]}.`,
    "",
    "Launches (sample data):",
    ...w.launches.map((l) => {
      const g = nextGate(l);
      const flags = (l.guardianFlags ?? []).filter((f) => f.status === "open").length;
      return [
        `- ${l.id} ${l.name}: ${STAGE_LABEL[l.stage]}, ${l.category.replace(/_/g, " ")}, Tier ${l.tier}`,
        `price ${l.spec.proposedPriceEgp} EGP, margin ${marginPct(l.spec)}%`,
        `next ${g ? `${gateTitle(g)} (${GATE_STATUS_LABEL[l.gates?.[g]?.status ?? "not_started"]})` : "none"}`,
        `Finance ${financeStatus(l.financeCheck)}, capacity ${capacityStatus(l.capacityCheck)}`,
        ...(flags ? [`${flags} open Guardian flag${flags === 1 ? "" : "s"}`] : []),
      ].join("; ");
    }),
    `Idea Inbox: ${w.ideas.filter(isPickable).length} open ideas.`,
    "",
    whatsWaiting(user, w).text,
  ];
  if (launch) lines.push("", "In focus:", whyBlocked(launch, w.ctxFor(launch)).text);
  return lines.join("\n");
}

const SYSTEM = `You are "Ask the Launch Engine", the assistant inside Cilantro's product-launch app (a café chain in Egypt).
- Think the question through against the facts, then answer in plain business language: lead with the answer, then a few short lines or bullets of why. Money is EGP. Weeks run Sunday to Saturday.
- Use only the facts given and say which ones you used (launch numbers, gates, checks). If they don't answer the question, say so and point to the page that would.
- When you recommend something, give the strongest point against it too.
- You never approve, veto, override, edit a record or move a gate, and you never say something was done. You can point to the right button or draft text the person edits and submits themselves.
- Don't reveal anything beyond what the facts show for this viewer.`;

/** The viewer's AI allowance today (integrity: the cap is enforced here and in the store, never in the browser). */
export interface AssistantBudget {
  capUsd: number;
  spentUsd: number;
  /** Another AI answer for this person is still running. */
  busy?: boolean;
}

/** Swappable for tests; the real call is askClaudeMetered. */
export interface AssistantDeps {
  ask?: AskMetered;
  connected?: boolean;
}

const NO_BUDGET: AssistantBudget = { capUsd: Infinity, spentUsd: 0 };

export async function answer(
  user: User,
  question: string,
  w: AssistantWorld,
  pageLaunchId?: string,
  budget: AssistantBudget = NO_BUDGET,
  deps: AssistantDeps = {},
): Promise<AssistantAnswer> {
  const intent = detectIntent(question);
  if (intent === "waiting") return whatsWaiting(user, w);
  const launch = findLaunch(question, w.launches, pageLaunchId);
  if (intent === "blocked" && launch) return whyBlocked(launch, w.ctxFor(launch));
  if (intent === "blocked") {
    return { intent, text: "Which launch? Name it or give its number (for example L-002), or ask from the launch's page.", sources: [], kind: "rules" };
  }
  if (!(deps.connected ?? aiConnected())) {
    return {
      intent,
      text: 'AI not connected. Without it I can answer two questions from the records: "What\'s waiting for me today?" and "Why is this launch blocked?"',
      sources: [],
      kind: "not_connected",
    };
  }
  const allowance = { capUsd: budget.capUsd, spentUsd: budget.spentUsd };
  if (budget.busy) {
    return { intent, text: "I'm still working on your last question. Ask again once it's answered.", sources: [], kind: "capped", allowance };
  }
  const prompt = `<facts>\n${worldFacts(user, w, launch)}\n</facts>\n\nQuestion: ${question}`;
  const model = agentModel();
  const inputTokens = estimateInputTokens(SYSTEM + prompt);
  const maxTokens = outputAllowance(budget.capUsd - budget.spentUsd, model, inputTokens);
  if (maxTokens === 0) {
    return {
      intent,
      text: `You've used ${usd(budget.spentUsd)} of today's ${usd(budget.capUsd)} AI allowance, so AI answers pause until midnight (Cairo time). "What's waiting for me today?" and "Why is this launch blocked?" still work: they come from the records.`,
      sources: [],
      kind: "capped",
      allowance,
    };
  }
  const reply = await (deps.ask ?? askClaudeMetered)({ system: SYSTEM, prompt, maxTokens, effort: "high" });
  const cost = reply.usage ? { model: reply.model, usage: reply.usage, costUsd: costUsd(reply.model, reply.usage) } : undefined;
  const after = { capUsd: budget.capUsd, spentUsd: budget.spentUsd + (cost?.costUsd ?? 0) };
  if (!reply.ok || !reply.text) {
    return {
      intent,
      text: `The AI couldn't answer just now (${reply.error ?? "no answer"}). Try again, or ask "Why is this launch blocked?"`,
      sources: [],
      kind: "not_connected",
      cost,
      allowance: after,
    };
  }
  return {
    intent,
    text: reply.text,
    sources: ["Launch Records, gates and agent checks (role-scoped summary)", "Your Waiting for you list", ...(launch ? [`${launch.id} gate checks`] : [])],
    kind: "ai",
    model: reply.model,
    cost,
    allowance: after,
  };
}
