import Link from "next/link";
import { getMenuAssessment, getMenuSlots, getUser, listLaunches } from "@/lib/data/store";
import { ON_MENU } from "@/lib/rules/portfolio";
import { DECISION_STYLE } from "@/components/MenuReviewCard";
import { getCurrentUser } from "@/lib/session";
import { portfolioMix, TARGET_MIX } from "@/lib/rules/mix";
import { marginPct } from "@/lib/rules/cost";
import { canCreateLaunch } from "@/lib/rules/permissions";
import { GATE_STATUS_LABEL, TIER_INFO } from "@/lib/labels";
import { GATE_NAME, nextGate } from "@/lib/rules/gates";
import { pct } from "@/lib/format";
import { buttonClass, CategoryChip, FinanceChip, StageChip, TierBadge } from "@/components/ui";
import { financeStatus } from "@/lib/agents/finance";
import type { Tier } from "@/lib/types";

const TIERS: Tier[] = [1, 2, 3];

export default async function PortfolioPage() {
  const user = await getCurrentUser();
  const launches = [...listLaunches()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const mix = portfolioMix(launches);
  const live = launches.filter((l) => l.stage === "pilot").length;
  const blocked = launches.filter((l) => financeStatus(l.financeCheck) === "block").length;
  const slots = getMenuSlots();

  return (
    <main className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl leading-tight">Launch Portfolio</h1>
          <p className="mt-1 text-muted">Every product from idea to the menu, in one place.</p>
        </div>
        {canCreateLaunch(user) && (
          <Link href="/launches/new" className={buttonClass}>
            New launch
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* The one Happy Yellow moment on this view */}
        <section className="rounded-3xl bg-sun p-6 text-teal shadow-glow lg:col-span-2">
          <h2 className="text-2xl">Risk Mix Against 60 / 30 / 10</h2>
          <p className="mt-1 text-sm">
            {mix.total} active launches. Tiers are set by the tiering agent from each Launch Record.
          </p>
          <div className="mt-5 space-y-4">
            {TIERS.map((t) => (
              <div key={t}>
                <div className="flex justify-between text-sm font-semibold">
                  <span>
                    Tier {t} · {TIER_INFO[t].name}
                  </span>
                  <span>
                    {mix.counts[t]} · {pct(mix.pct[t], 0)} <span className="font-normal">(target {TARGET_MIX[t]}%)</span>
                  </span>
                </div>
                <div className="relative mt-1.5 h-3 rounded-full bg-butter">
                  <div className="h-3 rounded-full bg-teal" style={{ width: `${Math.min(mix.pct[t], 100)}%` }} />
                  <div
                    className="absolute -top-1 h-5 w-0.5 rounded bg-coffee"
                    style={{ left: `${TARGET_MIX[t]}%` }}
                    title={`Target ${TARGET_MIX[t]}%`}
                  />
                </div>
              </div>
            ))}
          </div>
          {mix.warnings.length > 0 && (
            <ul className="mt-5 space-y-1 text-sm font-semibold">
              {mix.warnings.map((w) => (
                <li key={w}>⚑ {w}</li>
              ))}
            </ul>
          )}
        </section>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-1 lg:gap-6">
          <section className="rounded-2xl bg-white p-4 shadow-card sm:p-6">
            <p className="text-[13px] font-semibold text-muted">Active launches</p>
            <p className="font-display text-4xl font-bold">{mix.total}</p>
          </section>
          <section className="rounded-2xl bg-white p-4 shadow-card sm:p-6">
            <p className="text-[13px] font-semibold text-muted">New items on the menu</p>
            <p className={`font-display text-4xl font-bold ${slots.full ? "text-maroon" : ""}`}>
              {slots.used} <span className="font-sans text-base font-semibold text-muted">of {slots.total} slots</span>
            </p>
            {slots.full && (
              <p className="mt-1 text-xs font-semibold text-maroon">
                Full. One in, one out: the next Scale needs a product taken off first.
              </p>
            )}
          </section>
          <section className="rounded-2xl bg-white p-4 shadow-card sm:p-6">
            <p className="text-[13px] font-semibold text-muted">Live pilots</p>
            <p className="font-display text-4xl font-bold">{live}</p>
          </section>
          <section className="rounded-2xl bg-white p-4 shadow-card sm:p-6">
            <p className="text-[13px] font-semibold text-muted">Finance blocks</p>
            <p className={`font-display text-4xl font-bold ${blocked > 0 ? "text-maroon" : ""}`}>{blocked}</p>
          </section>
        </div>
      </div>

      <section>
        <h2 className="mb-4 text-2xl">Launches</h2>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {launches.map((l) => (
            <Link
              key={l.id}
              href={`/launches/${l.id}`}
              className="group rounded-2xl bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-xl leading-snug group-hover:underline">{l.name}</h3>
                <span className="text-xs text-muted">{l.id}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <TierBadge tier={l.tier} />
                <FinanceChip status={financeStatus(l.financeCheck)} />
                <CategoryChip category={l.category} />
                <StageChip stage={l.stage} />
              </div>
              {(() => {
                const g = nextGate(l);
                const st = g && l.gates?.[g];
                return g && st && l.stage !== "stopped" && l.stage !== "retired" ? (
                  <p className="mt-3 text-sm">
                    <span className="text-muted">Next:</span> <b>Gate {g.slice(1)} · {GATE_NAME[g]}</b>{" "}
                    <span className="text-muted">· {GATE_STATUS_LABEL[st.status]}</span>
                  </p>
                ) : null;
              })()}
              {ON_MENU.includes(l.stage) &&
                (() => {
                  const a = getMenuAssessment(l.id);
                  return (
                    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                      <span className="text-muted">Day {a.daysLive} on the menu ·</span>
                      {a.due ? (
                        <>
                          <span className="text-muted">agent proposes</span>
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${DECISION_STYLE[a.proposal]}`}>
                            {a.proposal.toUpperCase()}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted">
                          {a.checkpoint !== undefined ? `review on Day ${a.checkpoint}` : "kept after Day 90"}
                        </span>
                      )}
                    </p>
                  );
                })()}
              <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
                <div>
                  <dt className="text-muted">Margin</dt>
                  <dd className="font-semibold">{pct(marginPct(l.spec))}</dd>
                </div>
                <div>
                  <dt className="text-muted">Owner</dt>
                  <dd className="font-semibold">{getUser(l.ownerId)?.name ?? "—"}</dd>
                </div>
              </dl>
            </Link>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted">Source: sample data (illustrative prices and costs).</p>
      </section>
    </main>
  );
}
