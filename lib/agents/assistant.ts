/**
 * "Ask the Launch Engine" assistant (every page, Level 1: read and explain). Server-only.
 * Two questions are answered by rules, from the records, and labelled "not AI": why is a launch blocked,
 * and what's waiting for me. Anything else goes to Claude when connected (with the same facts as context);
 * without a key it says "AI not connected" instead of guessing. It never approves, vetoes, overrides,
 * edits a record or moves a gate, and it only uses what the viewer's role can see.
 */
import type { Idea, Launch, User } from "@/lib/types";
import { gateChecks, gateTitle, nextGate, requiredSeats, seatStatus, type GateContext } from "@/lib/rules/gates";
import { GATE_STATUS_LABEL, ROLE_LABEL, STAGE_LABEL } from "@/lib/labels";
import { financeStatus } from "@/lib/agents/finance";
import { PACK_APPROVER, PACK_TEAM_LABEL, PACK_TEAMS, packState } from "@/lib/rules/packs";
import { canPickIdea, isPickable } from "@/lib/rules/ideas";
import { canDecideStudio } from "@/lib/rules/studio";
import { aiConnected, askClaude, describeError } from "@/lib/agents/claude";

export interface AssistantWorld {
  launches: Launch[];
  ideas: Idea[];
  ctxFor: (l: Launch) => GateContext;
}

export interface AssistantAnswer {
  intent: "blocked" | "waiting" | "other";
  text: string;
  sources: string[];
  kind: "rules" | "ai" | "not_connected";
  model?: string;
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

/** What the viewer's role has to act on now. */
export function whatsWaiting(user: User, w: AssistantWorld): AssistantAnswer {
  const items: string[] = [];
  const sources = new Set<string>();
  if (user.role === "admin") {
    return { intent: "waiting", text: "The Admin manages users and roles only, so no launch work waits for you.", sources: ["Users"], kind: "rules" };
  }
  for (const l of w.launches) {
    for (const st of Object.values(l.gates ?? {})) {
      if (st.status !== "in_review" && st.status !== "waiting_exception") continue;
      if (st.status === "waiting_exception" && user.role === "ceo") {
        items.push(`- **${l.name}** (${l.id}): ${gateTitle(st.gate)} is with you as an exception.`);
        sources.add(`${l.id} ${gateTitle(st.gate)}`);
      } else if (st.status === "in_review" && requiredSeats(st.gate, l.tier).includes(user.role) && seatStatus(st, user.role).status === "pending") {
        items.push(`- **${l.name}** (${l.id}): your decision at ${gateTitle(st.gate)}.`);
        sources.add(`${l.id} ${gateTitle(st.gate)}`);
      }
    }
    for (const team of PACK_TEAMS) {
      if (PACK_APPROVER[team] === user.role && l.stage === "prepare" && packState(l, team) === "draft") {
        items.push(`- **${l.name}** (${l.id}): approve the ${PACK_TEAM_LABEL[team]} pack.`);
        sources.add(`${l.id} team packs`);
      }
    }
    if (canDecideStudio(user, l).ok) {
      items.push(`- **${l.name}** (${l.id}): approve the image and video brief.`);
      sources.add(`${l.id} Studio brief`);
    }
    if (user.role === "finance" && financeStatus(l.financeCheck) === "block" && !l.lockedAt) {
      items.push(`- **${l.name}** (${l.id}): the Finance agent blocked it. Only Finance can override.`);
      sources.add(`${l.id} Finance agent result`);
    }
    if (user.role === "launch_owner" && l.ownerId === user.id) {
      const g = nextGate(l);
      const st = g && l.gates?.[g];
      if (g && st && (st.status === "not_started" || st.status === "vetoed")) {
        const failing = gateChecks(g, l, w.ctxFor(l)).filter((c) => !c.ok).length;
        items.push(`- **${l.name}** (${l.id}): get it ready for ${gateTitle(g)}${failing ? ` (${failing} check${failing === 1 ? "" : "s"} still open)` : ", ready to submit"}.`);
        sources.add(`${l.id} ${gateTitle(g)} checks`);
      }
    }
  }
  const pickable = w.ideas.filter((i) => isPickable(i) && canPickIdea(user, i).ok);
  if (pickable.length) {
    items.push(`- Idea Inbox: ${pickable.length} idea${pickable.length === 1 ? "" : "s"} you can pick at the monthly council.`);
    sources.add("Idea Inbox");
  }
  const text = items.length
    ? [`Waiting for you as ${ROLE_LABEL[user.role]}:`, ...items].join("\n")
    : `Nothing is waiting for you as ${ROLE_LABEL[user.role]} right now.`;
  return { intent: "waiting", text, sources: [...sources], kind: "rules" };
}

/** A short, role-scoped summary of the records, for Claude's context. */
function worldSummary(user: User, w: AssistantWorld): string {
  return [
    `Viewer: ${user.name}, ${ROLE_LABEL[user.role]}.`,
    ...w.launches.map((l) => {
      const g = nextGate(l);
      return `${l.id} ${l.name}: ${STAGE_LABEL[l.stage]}, Tier ${l.tier}, next ${g ? `${gateTitle(g)} (${GATE_STATUS_LABEL[l.gates?.[g]?.status ?? "not_started"]})` : "none"}, Finance ${financeStatus(l.financeCheck)}.`;
    }),
    `Idea Inbox: ${w.ideas.filter(isPickable).length} open ideas.`,
  ].join("\n");
}

const SYSTEM = `You are "Ask the Launch Engine", the assistant inside Cilantro's product-launch app (a café chain in Egypt).
- Answer in plain business language, in a few short lines. Money is EGP. Weeks run Sunday to Saturday.
- Use only the facts given. If they don't answer the question, say so and point to the page that would.
- You never approve, veto, override, edit a record or move a gate, and you never say something was done. You can point to the right button or draft text the person edits and submits themselves.
- Don't reveal anything beyond what the facts show for this viewer.`;

export async function answer(user: User, question: string, w: AssistantWorld, pageLaunchId?: string): Promise<AssistantAnswer> {
  const intent = detectIntent(question);
  if (intent === "waiting") return whatsWaiting(user, w);
  const launch = findLaunch(question, w.launches, pageLaunchId);
  if (intent === "blocked" && launch) return whyBlocked(launch, w.ctxFor(launch));
  if (intent === "blocked") {
    return { intent, text: "Which launch? Name it or give its number (for example L-002), or ask from the launch's page.", sources: [], kind: "rules" };
  }
  if (!aiConnected()) {
    return {
      intent,
      text: 'AI not connected. Without it I can answer two questions from the records: "What\'s waiting for me today?" and "Why is this launch blocked?"',
      sources: [],
      kind: "not_connected",
    };
  }
  const facts = [worldSummary(user, w), ...(launch ? ["", whyBlocked(launch, w.ctxFor(launch)).text] : [])].join("\n");
  try {
    const { text, model } = await askClaude(SYSTEM, `<facts>\n${facts}\n</facts>\n\nQuestion: ${question}`);
    return { intent, text, sources: ["Launch Records and gates (summary)", ...(launch ? [`${launch.id} gate checks`] : [])], kind: "ai", model };
  } catch (e) {
    return { intent, text: `The AI couldn't answer just now (${describeError(e)}). Try again, or ask "Why is this launch blocked?"`, sources: [], kind: "not_connected" };
  }
}
