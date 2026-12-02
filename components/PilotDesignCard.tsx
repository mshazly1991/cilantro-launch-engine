import { addThreshold, removeThreshold, savePilotSetup, useSuggestedControlsAction } from "@/app/actions";
import { getControlSuggestion } from "@/lib/data/store";
import { CONTROL_RULE } from "@/lib/rules/controls";

const sameStores = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
import { pilotDesignAccess, thresholdsLocked } from "@/lib/rules/gates";
import { METRIC_LABEL } from "@/lib/labels";
import type { Launch, Store, ThresholdMetric, User } from "@/lib/types";
import { Card, CardTitle, ghostButtonClass } from "@/components/ui";

function LockReason() {
  return (
    <input
      name="lockReason"
      required
      minLength={10}
      maxLength={500}
      className="w-full"
      placeholder="CEO: reason for changing locked targets"
    />
  );
}

export function PilotDesignCard({ launch, user, stores }: { launch: Launch; user: User; stores: Store[] }) {
  const pd = launch.pilotDesign;
  const access = pilotDesignAccess(user, launch);
  const editable = access !== "none";
  const needsReason = access === "edit_with_reason";
  const locked = thresholdsLocked(launch);
  const name = (id: string) => stores.find((s) => s.id === id)?.name ?? id;
  const suggestion = access === "edit" ? getControlSuggestion(launch.id) : [];

  return (
    <Card>
      <CardTitle
        aside={
          locked ? (
            <span className="rounded-full bg-teal px-3 py-1 text-[13px] font-semibold text-cream">Locked at Gate 1</span>
          ) : undefined
        }
      >
        Pilot Design
      </CardTitle>
      <p className="mb-4 text-sm text-muted">
        {locked
          ? needsReason
            ? "Targets are frozen. As CEO you can change them, and every change is logged with your reason."
            : !launch.lockedAt
              ? "Targets, stores and stop rule stay frozen after Iterate. Only the CEO can change them, with a reason."
              : "Targets, stores and stop rule were frozen at Spec lock. Nobody can move the goalposts during the pilot."
          : "Set by the Launch Owner or Experiment Lead. Everything here freezes at Gate 1."}
      </p>

      <h3 className="font-sans! text-[13px] font-semibold text-muted">Pass thresholds</h3>
      <ul className="mt-2 space-y-2">
        {(pd?.thresholds ?? []).map((t, i) => (
          <li key={`${t.metric}-${i}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cream px-4 py-2.5 text-sm">
            <span>
              {METRIC_LABEL[t.metric]} <b>{t.operator === ">=" ? "at least" : "at most"} {t.value}</b>
            </span>
            {editable && (
              <form action={removeThreshold.bind(null, launch.id, i)} className="flex items-center gap-2">
                {needsReason && <LockReason />}
                <button className="text-xs font-semibold text-muted hover:underline">Remove</button>
              </form>
            )}
          </li>
        ))}
        {(pd?.thresholds.length ?? 0) === 0 && <li className="text-sm text-muted">No thresholds yet.</li>}
      </ul>
      {editable && (
        <form action={addThreshold.bind(null, launch.id)} className="mt-3 grid gap-2 rounded-xl bg-cream p-3 sm:grid-cols-6">
          <select name="metric" className="sm:col-span-3" defaultValue="attachment_pct">
            {(Object.keys(METRIC_LABEL) as ThresholdMetric[]).map((m) => (
              <option key={m} value={m}>
                {METRIC_LABEL[m]}
              </option>
            ))}
          </select>
          <select name="operator" defaultValue=">=">
            <option value=">=">at least</option>
            <option value="<=">at most</option>
          </select>
          <input name="value" type="number" step="any" required placeholder="Value" />
          <button className={ghostButtonClass}>Add</button>
          {needsReason && (
            <div className="sm:col-span-6">
              <LockReason />
            </div>
          )}
        </form>
      )}

      {access === "edit" && suggestion.length > 0 && !sameStores(suggestion, pd?.controlStoreIds ?? []) && (
        <div className="mt-6 rounded-xl bg-butter p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold">Suggestion</span>
            <b>Pilot Analyst suggests control stores: {suggestion.map(name).join(", ")}</b>
          </div>
          <p className="mt-1 text-xs text-muted">
            Rule: {CONTROL_RULE}.{suggestion.length < (pd?.testStoreIds.length ?? 0) && " Not enough free stores for one per test store."}
          </p>
          <form action={useSuggestedControlsAction.bind(null, launch.id)} className="mt-2">
            <button className={ghostButtonClass}>Use these control stores</button>
          </form>
        </div>
      )}

      {editable ? (
        <form action={savePilotSetup.bind(null, launch.id)} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {(["test", "control"] as const).map((kind) => (
              <fieldset key={kind}>
                <legend className="mb-2 text-[13px] font-semibold">{kind === "test" ? "Test stores" : "Control stores"}</legend>
                <div className="grid grid-cols-2 gap-1.5 text-sm">
                  {stores.map((s) => (
                    <label key={s.id} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        name={kind}
                        value={s.id}
                        defaultChecked={(kind === "test" ? pd?.testStoreIds : pd?.controlStoreIds)?.includes(s.id)}
                      />
                      {s.name} <span className="text-xs text-muted">A{s.area}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <label className="block">
              <span className="mb-1 block text-[13px] font-semibold">Days</span>
              <input name="duration" type="number" min={1} defaultValue={pd?.durationDays ?? 14} className="w-full" />
            </label>
            <label className="block sm:col-span-3">
              <span className="mb-1 block text-[13px] font-semibold">Stop rule</span>
              <input name="stopRule" defaultValue={pd?.stopRule ?? ""} maxLength={300} className="w-full" />
            </label>
          </div>
          {needsReason && <LockReason />}
          <button className={ghostButtonClass}>Save pilot design</button>
        </form>
      ) : (
        <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-[13px] font-semibold text-muted">Test stores</dt>
            <dd>{pd?.testStoreIds.map(name).join(", ") || "—"}</dd>
          </div>
          <div>
            <dt className="text-[13px] font-semibold text-muted">Control stores</dt>
            <dd>{pd?.controlStoreIds.map(name).join(", ") || "—"}</dd>
          </div>
          <div>
            <dt className="text-[13px] font-semibold text-muted">Duration</dt>
            <dd>{pd ? `${pd.durationDays} days${pd.startDate ? `, from ${pd.startDate}` : ""}` : "—"}</dd>
          </div>
          <div>
            <dt className="text-[13px] font-semibold text-muted">Stop rule</dt>
            <dd>{pd?.stopRule || "—"}</dd>
          </div>
        </dl>
      )}
    </Card>
  );
}
