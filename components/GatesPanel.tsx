import {
  decideGateAction,
  demoPassMeetingTimeAction,
  demoPassWrittenWindowAction,
  objectAction,
  overruleVetoAction,
  proposeGateAction,
  resolveDeadlockAction,
} from "@/app/actions";
import { DEADLOCK_HOURS, WRITTEN_WINDOW_HOURS, writtenWindowEnds } from "@/lib/rules/schedule";
import {
  canDecide,
  canObject,
  canResolveDeadlock,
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

/** T32/T33: an objection turns the written round into a council meeting; 48 hours without a decision goes to the CEO. */
function CouncilMeeting({ launch, user, gate }: { launch: Launch; user: User; gate: GateId }) {
  const st = launch.gates![gate];
  const meeting = st.meeting?.round === st.round ? st.meeting : undefined;
  const object = canObject(user, launch, gate);
  const resolve = canResolveDeadlock(user, launch, gate);
  // Demo clocks are the Experiment Lead's only: the CEO decides deadlocks, so can't skip the wait.
  const clockUser = user.role === "experiment_lead";
  const demo = meeting && st.status === "in_review" && !st.escalatedAt && clockUser;
  const ceoCall = st.ceoResolution?.round === st.round ? st.ceoResolution : undefined;
  const writtenRound = launch.tier === 2 && requiredSeats(gate, launch.tier).length >= 2 && st.status === "in_review" && !meeting;
  const windowEnds = writtenRound ? writtenWindowEnds(st) : undefined;

  return (
    <div className="mt-4 space-y-3">
      {windowEnds && (
        <div className="rounded-xl bg-cream px-4 py-3 text-sm">
          <p>
            <b>Written approval due by {dateTime(windowEnds)}</b> ({WRITTEN_WINDOW_HOURS} hours, Tier 2). Seats still open then turn the
            round into a council meeting.
          </p>
          {clockUser && (
            <form action={demoPassWrittenWindowAction.bind(null, launch.id, gate)} className="mt-2">
              <button className={ghostButtonClass}>Demo: let {WRITTEN_WINDOW_HOURS} hours pass</button>
            </form>
          )}
        </div>
      )}
      {object.ok && (
        <details className="rounded-xl bg-cream px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold">Object: call a council meeting</summary>
          <form action={objectAction.bind(null, launch.id, gate)} className="mt-2 space-y-2">
            <textarea name="reason" required minLength={10} rows={2} className="w-full" placeholder="What you object to" />
            <p className="text-xs text-muted">
              The written round becomes a 30-minute council meeting and the others are told. With no decision in {DEADLOCK_HOURS} hours,
              the CEO decides.
            </p>
            <button className={ghostButtonClass}>Object and call the meeting</button>
          </form>
        </details>
      )}
      {meeting && (
        <div className={`rounded-xl p-3 text-sm ${st.status === "waiting_exception" && st.escalatedAt ? "bg-orange/15" : "bg-butter"}`}>
          <p className="font-semibold">
            {ceoCall
              ? "Deadlock decided by the CEO"
              : st.escalatedAt
                ? `Deadlock: with the CEO since ${dateTime(st.escalatedAt)}`
                : "Council meeting called (30 minutes)"}
          </p>
          <p className="mt-1">
            {meeting.overdue ? (
              <>
                The {WRITTEN_WINDOW_HOURS}-hour written window passed on {dateTime(meeting.at)}: {meeting.reason}.
              </>
            ) : (
              <>
                {getUser(meeting.userId)?.name}
                {meeting.role ? ` (${ROLE_LABEL[meeting.role]})` : ""} objected on {dateTime(meeting.at)}: &ldquo;{meeting.reason}&rdquo;
              </>
            )}
          </p>
          {!st.escalatedAt && (
            <p className="mt-1 text-xs text-muted">Each seat records its decision after the meeting. With no decision in {DEADLOCK_HOURS} hours, it goes to the CEO.</p>
          )}
          {ceoCall && (
            <p className="mt-1">
              CEO decided <b>{ceoCall.decision.toUpperCase()}</b>: &ldquo;{ceoCall.reason}&rdquo;
              {ceoCall.decision === "approve" && " Quality's food-safety decision still stands on its own."}
            </p>
          )}
          {demo && (
            <form action={demoPassMeetingTimeAction.bind(null, launch.id, gate)} className="mt-2">
              <button className={ghostButtonClass}>Demo: let {DEADLOCK_HOURS} hours pass</button>
            </form>
          )}
        </div>
      )}
      {resolve.ok && (
        <form action={resolveDeadlockAction.bind(null, launch.id, gate)} className="space-y-2 rounded-xl bg-cream p-3">
          <p className="text-sm font-semibold">Decide the deadlock</p>
          <textarea name="reason" required minLength={10} rows={2} className="w-full" placeholder="Your reason" />
          <div className="flex flex-wrap gap-2">
            <button name="decision" value="approve" className={buttonClass}>
              Approve
            </button>
            <button name="decision" value="reject" className={`${ghostButtonClass} text-maroon`}>
              Send back to the owner
            </button>
          </div>
          <p className="text-xs text-muted">Approve clears the council seats, never Quality&rsquo;s food-safety sign-off.</p>
        </form>
      )}
    </div>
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
                const ceoCleared =
                  s.status === "pending" && role !== "quality" && st.ceoResolution?.round === st.round && st.ceoResolution.decision === "approve";
                return (
                  <li key={role} className="py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{ROLE_LABEL[role]}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          s.status === "approved" || ceoCleared
                            ? "bg-teal text-cream"
                            : s.status === "vetoed"
                              ? "bg-maroon text-cream"
                              : s.status === "overruled"
                                ? "bg-orange text-cream"
                                : "bg-white text-muted"
                        }`}
                      >
                        {ceoCleared ? "Cleared by CEO" : s.status === "approved" ? "Approved" : s.status === "vetoed" ? "Veto" : s.status === "overruled" ? "Veto overruled" : open ? "Waiting" : "—"}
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
              <CouncilMeeting launch={launch} user={user} gate={focus} />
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
