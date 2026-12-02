import { decideGateAction, overruleVetoAction, proposeGateAction } from "@/app/actions";
import {
  canDecide,
  canOverrule,
  canPropose,
  GATE_NAME,
  GATES,
  gateChecks,
  gateShort,
  gateTitle,
  nextGate,
  PROPOSALS,
  requiredSeats,
  roundApprovals,
  seatStatus,
  VETO_MEANING,
  type GateContext,
} from "@/lib/rules/gates";
import { getUser } from "@/lib/data/store";
import { GATE_STATUS_LABEL, ROLE_LABEL } from "@/lib/labels";
import { dateTime } from "@/lib/format";
import type { GateId, GateStatus, Launch, MenuDecision, User } from "@/lib/types";
import { buttonClass, Card, ghostButtonClass } from "@/components/ui";

const STATUS_STYLE: Record<GateStatus, string> = {
  not_started: "bg-cream text-muted ring-1 ring-hairline",
  in_review: "bg-butter text-coffee ring-1 ring-hairline",
  passed: "bg-teal text-cream",
  vetoed: "bg-maroon text-cream",
  waiting_exception: "bg-orange text-cream",
};

function Diamond({ status, current }: { status: GateStatus; current: boolean }) {
  const fill =
    status === "passed"
      ? "bg-teal text-cream"
      : status === "vetoed"
        ? "bg-maroon text-cream"
        : status === "waiting_exception"
          ? "bg-orange text-cream"
          : current
            ? "bg-sun text-teal"
            : "bg-butter text-muted";
  return (
    <span className={`flex h-7 w-7 rotate-45 items-center justify-center rounded-md ${fill} ${current ? "ring-2 ring-teal ring-offset-2 ring-offset-white" : ""}`}>
      <span className="-rotate-45 text-xs font-bold">{status === "passed" ? "✓" : status === "vetoed" ? "✕" : ""}</span>
    </span>
  );
}

export function GatesPanel({
  launch,
  user,
  ctx,
  menuProposal,
}: {
  launch: Launch;
  user: User;
  ctx: GateContext;
  menuProposal?: MenuDecision;
}) {
  const gates = launch.gates;
  if (!gates) return null;
  const next = nextGate(launch);
  const onMenu = launch.stage === "rollout" || launch.stage === "sustain";
  const settled = launch.stage === "stopped" || launch.stage === "retired" || (onMenu && !next);
  const focus: GateId = next ?? (onMenu || launch.stage === "retired" ? "G4" : "G3");
  const tier3 = launch.tier === 3;
  const options = PROPOSALS[focus];
  const st = gates[focus];
  const seats = requiredSeats(focus, launch.tier);
  const checks = gateChecks(focus, launch, ctx);
  const propose = canPropose(user, launch, focus, ctx);
  const decide = canDecide(user, launch, focus);
  const isSeat = seats.includes(user.role);
  const approvals = roundApprovals(st);
  const open = st.status === "in_review" || st.status === "waiting_exception";

  return (
    <Card>
      {/* Tracker */}
      <ol className="mb-6 grid grid-cols-5 gap-2">
        {GATES.map((g) => (
          <li key={g} className="flex flex-col items-center gap-2 text-center">
            <Diamond status={gates[g]?.status ?? "not_started"} current={g === focus && !settled} />
            <span className={`text-[12px] leading-tight sm:text-[13px] ${g === focus ? "font-bold" : "text-muted"}`}>
              {gateShort(g)}
              <span className="hidden sm:block">{GATE_NAME[g]}</span>
            </span>
          </li>
        ))}
      </ol>

      {settled ? (
        <p className="font-semibold">
          {launch.stage === "stopped"
            ? gates.G3.approvals.length === 0 && gates.G3.proposal === "stop"
              ? "Stopped early: the stop rule was hit and Ops Excellence confirmed. Its history is in the audit log."
              : "This launch was stopped at Gate 3. Its history is in the audit log."
            : launch.stage === "retired"
              ? "Taken off the menu at Gate 4. Its history is in the audit log."
              : "Kept on the menu after the Day-90 review. No more gates; it stays in the monthly portfolio review."}
        </p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl">{gateTitle(focus)}</h2>
              <span className={`rounded-full px-3 py-1 text-[13px] font-semibold ${STATUS_STYLE[st.status]}`}>
                {GATE_STATUS_LABEL[st.status]}
              </span>
            </div>
            {st.proposedBy && open && (
              <p className="mt-1 text-sm text-muted">
                Submitted by {getUser(st.proposedBy)?.name} · round {st.round}
                {st.proposedAt ? ` · ${dateTime(st.proposedAt)}` : ""}
              </p>
            )}
            {st.proposal && open && (
              <p className="mt-2 rounded-xl bg-cream px-3 py-2 text-sm">
                Proposes <b>{st.proposal.toUpperCase()}</b>: {st.proposalReason}
              </p>
            )}

            <h3 className="mt-5 font-sans! text-[13px] font-semibold text-muted">Checked automatically</h3>
            <ul className="mt-2 space-y-1.5 text-sm">
              {checks.map((c) => (
                <li key={c.label} className="flex gap-2">
                  <span
                    className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      c.ok ? "bg-butter text-teal ring-1 ring-hairline" : "bg-maroon text-cream"
                    }`}
                  >
                    {c.ok ? "✓" : "✕"}
                  </span>
                  <span>
                    <b>{c.label}.</b> <span className="text-muted">{c.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
            {focus === "G3" && launch.memo && (
              <p className="mt-3 text-sm">
                The Pilot Readout agent recommends <b>{launch.memo.recommendation.toUpperCase()}</b>. The Launch Owner may propose
                something else, with a reason. The council decides.
              </p>
            )}
            {focus === "G4" && menuProposal && (
              <p className="mt-3 text-sm">
                The Portfolio agent proposes <b>{menuProposal.toUpperCase()}</b>. The Launch Owner may propose something else, with
                a reason. The council decides at the monthly portfolio review{tier3 ? ", with the CEO" : ""}.
              </p>
            )}
          </div>

          <div>
            <h3 className="font-sans! text-[13px] font-semibold text-muted">
              Who decides · Tier {launch.tier}.{" "}
              {seats.length === 0
                ? "Tier 1: the Launch Owner commits alone; the agents' checks still apply."
                : "The Launch Owner proposes and never approves."}
            </h3>
            <ul className={`mt-2 divide-y divide-hairline rounded-xl bg-cream px-4 ${seats.length === 0 ? "hidden" : ""}`}>
              {seats.map((role) => {
                const s = seatStatus(st, role);
                const a = s.approval;
                return (
                  <li key={role} className="py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{ROLE_LABEL[role]}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          s.status === "approved"
                            ? "bg-teal text-cream"
                            : s.status === "vetoed"
                              ? "bg-maroon text-cream"
                              : s.status === "overruled"
                                ? "bg-orange text-cream"
                                : "bg-white text-muted"
                        }`}
                      >
                        {s.status === "approved" ? "Approved" : s.status === "vetoed" ? "Veto" : s.status === "overruled" ? "Veto overruled" : open ? "Waiting" : "—"}
                      </span>
                    </div>
                    {VETO_MEANING[role] && <div className="text-xs text-muted">Veto: {VETO_MEANING[role]}</div>}
                    {a && (
                      <div className="mt-1 text-xs">
                        {getUser(a.userId)?.name} · v{a.recordVersion} · {dateTime(a.at)}
                        {a.reason && <span className="block italic">&ldquo;{a.reason}&rdquo;</span>}
                        {a.overruledBy && (
                          <span className="block">
                            Overruled by {getUser(a.overruledBy.userId)?.name}: &ldquo;{a.overruledBy.reason}&rdquo;
                          </span>
                        )}
                      </div>
                    )}
                    {/* CEO exception handling, never for Quality */}
                    {a && a.decision === "veto" && !a.overruledBy && user.role === "ceo" && (
                      (() => {
                        const ok = canOverrule(user, a);
                        return ok.ok ? (
                          <form action={overruleVetoAction.bind(null, launch.id, focus, a.id)} className="mt-2 space-y-2">
                            <textarea name="reason" required minLength={10} rows={2} className="w-full" placeholder="Why you overrule this veto" />
                            <button className={ghostButtonClass}>Overrule veto</button>
                          </form>
                        ) : (
                          <p className="mt-2 text-xs font-semibold text-maroon">{ok.why}</p>
                        );
                      })()
                    )}
                  </li>
                );
              })}
            </ul>

            {/* Actions for the current viewer */}
            <div className="mt-4">
              {propose.ok ? (
                <form action={proposeGateAction.bind(null, launch.id, focus)} className="space-y-3">
                  {options && (
                    <>
                      <fieldset className="flex flex-wrap gap-3 text-sm">
                        {options.map((p) => (
                          <label key={p} className="flex items-center gap-1.5 rounded-full bg-cream px-3 py-1.5 font-semibold">
                            <input type="radio" name="proposal" value={p} required /> {p[0].toUpperCase() + p.slice(1)}
                          </label>
                        ))}
                      </fieldset>
                      <textarea name="reason" required minLength={10} rows={2} className="w-full" placeholder={focus === "G4" ? "Why: results on the menu against targets" : "Why: results against the locked thresholds"} />
                    </>
                  )}
                  <button className={buttonClass}>
                    {focus === "G0" && seats.length === 0
                      ? "Commit to develop"
                      : `${st.status === "vetoed" ? "Resubmit" : "Submit"} ${focus === "G0" ? "the bet" : `Gate ${focus.slice(1)}`} for decision`}
                  </button>
                </form>
              ) : user.role === "launch_owner" && !open && st.status !== "passed" ? (
                <p className="text-sm text-muted">{propose.why}</p>
              ) : null}

              {decide.ok && (
                <form action={decideGateAction.bind(null, launch.id, focus)} className="space-y-2">
                  <textarea
                    name="reason"
                    rows={2}
                    maxLength={500}
                    className="w-full"
                    placeholder="Note (required for a veto)"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button name="decision" value="approve" className={buttonClass}>
                      Approve
                    </button>
                    {VETO_MEANING[user.role] && (
                      <button name="decision" value="veto" className={`${ghostButtonClass} text-maroon`}>
                        Veto
                      </button>
                    )}
                  </div>
                </form>
              )}
              {!decide.ok && isSeat && open && <p className="text-sm text-muted">{decide.why}</p>}
              {st.status === "vetoed" && (
                <p className="mt-3 rounded-xl bg-salmon/40 p-3 text-sm font-semibold text-maroon">
                  {approvals.some((a) => a.role === "quality" && a.decision === "veto")
                    ? "Quality's food-safety veto is absolute. Fix the product, then resubmit."
                    : "Stopped by a final veto. Fix and resubmit."}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
