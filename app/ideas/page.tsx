import Link from "next/link";
import { closeCouncilAction } from "@/app/actions";
import { getCouncilFacts, getUser, listIdeas, listUsers } from "@/lib/data/store";
import { getCurrentUser } from "@/lib/session";
import { canCloseCouncil, canSubmitIdea, isPickable } from "@/lib/rules/ideas";
import { egp } from "@/lib/format";
import { buttonClass, ghostButtonClass } from "@/components/ui";
import { IdeaCard } from "@/components/IdeaCard";

export default async function IdeaInboxPage() {
  const user = await getCurrentUser();
  const ideas = listIdeas();
  const open = ideas.filter(isPickable).sort((a, b) => (a.scoutCard?.rank ?? 999) - (b.scoutCard?.rank ?? 999));
  const picked = ideas.filter((i) => i.status === "picked").sort((a, b) => (b.pick?.at ?? "").localeCompare(a.pick?.at ?? ""));
  const owners = listUsers().filter((u) => u.role === "launch_owner");
  const facts = getCouncilFacts();
  const name = (id: string) => (id === "system" ? "the portfolio" : getUser(id)?.name ?? id);

  return (
    <main className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl leading-tight">Idea Inbox</h1>
          <p className="mt-1 text-muted">
            Anyone submits ideas. Scout writes a card for each and ranks them. The monthly Launch Council picks; every launch starts here.
          </p>
        </div>
        {canSubmitIdea(user).ok && (
          <Link href="/ideas/new" className={buttonClass}>
            Submit an idea
          </Link>
        )}
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl bg-white p-4 shadow-card sm:p-6">
          <p className="text-[13px] font-semibold text-muted">Launch budget left this quarter</p>
          <p className={`font-display text-3xl font-bold ${facts.budgetLeftEgp <= 0 ? "text-maroon" : ""}`}>{egp(facts.budgetLeftEgp)}</p>
          <p className="text-xs text-muted">of {egp(facts.budgetEgp)} (Finance rule)</p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-card sm:p-6">
          <p className="text-[13px] font-semibold text-muted">Free menu slots</p>
          <p className="font-display text-3xl font-bold">{facts.freeMenuSlots}</p>
          <p className="text-xs text-muted">One in, one out</p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-card sm:p-6">
          <p className="text-[13px] font-semibold text-muted">Council month</p>
          <p className="font-display text-3xl font-bold">{facts.month}</p>
          {canCloseCouncil(user).ok ? (
            <form action={closeCouncilAction} className="mt-2">
              <button className={ghostButtonClass}>Close this month&rsquo;s council</button>
            </form>
          ) : (
            <p className="text-xs text-muted">Unpicked ideas carry over when the council closes the month.</p>
          )}
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-2xl">Waiting for the Council ({open.length})</h2>
        {open.length === 0 ? (
          <p className="text-muted">The inbox is empty.</p>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {open.map((i) => (
              <IdeaCard key={i.id} idea={i} user={user} owners={owners} submitter={name(i.submittedBy)} />
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-4 text-2xl">Picked ({picked.length})</h2>
        <ul className="divide-y divide-hairline rounded-2xl bg-white shadow-card">
          {picked.map((i) => (
            <li key={i.id} id={i.id} className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-3 text-sm">
              <span>
                <span className="text-muted">{i.id}</span> <b>{i.title}</b>
                <span className="text-muted">
                  {i.pick?.decidedBy === "system" ? ` · ${i.pick.reason}` : ` · picked by ${name(i.pick?.decidedBy ?? "")}: ${i.pick?.reason}`}
                </span>
              </span>
              {i.launchId && (
                <Link href={`/launches/${i.launchId}`} className="font-semibold underline">
                  {i.launchId}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
