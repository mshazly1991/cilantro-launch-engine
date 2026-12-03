import type { FormulatorDraft, Launch, RecipeOption } from "@/lib/types";
import { applyFormulationAction, askFormulatorAction, researchRecipeAction } from "@/app/actions";
import { egp } from "@/lib/format";
import { buttonClass, ghostButtonClass, Source } from "@/components/ui";
import { ResearchBlock, ResearchButton } from "@/components/ResearchBlock";

/** Older drafts (before milestone 14) have one recipe at the top level. */
function optionsOf(f: FormulatorDraft): RecipeOption[] {
  if (f.recipeOptions?.length) return f.recipeOptions;
  return [
    {
      label: "Recipe",
      summary: "",
      ingredients: f.ingredients,
      equipment: f.equipment,
      prepSeconds: f.prepSeconds,
      costEgp: f.costEgp,
      withinCostLimit: true,
      priceOptions: f.priceOptions,
      impact: { score: 0, reasons: [] },
      ease: { score: 0, reasons: [] },
      newItems: [],
      prepMethod: f.prepMethod ?? [],
    },
  ];
}

function ScoreLine({ label, score, reasons }: { label: string; score: number; reasons: string[] }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer">
        {label} <b>{score}</b>/100
      </summary>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted">
        {reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </details>
  );
}

function RecipeCard({ launch, f, o, i, canApply }: { launch: Launch; f: FormulatorDraft; o: RecipeOption; i: number; canApply: boolean }) {
  const recommended = f.recipeOptions ? i === (f.recommended ?? 0) : false;
  const scored = !!f.recipeOptions;
  return (
    <article className="rounded-xl bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-sans! text-sm font-bold">{o.label}</h4>
        {recommended && <span className="rounded-full bg-sun px-2.5 py-0.5 text-[11px] font-semibold text-teal">Recommended</span>}
        {!o.withinCostLimit && <span className="rounded-full bg-maroon px-2.5 py-0.5 text-[11px] font-semibold text-cream">Over the cost limit</span>}
      </div>
      {o.summary && <p className="mt-1 text-xs text-muted">{o.summary}</p>}
      {scored && (
        <div className="mt-2 grid gap-1 sm:grid-cols-2">
          <ScoreLine label="Impact" score={o.impact.score} reasons={o.impact.reasons} />
          <ScoreLine label="Ease" score={o.ease.score} reasons={o.ease.reasons} />
        </div>
      )}
      <ul className="mt-2 space-y-1 text-sm">
        {o.ingredients.map((x) => (
          <li key={x.name} className="flex justify-between gap-3">
            <span className="min-w-0">
              {x.name} {x.isNew && <span className="rounded-full bg-coffee px-2 py-0.5 text-[11px] font-semibold text-cream">New</span>}
            </span>
            <span className="whitespace-nowrap text-muted">
              {x.qty} {x.unit} · {egp(Math.round(x.qty * x.unitCostEgp * 100) / 100)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm">
        Cost per unit <b>{egp(o.costEgp)}</b>
        {f.costLimit && <span className="text-muted"> (limit {egp(f.costLimit.maxEgp)})</span>} · {o.prepSeconds} s at the station
      </p>
      <p className="text-xs text-muted">Equipment: {o.equipment.map((e) => e.name + (e.isNew ? " (new)" : "")).join(", ")}</p>
      {o.newItems.length > 0 && <p className="mt-1 text-xs text-maroon">New, counts toward the tier: {o.newItems.join(", ")}</p>}
      {o.prepMethod.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold">Preparation method</summary>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5">
            {o.prepMethod.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <p className="mt-1 text-xs text-muted">Template from the recipe. Quality sets the standards and food-safety temperatures.</p>
        </details>
      )}
      {canApply ? (
        <form action={applyFormulationAction.bind(null, launch.id)} className="mt-3 space-y-2">
          {scored && <input type="hidden" name="recipeOption" value={i} />}
          <p className="text-[13px] font-semibold">Choose the price (your decision)</p>
          {o.priceOptions.map((p, pi) => (
            <label key={p.label} className="flex items-center gap-2 text-sm">
              <input type="radio" name="priceOption" value={pi} defaultChecked={pi === 1} />
              {p.label}: <b>{egp(p.priceEgp)}</b> · margin {p.marginPct}%{!p.inBand && " · set by the price band"}
            </label>
          ))}
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="priceOption" value="keep" /> Keep today&rsquo;s price ({egp(launch.spec.proposedPriceEgp)})
          </label>
          <button className={recommended || !scored ? buttonClass : ghostButtonClass}>Apply this recipe</button>
        </form>
      ) : (
        <p className="mt-2 text-xs text-muted">Prices: {o.priceOptions.map((p) => `${p.label} ${egp(p.priceEgp)} (${p.marginPct}%)`).join(" · ")}</p>
      )}
    </article>
  );
}

/** Formulator (Design, Level 1): scored recipes, the recommended one first. The Launch Owner chooses and applies. */
export function FormulatorPanel({ launch, owner }: { launch: Launch; owner: boolean }) {
  const f = launch.formulatorDraft;
  const stale = f && !f.appliedAt && f.recordVersion !== launch.version;
  const options = f ? optionsOf(f) : [];
  const order = f ? options.map((o, i) => ({ o, i })).sort((a, b) => Number(b.i === f.recommended) - Number(a.i === f.recommended)) : [];
  const canApply = !!f && owner && !f.appliedAt && !stale;
  return (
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
          {f.persona && (
            <p className="mt-2 text-sm">
              <b>Built for {f.persona.name}.</b> {f.persona.why} <span className="text-xs text-muted">({f.persona.source})</span>
            </p>
          )}
          <div className="mt-3 space-y-3">
            {order.map(({ o, i }) => (
              <RecipeCard key={o.label} launch={launch} f={f} o={o} i={i} canApply={canApply} />
            ))}
          </div>
          {f.caseAgainst && f.caseAgainst.length > 0 && (
            <>
              <p className="mt-3 text-sm font-semibold">The case against the recommended recipe</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                {f.caseAgainst.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </>
          )}
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
            {f.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          {f.research && <ResearchBlock research={f.research} />}
          {owner && !f.appliedAt && (
            <ResearchButton run={researchRecipeAction.bind(null, launch.id)} label={f.research ? "Research recipes again" : "Research recipes on the web"} />
          )}
          {f.appliedAt && <p className="mt-3 text-sm font-semibold">Applied by the Launch Owner on {f.appliedAt.slice(0, 10)}.</p>}
          {stale && <p className="mt-3 text-sm text-maroon">The record changed since this draft (version {f.recordVersion}). Draft again to apply.</p>}
          {f.costLimit && <p className="mt-2 text-xs text-muted">Cost limit: {f.costLimit.source}.</p>}
          <Source>{f.source}</Source>
        </>
      )}
    </section>
  );
}
