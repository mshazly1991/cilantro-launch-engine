import { updateLimitsAction } from "@/app/actions";
import { getLimits } from "@/lib/data/store";
import { getCurrentUser } from "@/lib/session";
import { canEditLimits } from "@/lib/rules/permissions";
import { CATEGORY_DOT, CATEGORY_LABEL } from "@/lib/labels";
import { egp } from "@/lib/format";
import { Card, ghostButtonClass } from "@/components/ui";
import type { Category } from "@/lib/types";

export default async function LimitsPage() {
  const user = await getCurrentUser();
  const editable = canEditLimits(user);
  const limits = getLimits();
  const categories = Object.keys(limits.categories) as Category[];

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-4xl">Finance Limits</h1>
        <p className="mt-1 max-w-2xl text-muted">
          Finance sets these once. The Finance agent applies them to every launch on every change, and the tiering agent
          uses the price band. {editable ? "" : "Only Finance can change them."}
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {categories.map((c) => {
          const l = limits.categories[c];
          return (
            <Card key={c}>
              <h2 className="mb-4 flex items-center gap-2 font-sans! text-lg">
                <span className={`h-2.5 w-2.5 rounded-full ${CATEGORY_DOT[c]}`} aria-hidden />
                {CATEGORY_LABEL[c]}
              </h2>
              {editable ? (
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
                    <dt className="text-muted">Price band</dt>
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

      <Card>
        <h2 className="font-sans! text-lg">This Quarter</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted">Launch budget</dt>
            <dd className="font-semibold">{egp(limits.quarter.launchBudgetEgp)}</dd>
          </div>
          <div>
            <dt className="text-muted">Menu slots (one in, one out)</dt>
            <dd className="font-semibold">{limits.quarter.menuSlots}</dd>
          </div>
          <div>
            <dt className="text-muted">Live pilots per area</dt>
            <dd className="font-semibold">{limits.quarter.maxLivePilotsPerArea}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-muted">Source: sample data. Budget and menu-slot checks come with the gates milestone.</p>
      </Card>
    </main>
  );
}
