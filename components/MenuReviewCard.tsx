import { advanceLiveClockAction } from "@/app/actions";
import { canAdvanceLiveClock, type CriterionStatus, type MenuAssessment } from "@/lib/rules/portfolio";
import { dateTime } from "@/lib/format";
import type { Launch, MenuDecision, User } from "@/lib/types";
import { Card, CardTitle, ghostButtonClass, Source } from "@/components/ui";

const STATUS: Record<CriterionStatus, { label: string; style: string }> = {
  pass: { label: "✓ Pass", style: "bg-butter text-teal ring-1 ring-hairline" },
  watch: { label: "! Watch", style: "bg-orange text-cream" },
  fail: { label: "✕ Fail", style: "bg-maroon text-cream" },
};

export const DECISION_STYLE: Record<MenuDecision, string> = {
  keep: "bg-teal text-cream",
  fix: "bg-orange text-cream",
  kill: "bg-maroon text-cream",
};

export function MenuReviewCard({ launch, user, assessment: a }: { launch: Launch; user: User; assessment: MenuAssessment }) {
  if (!["rollout", "sustain", "retired"].includes(launch.stage)) return null;
  const reviews = launch.reviews ?? [];
  const clock = canAdvanceLiveClock(user, launch);
  const toNext = a.checkpoint !== undefined ? Math.max(0, a.checkpoint - a.daysLive) : 0;

  return (
    <Card>
      <CardTitle
        aside={
          launch.stage !== "retired" && <span className="text-[13px] font-semibold">Day {a.daysLive} on the menu</span>
        }
      >
        Keep, Fix or Kill
      </CardTitle>

      {launch.stage === "retired" ? (
        <p className="text-sm font-semibold">Taken off the menu at Gate 4. Its menu slot is free for a new launch.</p>
      ) : (
        <>
          <p className="mb-4 text-sm text-muted">
            The Portfolio agent scores the product at Day 30 and Day 90 (and 30 days after a FIX) and proposes. The council decides at
            Gate 4{launch.tier === 3 ? ", with the CEO" : ""}.
            {a.checkpoint === undefined
              ? " No review is scheduled: it was kept after Day 90."
              : a.due
                ? ` The Day-${a.checkpoint} review is due now.`
                : ` Next review: Day ${a.checkpoint}, in ${toNext} days.`}
          </p>

          <div className="-mx-2 overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="bg-butter text-left text-[13px]">
                  <th className="rounded-l-lg px-2 py-2">Measure</th>
                  <th className="px-2 py-2">Now</th>
                  <th className="px-2 py-2">Target</th>
                  <th className="rounded-r-lg px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {a.criteria.map((c) => (
                  <tr key={c.key} className="border-b border-hairline last:border-0">
                    <td className="px-2 py-2.5">
                      <div className="font-semibold">{c.label}</div>
                      <div className="text-xs text-muted">{c.source}</div>
                    </td>
                    <td className="px-2 py-2.5 font-semibold">{c.actual}</td>
                    <td className="px-2 py-2.5 text-muted">{c.target}</td>
                    <td className="px-2 py-2.5 text-right">
                      <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[c.status].style}`}>
                        {STATUS[c.status].label}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-5 rounded-xl bg-cream p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex rounded-full bg-teal px-3 py-1 text-[12px] font-semibold text-cream">AI draft</span>
              <span className="text-sm">Portfolio agent proposes</span>
              <span className={`rounded-full px-3 py-1 text-[13px] font-bold ${DECISION_STYLE[a.proposal]}`}>{a.proposal.toUpperCase()}</span>
            </div>
            <p className="mt-2 text-sm">{a.why}</p>
            <h3 className="mt-3 font-sans! text-[13px] font-bold">The case against</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
              {a.caseAgainst.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted">The agent proposes. It never decides: keeping or killing a product is always a human call.</p>
          </div>
        </>
      )}

      {reviews.length > 0 && (
        <div className="mt-5">
          <h3 className="font-sans! text-[13px] font-semibold text-muted">Past reviews</h3>
          <ul className="mt-2 space-y-1.5 text-sm">
            {reviews.map((r) => (
              <li key={`${r.checkpoint}-${r.at}`} className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">Day {r.checkpoint}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${DECISION_STYLE[r.decision]}`}>{r.decision.toUpperCase()}</span>
                <span className="text-muted">
                  agent proposed {r.agentProposal.toUpperCase()} · {dateTime(r.at)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {clock.ok && a.checkpoint !== undefined && !a.due && (
        <form action={advanceLiveClockAction.bind(null, launch.id)} className="mt-5 flex flex-wrap items-center gap-2 rounded-xl bg-cream p-3 text-sm">
          <span className="font-semibold">Demo:</span> move the on-menu clock forward
          <select name="days" defaultValue={String(Math.min(90, toNext))} className="w-20">
            {[...new Set([7, 30, Math.min(90, toNext)])].sort((x, y) => x - y).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          days
          <button className={ghostButtonClass}>Move</button>
        </form>
      )}

      {launch.stage !== "retired" && <Source>POS and loyalty app – simulated sample data. Later: Zaki certified metrics.</Source>}
    </Card>
  );
}
