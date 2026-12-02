import { advancePilotClockAction, confirmEarlyStopAction, generateMemoAction } from "@/app/actions";
import { canConfirmEarlyStop } from "@/lib/rules/closeout";
import { aiConnected, agentModel } from "@/lib/agents/claude";
import { getUser } from "@/lib/data/store";
import { dateTime } from "@/lib/format";
import { METRIC_LABEL } from "@/lib/labels";
import { canAdvanceClock, canRequestMemo, EARLY_CALL_DAY, PILOT_STATUS_LABEL, type PilotStatus, type Readout } from "@/lib/rules/pilot";
import type { Launch, User } from "@/lib/types";
import { buttonClass, Card, CardTitle, ghostButtonClass, Source } from "@/components/ui";
import { LineChart } from "@/components/LineChart";
import { Markdown } from "@/components/Markdown";
import { PendingButton } from "@/components/PendingButton";

const STATUS_STYLE: Record<PilotStatus, string> = {
  on_track: "bg-butter text-teal ring-1 ring-hairline",
  at_risk: "bg-orange text-cream",
  stop_rule_hit: "bg-maroon text-cream",
};

const TEST = "#008C84";
const CONTROL = "#BF5627";

function Status({ ok }: { ok: boolean }) {
  return (
    <span
      className={`inline-flex h-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        ok ? "bg-butter text-teal ring-1 ring-hairline" : "bg-maroon text-cream"
      }`}
    >
      {ok ? "✓ Met" : "✕ Missed"}
    </span>
  );
}

export function PilotReadoutCard({ launch, user, readout }: { launch: Launch; user: User; readout: Readout }) {
  if (!["pilot", "rollout", "sustain", "stopped"].includes(launch.stage) || !launch.pilotDesign) return null;
  const memo = launch.memo;
  const memoAllowed = canRequestMemo(user, launch, readout.daysRun);
  const clockAllowed = canAdvanceClock(user, launch);
  const earlyStop = canConfirmEarlyStop(user, launch, readout);
  const memoCurrent = memo && memo.pilotDay === readout.daysRun;
  const unitsBar = launch.pilotDesign.thresholds.find((t) => t.metric === "units_per_store_day");

  return (
    <Card>
      <CardTitle
        aside={
          <span className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
            {launch.stage === "pilot" && readout.daysRun > 0 && (
              <span className={`rounded-full px-3 py-1 ${STATUS_STYLE[readout.status]}`}>{PILOT_STATUS_LABEL[readout.status]}</span>
            )}
            Day {readout.daysRun} of {readout.durationDays}
          </span>
        }
      >
        Pilot Readout
      </CardTitle>
      <p className="mb-4 text-sm text-muted">
        Test stores against control stores, judged on the targets locked at Gate 1. Updated daily by the Pilot Readout agent.
      </p>
      {launch.stage === "pilot" && (launch.pilotReminders?.length ?? 0) > 0 && (
        <p className="mb-4 rounded-xl bg-butter px-4 py-2.5 text-sm">
          <b>Reminders sent to the Launch Owner:</b>{" "}
          {launch.pilotReminders!.map((r) => `${r.daysLeft} day${r.daysLeft === 1 ? "" : "s"} left (${dateTime(r.at)})`).join(" · ")}
        </p>
      )}

      {readout.daysRun === 0 ? (
        <p className="text-sm">The pilot started today. The first results arrive tomorrow.</p>
      ) : (
        <>
          <ul className="grid gap-3 sm:grid-cols-2">
            {readout.results.map((r) => (
              <li key={r.metric} className="rounded-xl bg-cream px-4 py-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[13px] font-semibold text-muted">{METRIC_LABEL[r.metric]}</span>
                  <Status ok={r.ok} />
                </div>
                <div className="font-display text-3xl font-bold">{r.actual}</div>
                <div className="text-xs text-muted">
                  Locked target: {r.operator === ">=" ? "at least" : "at most"} {r.value}
                </div>
              </li>
            ))}
          </ul>

          <p
            className={`mt-3 rounded-xl px-4 py-3 text-sm ${readout.stop.triggered ? "bg-salmon/40 font-semibold text-maroon" : "bg-cream"}`}
          >
            <b>Stop rule:</b> &ldquo;{launch.pilotDesign.stopRule}&rdquo;{" "}
            {!readout.stop.understood
              ? "· The agent can't read this rule; the Experiment Lead checks it."
              : readout.stop.triggered
                ? `· Fired on day ${readout.stop.triggeredOnDay}.`
                : `· Not triggered (longest run ${readout.stop.longestRun} days).`}
          </p>

          {/* W19: the agent flags the stop rule; Ops Excellence confirms the early stop. */}
          {launch.stage === "pilot" && readout.stop.triggered && (
            <div className="mt-3 rounded-xl bg-salmon/40 p-3 text-sm">
              <p className="font-semibold text-maroon">Stop rule hit. Ops Excellence is asked to confirm the early stop.</p>
              {earlyStop.ok ? (
                <form action={confirmEarlyStopAction.bind(null, launch.id)} className="mt-2 space-y-2">
                  <textarea name="reason" required minLength={10} maxLength={500} rows={2} className="w-full" placeholder="e.g. Complaints confirmed in store checks" />
                  <button className={buttonClass}>Confirm early stop</button>
                </form>
              ) : (
                <p className="mt-1 text-muted">{earlyStop.why}</p>
              )}
            </div>
          )}

          <h3 className="mt-5 font-sans! text-[13px] font-semibold text-muted">Scale conditions (computed by code)</h3>
          <ul className="mt-2 grid gap-1.5 text-sm sm:grid-cols-2">
            {readout.conditions.map((c) => (
              <li key={c.label} className="flex gap-2">
                <Status ok={c.ok} />
                <span>
                  <b>{c.label}.</b> <span className="text-muted">{c.detail}</span>
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-5 grid gap-6 lg:grid-cols-2">
            <LineChart
              title="Units sold per pilot store, per day"
              unit="units"
              series={[{ name: "Pilot stores", color: TEST, values: readout.series.map((p) => p.unitsPerStore) }]}
              reference={
                unitsBar
                  ? { value: unitsBar.value, label: `Target ${unitsBar.value}` }
                  : { value: launch.spec.forecastUnitsPerStorePerDay, label: `Forecast ${launch.spec.forecastUnitsPerStorePerDay}` }
              }
            />
            <LineChart
              title="Category range sales, % of pre-pilot level"
              unit="%"
              floorAtZero={false}
              series={[
                { name: "Test", color: TEST, values: readout.series.map((p) => p.testIndex) },
                { name: "Control", color: CONTROL, values: readout.series.map((p) => p.controlIndex) },
              ]}
              reference={{ value: 100, label: "Before the pilot" }}
            />
          </div>
          <p className="mt-2 text-xs text-muted">
            Range sales count the whole category, so sales taken from other items (cannibalisation) are netted out.
          </p>
        </>
      )}

      {/* Gate 3 memo (once the pilot is over, only shown if one was written) */}
      {(memo || launch.stage === "pilot") && (
      <div className="mt-6 border-t border-hairline pt-5">
        <h3 className="font-sans! text-[15px] font-bold">Decision Memo</h3>
        {memo ? (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="inline-flex rounded-full bg-teal px-3 py-1 text-[12px] font-semibold text-cream">
                {memo.source === "ai" ? "AI draft" : "AI draft · template"}
              </span>
              <span>
                Pilot Readout agent{memo.model ? ` (${memo.model})` : ""} · day {memo.pilotDay} · asked by{" "}
                {getUser(memo.requestedBy)?.name ?? memo.requestedBy} · {dateTime(memo.generatedAt)}
              </span>
            </div>
            {!memoCurrent && launch.stage === "pilot" && (
              <p className="text-sm font-semibold text-maroon">Written on day {memo.pilotDay}. The pilot has moved on; ask for a new memo.</p>
            )}
            <div className="rounded-xl bg-cream p-4">
              <Markdown source={memo.content} />
            </div>
            <p className="text-xs text-muted">The agent recommends. It never decides: the council does, at Gate 3.</p>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">
            {readout.daysRun < EARLY_CALL_DAY
              ? `The memo can be drafted from day ${EARLY_CALL_DAY} (early call) or at the end of the pilot.`
              : "Not drafted yet. The Launch Owner or the Experiment Lead asks for it."}
          </p>
        )}

        {memoAllowed.ok && !memoCurrent && (
          <form action={generateMemoAction.bind(null, launch.id)} className="mt-3 flex flex-wrap items-center gap-3">
            <PendingButton className={buttonClass} pending="The agent is writing…">
              {memo ? "Ask for a new memo" : "Ask for the decision memo"}
            </PendingButton>
            <span className="text-xs text-muted">
              {aiConnected() ? `Writes with Claude (${agentModel()}).` : "AI not connected: the agent fills a fixed template."}
            </span>
          </form>
        )}
      </div>
      )}

      {clockAllowed.ok && readout.daysRun < readout.durationDays && (
        <form action={advancePilotClockAction.bind(null, launch.id)} className="mt-5 flex flex-wrap items-center gap-2 rounded-xl bg-cream p-3 text-sm">
          <span className="font-semibold">Demo:</span> move the pilot clock forward
          <select name="days" defaultValue={String(readout.durationDays - readout.daysRun)} className="w-20">
            {[1, 3, 7, 14].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
            {![1, 3, 7, 14].includes(readout.durationDays - readout.daysRun) && (
              <option value={readout.durationDays - readout.daysRun}>{readout.durationDays - readout.daysRun}</option>
            )}
          </select>
          days
          <button className={ghostButtonClass}>Move</button>
        </form>
      )}

      <Source>{readout.source}. Targets and stop rule locked at Gate 1.</Source>
    </Card>
  );
}
