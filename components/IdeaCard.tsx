import Link from "next/link";
import type { Category, Idea, User } from "@/lib/types";
import { pickIdeaAction, researchIdeaAction } from "@/app/actions";
import { canPickIdea, canResearchIdea, PICK_REASON_MIN, SOURCE_LABEL } from "@/lib/rules/ideas";
import { ResearchBlock, ResearchButton } from "@/components/ResearchBlock";
import { CATEGORY_LABEL } from "@/lib/labels";
import { egp } from "@/lib/format";
import { buttonClass, CategoryChip, TierBadge } from "@/components/ui";

const RISK_STYLE = { low: "bg-butter text-teal", medium: "bg-peach text-coffee", high: "bg-maroon text-cream" } as const;

export function IdeaCard({ idea, user, owners, submitter }: { idea: Idea; user: User; owners: User[]; submitter: string }) {
  const c = idea.scoutCard;
  const pick = canPickIdea(user, idea);
  const research = canResearchIdea(user, idea);
  return (
    <article id={idea.id} className="scroll-mt-24 rounded-2xl bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted">
            {idea.id} · {idea.kind === "portfolio_prompt" ? "Portfolio prompt" : `Submitted by ${submitter}`} · {SOURCE_LABEL[idea.source]}
            {idea.status === "carried_over" && " · Carried over"}
          </p>
          <h3 className="mt-1 text-xl leading-snug">{idea.title}</h3>
        </div>
        {c && (
          <span className="rounded-full bg-sun px-3 py-1 text-sm font-bold text-teal" title="Scout's rank. The council decides.">
            Rank {c.rank}
          </span>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {idea.category && <CategoryChip category={idea.category} />}
        {idea.priceEgp && <span className="rounded-full bg-cream px-3 py-1 text-[13px] font-semibold">About {egp(idea.priceEgp)}</span>}
      </div>
      <p className="mt-3 text-sm">{idea.evidence}</p>

      {c && (
        <div className="mt-4 rounded-2xl bg-cream p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">Scout card</p>
            <span className="rounded-full bg-teal px-3 py-1 text-[12px] font-semibold text-cream">
              {c.source === "ai" ? "AI draft" : "AI draft · template"}
            </span>
          </div>
          <p className="text-sm">{c.whyNow}</p>
          {c.grossProfit && (
            <div className="mt-3 rounded-xl bg-white p-3">
              <p className="text-xs text-muted">Gross profit it could add, per month on every store</p>
              <p className="font-display text-2xl font-bold">
                {egp(c.grossProfit.lowEgp)}–{egp(c.grossProfit.highEgp)}
              </p>
              <p className="text-xs text-muted">
                Middle {egp(c.grossProfit.midEgp)}: {c.grossProfit.method}.
              </p>
              <p className="mt-1 text-xs text-muted">Source: {c.grossProfit.source}</p>
            </div>
          )}
          {c.persona && (
            <p className="mt-3 text-sm">
              <span className="font-semibold">Most for {c.persona.name}.</span> {c.persona.why}{" "}
              <span className="text-xs text-muted">({c.persona.source})</span>
            </p>
          )}
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted">Provisional tier</dt>
              <dd className="mt-1">
                <TierBadge tier={c.provisionalTier} />
              </dd>
              <dd className="mt-1 text-xs text-muted">{c.provisionalTierReasons.join("; ")}</dd>
            </div>
            <div>
              <dt className="text-muted">Rough sales</dt>
              <dd className="font-semibold">
                {c.salesRange.low}–{c.salesRange.high} {c.salesRange.unit}
              </dd>
              <dd className="text-xs text-muted">Source: {c.salesRange.source}</dd>
            </div>
            <div>
              <dt className="text-muted">Margin range</dt>
              <dd className="font-semibold">
                {c.marginRangePct.low === c.marginRangePct.high ? `About ${c.marginRangePct.low}` : `${c.marginRangePct.low}–${c.marginRangePct.high}`}%
              </dd>
              <dd className="text-xs text-muted">Source: {c.marginRangePct.source}</dd>
            </div>
          </dl>
          <p className="mt-3 text-sm font-semibold">Evidence</p>
          <ul className="mt-1 space-y-1 text-sm">
            {c.evidence.map((e) => (
              <li key={e.text}>
                {e.text} <span className="text-xs text-muted">({e.source})</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold">
            The case against
            <span className={`rounded-full px-2.5 py-0.5 text-xs ${RISK_STYLE[c.cannibalisationRisk.level]}`}>
              Cannibalisation {c.cannibalisationRisk.level}
            </span>
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
            {c.caseAgainst.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          {c.research && <ResearchBlock research={c.research} />}
          {research.ok && (
            <ResearchButton
              run={researchIdeaAction.bind(null, idea.id)}
              label={c.research ? "Research the web again" : "Research trends and buzz on the web"}
            />
          )}
          <p className="mt-3 text-xs text-muted">Why this rank: {c.rankReasons.join(" · ")}. Scout ranks; it never picks.</p>
        </div>
      )}

      {idea.status === "picked" && idea.pick ? (
        <p className="mt-4 text-sm">
          Picked {idea.pick.at.slice(0, 10)}: {idea.pick.reason}{" "}
          {idea.launchId && (
            <Link href={`/launches/${idea.launchId}`} className="font-semibold underline">
              Open {idea.launchId}
            </Link>
          )}
        </p>
      ) : pick.ok ? (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold">Record the council&rsquo;s pick</summary>
          <form action={pickIdeaAction.bind(null, idea.id)} className="mt-3 space-y-3">
            <label className="block">
              <span className="mb-1 block text-[13px] font-semibold">Owner (Launch Owner)</span>
              <select name="ownerId" required className="w-full">
                {owners.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[13px] font-semibold">Product working name</span>
              <input name="name" maxLength={200} defaultValue={idea.title} className="w-full" />
            </label>
            {!idea.category && (
              <label className="block">
                <span className="mb-1 block text-[13px] font-semibold">Category</span>
                <select name="category" required className="w-full">
                  {(Object.keys(CATEGORY_LABEL) as Category[]).map((k) => (
                    <option key={k} value={k}>
                      {CATEGORY_LABEL[k]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!idea.priceEgp && (
              <label className="block">
                <span className="mb-1 block text-[13px] font-semibold">Working price (EGP)</span>
                <input name="price" type="number" min={1} step="0.5" required className="w-full" />
              </label>
            )}
            <label className="block">
              <span className="mb-1 block text-[13px] font-semibold">The council&rsquo;s reason</span>
              <textarea name="reason" required minLength={PICK_REASON_MIN} rows={2} maxLength={500} className="w-full" />
            </label>
            <p className="text-xs text-muted">
              The pick is this launch&rsquo;s bet decision (Gate 0). It creates the Launch Record in Design, linked to this idea, and is logged
              with the budget left and free menu slots.
            </p>
            <button className={buttonClass}>Pick and create the Launch Record</button>
          </form>
        </details>
      ) : (
        <p className="mt-4 text-xs text-muted">{pick.why}</p>
      )}
    </article>
  );
}
