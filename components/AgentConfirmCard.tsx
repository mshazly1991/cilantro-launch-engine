import Link from "next/link";
import { confirmAgentAction } from "@/app/actions";
import { getGateContext, getUser } from "@/lib/data/store";
import { nextGate } from "@/lib/rules/gates";
import { todayIso } from "@/lib/rules/pilot";
import {
  AGENT_LABEL,
  canConfirmAgent,
  CONFIRMER,
  confirmationBasis,
  GATE_AGENTS,
  LEVEL_LABEL,
  needsConfirmation,
} from "@/lib/rules/spotcheck";
import { ROLE_LABEL } from "@/lib/labels";
import { dateTime } from "@/lib/format";
import type { Launch, User } from "@/lib/types";
import { buttonClass, Card, CardTitle } from "@/components/ui";

/**
 * Agents the monthly spot-check lowered below Level 3: their result on this launch counts at the gate only once a
 * person in the owning team confirms it. Shown only when the next gate relies on such an agent.
 */
export function AgentConfirmCard({ launch, user }: { launch: Launch; user: User }) {
  const gate = nextGate(launch);
  if (!gate) return null;
  const ctx = getGateContext(launch.id);
  const today = todayIso();
  const lowered = (GATE_AGENTS[gate] ?? []).filter((a) => needsConfirmation(a, ctx.agentLevels?.[a] ?? 3));
  if (lowered.length === 0) return null;

  return (
    <Card>
      <CardTitle>Agent Results to Confirm</CardTitle>
      <p className="text-sm text-muted">
        The <Link href="/spot-check" className="underline">monthly spot-check</Link> found errors, so these agents no longer act on their
        own. Their result counts at the gate only after the owning team confirms it. A change to the record needs a new confirmation.
      </p>
      <ul className="mt-3 divide-y divide-hairline">
        {lowered.map((a) => {
          const level = ctx.agentLevels?.[a] ?? 1;
          const basis = confirmationBasis(a, launch, today);
          const done = launch.agentConfirmations?.find((c) => c.agent === a && c.basis === basis);
          const can = canConfirmAgent(user, a, level);
          return (
            <li key={a} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div className="min-w-0">
                <div className="font-semibold">{AGENT_LABEL[a]}</div>
                <div className="text-muted">
                  {LEVEL_LABEL[level]} · confirmed by {ROLE_LABEL[CONFIRMER[a]]} · {basis}
                </div>
                {done && (
                  <div className="text-xs">
                    Confirmed by {getUser(done.userId)?.name} on {dateTime(done.at)}
                  </div>
                )}
              </div>
              {done ? (
                <span className="rounded-full bg-teal px-3 py-1 text-[13px] font-semibold text-cream">Confirmed</span>
              ) : can.ok ? (
                <form action={confirmAgentAction.bind(null, launch.id, a)}>
                  <button className={buttonClass}>Confirm result</button>
                </form>
              ) : (
                <span className="rounded-full bg-butter px-3 py-1 text-[13px] font-semibold ring-1 ring-hairline">Waiting</span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
