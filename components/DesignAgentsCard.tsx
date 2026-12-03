import type { Launch, User } from "@/lib/types";
import { applyFormulationAction, applyForecastAction, askFormulatorAction, askForecasterAction, researchForecastAction } from "@/app/actions";
import { ResearchBlock, ResearchButton } from "@/components/ResearchBlock";
import { canEditSpec } from "@/lib/rules/permissions";
import { egp } from "@/lib/format";
import { buttonClass, Card, CardTitle, ghostButtonClass, Source } from "@/components/ui";

const AiTag = () => <span className="rounded-full bg-teal px-3 py-1 text-[12px] font-semibold text-cream">AI draft · rule-based</span>;

/** Formulator and Forecaster (Design, Level 1). They draft; the Launch Owner applies and chooses the price. */
export function DesignAgentsCard({ launch, user }: { launch: Launch; user: User }) {
  if (launch.stage !== "design") return null;
  const owner = canEditSpec(user, launch);
  const f = launch.formulatorDraft;
  const fc = launch.forecastDraft;
  const fStale = f && !f.appliedAt && f.recordVersion !== launch.version;

  return (
    <Card>
      <CardTitle aside={<AiTag />}>Design Agents</CardTitle>
      <p className="text-sm text-muted">
        The Formulator drafts the recipe, cost and three price options; the Forecaster estimates demand from comparable products. The Launch
        Owner applies them and chooses the price. Then the tiering, Finance and capacity agents check the record as usual.
      </p>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="min-w-0 rounded-2xl bg-cream p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-sans! text-base font-bold">Formulator</h3>
            {owner && (
              <form action={askFormulatorAction.bind(null, launch.id)}>
                <button className={ghostButtonClass}>{f ? "Draft again" : "Draft the recipe"}</button>
              </form>
            )}
          </div>
          {!f ? (
            <p className="mt-2 text-sm text-muted">No draft yet.</p>
          ) : (
            <>
              <ul className="mt-3 space-y-1 text-sm">
                {f.ingredients.map((i) => (
                  <li key={i.name} className="flex justify-between gap-3">
                    <span className="min-w-0">
                      {i.name} {i.isNew && <span className="rounded-full bg-coffee px-2 py-0.5 text-[11px] font-semibold text-cream">New</span>}
                    </span>
                    <span className="whitespace-nowrap text-muted">
                      {i.qty} {i.unit} · {egp(Math.round(i.qty * i.unitCostEgp * 100) / 100)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm">
                Cost per unit <b>{egp(f.costEgp)}</b> · Equipment: {f.equipment.map((e) => e.name + (e.isNew ? " (new)" : "")).join(", ")}
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
                {f.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              {f.appliedAt ? (
                <p className="mt-3 text-sm font-semibold">Applied by the Launch Owner on {f.appliedAt.slice(0, 10)}.</p>
              ) : fStale ? (
                <p className="mt-3 text-sm text-maroon">The record changed since this draft (version {f.recordVersion}). Draft again to apply.</p>
              ) : owner ? (
                <form action={applyFormulationAction.bind(null, launch.id)} className="mt-3 space-y-2">
                  <p className="text-[13px] font-semibold">Choose the price (your decision)</p>
                  {f.priceOptions.map((p, i) => (
                    <label key={p.label} className="flex items-center gap-2 text-sm">
                      <input type="radio" name="priceOption" value={i} defaultChecked={i === 1} />
                      {p.label}: <b>{egp(p.priceEgp)}</b> · margin {p.marginPct}%{!p.inBand && " · set by the price band"}
                    </label>
                  ))}
                  <label className="flex items-center gap-2 text-sm">
                    <input type="radio" name="priceOption" value="keep" /> Keep today&rsquo;s price ({egp(launch.spec.proposedPriceEgp)})
                  </label>
                  <button className={buttonClass}>Apply to the record</button>
                </form>
              ) : (
                <ul className="mt-3 space-y-1 text-sm">
                  {f.priceOptions.map((p) => (
                    <li key={p.label}>
                      {p.label}: <b>{egp(p.priceEgp)}</b> · margin {p.marginPct}%
                    </li>
                  ))}
                </ul>
              )}
              <Source>{f.source}</Source>
            </>
          )}
        </section>

        <section className="min-w-0 rounded-2xl bg-cream p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-sans! text-base font-bold">Forecaster</h3>
            {owner && (
              <form action={askForecasterAction.bind(null, launch.id)}>
                <button className={ghostButtonClass}>{fc ? "Estimate again" : "Estimate demand"}</button>
              </form>
            )}
          </div>
          {!fc ? (
            <p className="mt-2 text-sm text-muted">No estimate yet. Today&rsquo;s forecast: {launch.spec.forecastUnitsPerStorePerDay} units per store per day.</p>
          ) : (
            <>
              <p className="mt-3 font-display text-3xl font-bold">
                {fc.unitsPerStorePerDay} <span className="font-sans text-sm font-semibold">units per store per day</span>
              </p>
              <p className="text-sm text-muted">
                Range {fc.low}–{fc.high}
              </p>
              <p className="mt-2 text-sm">{fc.method}</p>
              {fc.comparables.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm">
                  {fc.comparables.map((c) => (
                    <li key={c.launchId ?? `${c.name}:${c.basis}`} className="flex justify-between gap-3">
                      <span className="min-w-0">{c.name}</span>
                      <span className="text-right text-muted">
                        <b className="text-coffee">{c.units}</b> · {c.basis}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {fc.adjustments.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
                  {fc.adjustments.map((a) => (
                    <li key={a.label}>
                      {a.label}: {a.pct > 0 ? "+" : ""}
                      {a.pct}%
                    </li>
                  ))}
                </ul>
              )}
              {fc.totals && (
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-xl bg-white p-3">
                    <p className="text-xs text-muted">
                      Pilot ({fc.totals.pilotStores} stores, {fc.totals.pilotDays} days)
                    </p>
                    <p className="font-bold">{fc.totals.pilotUnits.toLocaleString("en-US")} units</p>
                    <p>EGP {fc.totals.pilotNetSalesEgp.toLocaleString("en-US")} net sales</p>
                  </div>
                  <div className="rounded-xl bg-white p-3">
                    <p className="text-xs text-muted">A month on all {fc.totals.rolloutStores} stores</p>
                    <p className="font-bold">{fc.totals.monthlyUnits.toLocaleString("en-US")} units</p>
                    <p>EGP {fc.totals.monthlyNetSalesEgp.toLocaleString("en-US")} net sales</p>
                  </div>
                  <p className="col-span-2 text-xs text-muted">Source: {fc.totals.source}</p>
                </div>
              )}
              {fc.materials && fc.materials.length > 0 && (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-muted">
                      <tr>
                        <th className="py-1 pr-2 font-semibold">Material</th>
                        <th className="py-1 pr-2 text-right font-semibold">Per unit</th>
                        <th className="py-1 pr-2 text-right font-semibold">Pilot</th>
                        <th className="py-1 text-right font-semibold">A month</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fc.materials.map((m) => (
                        <tr key={m.ingredient} className="border-t border-coffee/10">
                          <td className="py-1 pr-2">
                            {m.ingredient}
                            {m.isNew && <span className="ml-1 rounded-full bg-sun px-1.5 text-[10px] font-semibold text-teal">New</span>}
                          </td>
                          <td className="py-1 pr-2 text-right">
                            {m.perUnit} {m.unit}
                          </td>
                          <td className="py-1 pr-2 text-right">
                            {m.pilotQty.toLocaleString("en-US")} {m.unit}
                          </td>
                          <td className="py-1 text-right">
                            {m.monthlyQty.toLocaleString("en-US")} {m.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-1 text-xs text-muted">Source: the Spec&rsquo;s recipe × the units above. Supply Chain confirms the order.</p>
                </div>
              )}
              {fc.research && <ResearchBlock research={fc.research} />}
              {owner && !fc.appliedAt && (
                <ResearchButton
                  run={researchForecastAction.bind(null, launch.id)}
                  label={fc.research ? "Research similar launches again" : "Research similar launches on the web"}
                />
              )}
              {fc.appliedAt ? (
                <p className="mt-3 text-sm font-semibold">Applied by the Launch Owner on {fc.appliedAt.slice(0, 10)}.</p>
              ) : (
                owner && (
                  <form action={applyForecastAction.bind(null, launch.id)} className="mt-3">
                    <button className={buttonClass}>Use this forecast</button>
                  </form>
                )
              )}
              <Source>{fc.source}</Source>
            </>
          )}
        </section>
      </div>
    </Card>
  );
}
