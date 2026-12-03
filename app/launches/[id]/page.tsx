import Link from "next/link";
import { notFound } from "next/navigation";
import {
  addEquipment,
  addStandard,
  removeStandard,
  addIngredient,
  removeEquipment,
  removeIngredient,
  toggleEquipment,
  toggleIngredient,
  toggleScopeFlag,
  updateBasics,
} from "@/app/actions";
import { actorName, getBand, getLaunch, getUser, listAudit } from "@/lib/data/store";
import { getCurrentUser } from "@/lib/session";
import { canEditSpec } from "@/lib/rules/permissions";
import { bomCostEgp, marginPct, priceWithinBand } from "@/lib/rules/cost";
import { TIER_INFO } from "@/lib/labels";
import { dateTime, egp, pct } from "@/lib/format";
import { buttonClass, Card, CardTitle, CategoryChip, ghostButtonClass, Source, StageChip } from "@/components/ui";
import { FinanceCard } from "@/components/FinanceCard";
import { GatesPanel } from "@/components/GatesPanel";
import { PilotDesignCard } from "@/components/PilotDesignCard";
import { TeamPacksCard } from "@/components/TeamPacksCard";
import { getGateContext, getMenuAssessment, getReadout, listStores } from "@/lib/data/store";
import { PilotReadoutCard } from "@/components/PilotReadoutCard";
import { MenuReviewCard } from "@/components/MenuReviewCard";
import { CapacityCard } from "@/components/CapacityCard";
import { CloseOutCard } from "@/components/CloseOutCard";
import { NoticeCard } from "@/components/NoticeCard";
import { TastingCard } from "@/components/TastingCard";
import { AgentConfirmCard } from "@/components/AgentConfirmCard";
import { DesignAgentsCard } from "@/components/DesignAgentsCard";
import { StudioCard } from "@/components/StudioCard";
import { SetupCard } from "@/components/SetupCard";
import { GuardianCard } from "@/components/GuardianCard";
import { LAUNCH_ANCHOR } from "@/lib/rules/waiting";

/** Clears the sticky header when jumped to; hidden when the card renders nothing. */
const ANCHOR = "scroll-mt-24 empty:hidden";

function NewToggle({ isNew, editable, action, label }: { isNew: boolean; editable: boolean; action: () => Promise<void>; label: string }) {
  const style = isNew ? "bg-coffee text-cream" : "bg-butter text-coffee ring-1 ring-hairline";
  const text = isNew ? "New" : "Existing";
  if (!editable) return <span className={`rounded-full px-3 py-1 text-[13px] font-semibold ${style}`}>{text}</span>;
  return (
    <form action={action}>
      <button
        className={`rounded-full px-3 py-1 text-[13px] font-semibold transition hover:opacity-80 ${style}`}
        title={`Mark ${label} as ${isNew ? "existing" : "new"}`}
      >
        {text}
      </button>
    </form>
  );
}

export default async function LaunchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const launch = getLaunch(id);
  if (!launch) notFound();

  const user = await getCurrentUser();
  const editable = canEditSpec(user, launch);
  const band = getBand(launch.category);
  const { spec } = launch;
  const cost = bomCostEgp(spec);
  const margin = marginPct(spec);
  const inBand = priceWithinBand(spec, band);
  const info = TIER_INFO[launch.tier];
  const events = listAudit(launch.id).slice(0, 10);
  const ctx = getGateContext(launch.id);
  const stores = listStores();
  const menu = getMenuAssessment(launch.id);

  return (
    <main className="space-y-6">
      <Link href="/" className="text-sm font-semibold hover:underline">
        ← Portfolio
      </Link>

      <div>
        <h1 className="text-4xl leading-tight">{launch.name}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <CategoryChip category={launch.category} />
          <StageChip stage={launch.stage} />
          <span className="text-muted">
            {launch.id} · Version {launch.version} · Owner {getUser(launch.ownerId)?.name ?? "—"} · From idea{" "}
            <Link href={`/ideas#${launch.ideaId}`} className="font-semibold underline">
              {launch.ideaId}
            </Link>
          </span>
        </div>
        {!editable && (
          <p className="mt-3 text-sm text-muted">
            Read only.{" "}
            {user.role === "admin"
              ? "The Admin manages users and roles only, and never edits launch data."
              : launch.lockedAt
                ? "The record was locked at Gate 1 · Spec lock."
                : "Only a Launch Owner edits the Launch Record."}
          </p>
        )}
      </div>

      {/* Anchors: "Waiting for you" links straight to these cards (LAUNCH_ANCHOR in lib/rules/waiting.ts). */}
      <div id={LAUNCH_ANCHOR.gates} className={ANCHOR}>
        <GatesPanel launch={launch} user={user} ctx={ctx} menuProposal={menu.due ? menu.proposal : undefined} />
      </div>

      <div id={LAUNCH_ANCHOR.agents} className={ANCHOR}>
        <AgentConfirmCard launch={launch} user={user} />
      </div>

      <div id={LAUNCH_ANCHOR.closeOut} className={ANCHOR}>
        <CloseOutCard launch={launch} user={user} />
      </div>

      <div id={LAUNCH_ANCHOR.guardian} className={ANCHOR}>
        <GuardianCard launch={launch} user={user} />
      </div>

      <MenuReviewCard launch={launch} user={user} assessment={menu} />

      <PilotReadoutCard launch={launch} user={user} readout={getReadout(launch.id)} />

      <NoticeCard launch={launch} user={user} />

      <div id={LAUNCH_ANCHOR.packs} className={ANCHOR}>
        <TeamPacksCard launch={launch} user={user} />
      </div>

      <div id={LAUNCH_ANCHOR.setup} className={ANCHOR}>
        <SetupCard launch={launch} user={user} />
      </div>

      <div id={LAUNCH_ANCHOR.studio} className={ANCHOR}>
        <StudioCard launch={launch} user={user} />
      </div>

      <DesignAgentsCard launch={launch} user={user} />

      <TastingCard launch={launch} user={user} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card>
            <CardTitle>Product</CardTitle>
            {editable ? (
              <form action={updateBasics.bind(null, launch.id)} className="grid gap-4 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-[13px] font-semibold">Description</span>
                  <textarea name="description" rows={2} maxLength={500} defaultValue={spec.description} className="w-full" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[13px] font-semibold">Proposed price (EGP)</span>
                  <input name="price" type="number" min={1} step="0.5" defaultValue={spec.proposedPriceEgp} className="w-full" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[13px] font-semibold">Capex (EGP)</span>
                  <input name="capex" type="number" min={0} step="1000" defaultValue={spec.capexEgp} className="w-full" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[13px] font-semibold">Target customer</span>
                  <input name="targetCustomer" maxLength={200} defaultValue={spec.targetCustomer ?? ""} className="w-full" placeholder="Who is it for?" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[13px] font-semibold">Extra prep time at the station (seconds)</span>
                  <input name="prepSeconds" type="number" min={0} step="5" defaultValue={spec.prepSeconds ?? 0} className="w-full" />
                </label>
                <div className="sm:col-span-2">
                  <button className={buttonClass}>Save</button>
                </div>
              </form>
            ) : (
              <div className="space-y-2">
                <p>{spec.description || "No description yet."}</p>
                <p className="text-sm">
                  Price <b>{egp(spec.proposedPriceEgp)}</b> · Capex <b>{egp(spec.capexEgp)}</b> · Prep <b>{spec.prepSeconds ?? 0} seconds</b>
                </p>
                <p className="text-sm">
                  For: <b>{spec.targetCustomer || "—"}</b>
                </p>
              </div>
            )}
          </Card>

          <Card>
            <CardTitle aside={<span className="text-[13px] text-muted">Tap a status to change it</span>}>Ingredients</CardTitle>
            {spec.ingredients.length === 0 ? (
              <p className="text-sm text-muted">No ingredients yet.</p>
            ) : (
              <div className="-mx-2 overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="bg-butter text-left text-[13px]">
                      <th className="rounded-l-lg px-2 py-2">Ingredient</th>
                      <th className="px-2 py-2">Quantity</th>
                      <th className="px-2 py-2">Cost</th>
                      <th className="px-2 py-2">Ingredient</th>
                      <th className="px-2 py-2">Supplier</th>
                      <th className="rounded-r-lg px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {spec.ingredients.map((ing, i) => (
                      <tr key={`${ing.name}-${i}`} className="border-b border-hairline last:border-0">
                        <td className="px-2 py-2.5">
                          <div className="font-semibold">{ing.name}</div>
                          <div className="text-xs text-muted">{ing.supplier}</div>
                        </td>
                        <td className="px-2 py-2.5">
                          {ing.qty} {ing.unit}
                        </td>
                        <td className="px-2 py-2.5">{egp(Math.round(ing.qty * ing.unitCostEgp * 100) / 100)}</td>
                        <td className="px-2 py-2.5">
                          <NewToggle
                            isNew={ing.isNew}
                            editable={editable}
                            label={ing.name}
                            action={toggleIngredient.bind(null, launch.id, i, "isNew")}
                          />
                        </td>
                        <td className="px-2 py-2.5">
                          <NewToggle
                            isNew={ing.supplierIsNew}
                            editable={editable}
                            label={`the supplier for ${ing.name}`}
                            action={toggleIngredient.bind(null, launch.id, i, "supplierIsNew")}
                          />
                        </td>
                        <td className="px-2 py-2.5 text-right">
                          {editable && (
                            <form action={removeIngredient.bind(null, launch.id, i)}>
                              <button className="text-xs font-semibold text-muted hover:underline" title={`Remove ${ing.name}`}>
                                Remove
                              </button>
                            </form>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {editable && (
              <form action={addIngredient.bind(null, launch.id)} className="mt-5 grid gap-3 rounded-xl bg-cream p-4 sm:grid-cols-6">
                <input name="name" required placeholder="Ingredient" className="sm:col-span-2" />
                <input name="supplier" placeholder="Supplier" className="sm:col-span-2" />
                <input name="qty" type="number" min={0} step="any" required placeholder="Qty" />
                <input name="unit" placeholder="Unit" />
                <input name="unitCost" type="number" min={0} step="any" required placeholder="EGP per unit" className="sm:col-span-2" />
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                  <input type="checkbox" name="isNew" /> New ingredient
                </label>
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                  <input type="checkbox" name="supplierIsNew" /> New supplier
                </label>
                <button className={`${ghostButtonClass} sm:col-span-2`}>Add ingredient</button>
              </form>
            )}
          </Card>

          <Card>
            <CardTitle>Equipment and Scope</CardTitle>
            <ul className="divide-y divide-hairline">
              {spec.equipment.map((eq, i) => (
                <li key={`${eq.name}-${i}`} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="font-semibold">{eq.name}</span>
                  <span className="flex items-center gap-3">
                    <NewToggle isNew={eq.isNew} editable={editable} label={eq.name} action={toggleEquipment.bind(null, launch.id, i)} />
                    {editable && (
                      <form action={removeEquipment.bind(null, launch.id, i)}>
                        <button className="text-xs font-semibold text-muted hover:underline">Remove</button>
                      </form>
                    )}
                  </span>
                </li>
              ))}
              {spec.equipment.length === 0 && <li className="py-2.5 text-sm text-muted">No equipment listed.</li>}
            </ul>
            {editable && (
              <form action={addEquipment.bind(null, launch.id)} className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-cream p-4">
                <input name="name" required placeholder="Equipment" className="min-w-0 flex-1" />
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="isNew" /> New
                </label>
                <button className={ghostButtonClass}>Add equipment</button>
              </form>
            )}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["newCategory", "New category for the menu", spec.newCategory],
                  ["newPartner", "New partner", spec.newPartner],
                ] as const
              ).map(([flag, label, value]) => (
                <div key={flag} className="flex items-center justify-between rounded-xl bg-cream px-4 py-3">
                  <span className="text-sm font-semibold">{label}</span>
                  {editable ? (
                    <form action={toggleScopeFlag.bind(null, launch.id, flag)}>
                      <button className={ghostButtonClass}>{value ? "Yes" : "No"}</button>
                    </form>
                  ) : (
                    <span className="text-sm font-semibold">{value ? "Yes" : "No"}</span>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardTitle>Measurable Standards</CardTitle>
            <p className="mb-3 text-sm text-muted">
              What a good one measures, with how far it may be off. The Launch Owner adds them before Spec lock; Quality checks them at Gate 1.
              Training, the Quality checklist and the Guardian&rsquo;s store audits use them.
            </p>
            {spec.standards.length === 0 ? (
              <p className="text-sm font-semibold">No standards yet. Gate 1 needs at least one.</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {spec.standards.map((s, i) => (
                  <li key={`${s.attribute}-${i}`} className="flex items-start justify-between gap-2 rounded-xl bg-cream px-4 py-3">
                    <div>
                      <div className="text-[13px] font-semibold text-muted">{s.attribute}</div>
                      <div className="font-display text-2xl font-bold">
                        {s.target} {s.unit} <span className="font-sans text-sm font-semibold">± {s.tolerance}</span>
                      </div>
                    </div>
                    {editable && (
                      <form action={removeStandard.bind(null, launch.id, i)}>
                        <button className="text-xs font-semibold text-muted hover:underline" title={`Remove ${s.attribute}`}>
                          Remove
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {editable && (
              <form action={addStandard.bind(null, launch.id)} className="mt-5 grid gap-3 rounded-xl bg-cream p-4 sm:grid-cols-6">
                <input name="attribute" required placeholder="What is measured (e.g. Weight)" className="sm:col-span-3" aria-label="What is measured" />
                <input name="target" type="number" step="any" required placeholder="Target" aria-label="Target" />
                <input name="tolerance" type="number" min={0} step="any" required placeholder="± Tolerance" aria-label="Tolerance" />
                <input name="unit" required placeholder="Unit (g, °C)" aria-label="Unit" />
                <button className={`${ghostButtonClass} sm:col-span-2`}>Add standard</button>
              </form>
            )}
          </Card>

          <PilotDesignCard launch={launch} user={user} stores={stores} />
        </div>

        <aside className="min-w-0 space-y-6">
          {/* The one Happy Yellow moment on this view */}
          <section className="rounded-3xl bg-sun p-6 text-teal shadow-glow">
            <p className="text-[13px] font-semibold">Risk tier</p>
            <p className="font-display text-4xl font-bold">Tier {launch.tier}</p>
            <p className="text-lg font-bold">{info.name}</p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
              {launch.tierReasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <div className="mt-4 space-y-1 border-t border-teal/20 pt-4 text-sm">
              <p>
                <b>Who decides:</b> {info.decider}
              </p>
              <p>
                <b>Speed:</b> {info.time}
              </p>
            </div>
            <p className="mt-4 text-xs">Set by the tiering agent from this record. Nobody can change it by hand.</p>
          </section>

          <Card>
            <CardTitle>Cost and Margin</CardTitle>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt>Cost per unit (BOM)</dt>
                <dd className="font-semibold">{egp(cost)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Proposed price</dt>
                <dd className="font-semibold">{egp(spec.proposedPriceEgp)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Gross margin</dt>
                <dd className="font-semibold">{pct(margin)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Category minimum</dt>
                <dd className="font-semibold">{pct(band.minMarginPct, 0)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Price band</dt>
                <dd className="font-semibold">
                  {egp(band.priceBandMinEgp)}–{egp(band.priceBandMaxEgp)} {inBand ? "" : "· outside"}
                </dd>
              </div>
            </dl>
            <Source>sample data, limits set by Finance</Source>
          </Card>

          <div id={LAUNCH_ANCHOR.finance} className={ANCHOR}>
            <FinanceCard launch={launch} user={user} />
          </div>

          <div id={LAUNCH_ANCHOR.capacity} className={ANCHOR}>
            <CapacityCard launch={launch} user={user} />
          </div>

          <Card>
            <CardTitle aside={<Link href="/audit" className="text-[13px] font-semibold hover:underline">All</Link>}>
              Activity
            </CardTitle>
            <ol className="space-y-3 text-sm">
              {events.map((e) => (
                <li key={e.id} className="border-l-2 border-hairline pl-3">
                  <div className="font-semibold">{e.action}</div>
                  {e.details && <div className="text-muted">{e.details}</div>}
                  {e.reason && <div className="italic">Reason: {e.reason}</div>}
                  <div className="text-xs text-muted">
                    {actorName(e.actor)} · v{e.recordVersion ?? "–"} · {dateTime(e.at)}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </aside>
      </div>
    </main>
  );
}
