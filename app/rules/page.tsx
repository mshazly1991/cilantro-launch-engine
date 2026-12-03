import { updateLimitsAction, updateRuleAction } from "@/app/actions";
import { getLimits } from "@/lib/data/store";
import { getCurrentUser } from "@/lib/session";
import { canEditLimits } from "@/lib/rules/permissions";
import { canEditRule, RULES, ruleValue } from "@/lib/rules/rulebook";
import { CATEGORY_DOT, CATEGORY_LABEL, ROLE_LABEL } from "@/lib/labels";
import { egp } from "@/lib/format";
import { Card, ghostButtonClass } from "@/components/ui";
import type { Category } from "@/lib/types";

export default async function RulesPage() {
  const user = await getCurrentUser();
  const financeEdits = canEditLimits(user);
  const limits = getLimits();
  const categories = Object.keys(limits.categories) as Category[];

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-4xl">Rules</h1>
        <p className="mt-1 max-w-2xl text-muted">
          The business rules the agents apply. Each rule belongs to one team, and only that team changes it. Everyone else reads
          them. Every change is in the audit log.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-2xl">Margin and Price Band</h2>
        <p className="text-sm text-muted">
          Owned by Finance. Margin is on the price without 14% VAT. The Finance agent applies them on every change; the tiering
          agent uses the price band. {financeEdits ? "" : "Only Finance can change them."}
        </p>
        <div className="grid gap-5 md:grid-cols-2">
          {categories.map((c) => {
            const l = limits.categories[c];
            return (
              <Card key={c}>
                <h3 className="mb-4 flex items-center gap-2 font-sans! text-lg">
                  <span className={`h-2.5 w-2.5 rounded-full ${CATEGORY_DOT[c]}`} aria-hidden />
                  {CATEGORY_LABEL[c]}
                </h3>
                {financeEdits ? (
                  <form action={updateLimitsAction.bind(null, c)} className="grid grid-cols-3 gap-3">
                    <label className="block">
                      <span className="mb-1 block text-[13px] font-semibold">Min margin %</span>
                      <input name="minMargin" type="number" min={0} max={100} step="0.5" defaultValue={l.minMarginPct} className="w-full" />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[13px] font-semibold">Lowest price</span>
                      <input name="bandMin" type="number" min={0} step="1" defaultValue={l.priceBandMinEgp} className="w-full" />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[13px] font-semibold">Highest price</span>
                      <input name="bandMax" type="number" min={0} step="1" defaultValue={l.priceBandMaxEgp} className="w-full" />
                    </label>
                    <div className="col-span-3">
                      <button className={ghostButtonClass}>Save limits</button>
                    </div>
                  </form>
                ) : (
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-muted">Minimum margin</dt>
                      <dd className="font-display text-2xl font-bold">{l.minMarginPct}%</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Price band (incl. VAT)</dt>
                      <dd className="font-semibold">
                        {egp(l.priceBandMinEgp)}–{egp(l.priceBandMaxEgp)}
                      </dd>
                    </div>
                  </dl>
                )}
              </Card>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-2xl">Operating Rules</h2>
        <Card>
          <ul className="divide-y divide-hairline">
            {RULES.map((r) => {
              const value = ruleValue(limits.quarter, r.key);
              const mine = canEditRule(user, r.key).ok;
              return (
                <li key={r.key} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <div className="font-semibold">{r.label}</div>
                    <div className="text-xs text-muted">
                      Owner: {ROLE_LABEL[r.owner]} · Applied by: {r.enforcedBy}
                    </div>
                  </div>
                  {mine ? (
                    <form action={updateRuleAction.bind(null, r.key)} className="flex items-center gap-2">
                      <input
                        name="value"
                        type="number"
                        min={r.min}
                        max={r.max}
                        step={r.step ?? 1}
                        defaultValue={value}
                        aria-label={r.label}
                        className="w-28"
                      />
                      <span className="text-xs text-muted">{r.unit}</span>
                      <button className={ghostButtonClass}>Save</button>
                    </form>
                  ) : (
                    <span className="font-semibold">
                      {r.key === "launchBudgetEgp" ? egp(value) : r.key === "assistantDailyCapUsd" ? `USD ${value.toFixed(2)}` : `${value} ${r.unit}`}
                    </span>
                  )}
                </li>
              );
            })}
            <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div>
                <div className="font-semibold">Pilot length</div>
                <div className="text-xs text-muted">Owner: Launch Council · Applied by: the Pilot Analyst</div>
              </div>
              <span className="font-semibold">14 days (7 allowed for Tier 1)</span>
            </li>
            <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div>
                <div className="font-semibold">Food-safety and shelf-life sign-off</div>
                <div className="text-xs text-muted">Owner: Quality · Applied by: Gate 1, for every tier</div>
              </div>
              <span className="font-semibold">Always required. Quality&rsquo;s veto is absolute.</span>
            </li>
          </ul>
        </Card>
        <p className="text-xs text-muted">Values are starting assumptions from the spec, to confirm with each owner. Source: sample data.</p>
      </section>
    </main>
  );
}
