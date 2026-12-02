import Link from "next/link";
import { recordSpotCheckAction } from "@/app/actions";
import { actorName, getLaunch, getSpotCheck, getUser } from "@/lib/data/store";
import { getCurrentUser } from "@/lib/session";
import { canSpotCheck, LEVEL_LABEL, SAMPLE_SHARE } from "@/lib/rules/spotcheck";
import { dateTime } from "@/lib/format";
import { Card, ghostButtonClass } from "@/components/ui";

export default async function SpotCheckPage() {
  const user = await getCurrentUser();
  const reviewer = canSpotCheck(user).ok;
  const sc = getSpotCheck();
  const checked = new Map(sc.checks.map((c) => [c.eventId, c]));
  const done = sc.sample.filter((e) => checked.has(e.id)).length;

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-4xl">Monthly Spot-check</h1>
        <p className="mt-1 max-w-2xl text-muted">
          Finance and Quality review {Math.round(SAMPLE_SHARE * 100)}% of the agents&rsquo; outputs each month. Each error lowers
          that agent&rsquo;s autonomy by one level. Agents never check themselves.
        </p>
      </div>

      <Card>
        <h2 className="font-sans! text-lg">Agent Autonomy</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sc.agents.map((a) => (
            <li key={a.agent} className="rounded-xl bg-cream px-4 py-3">
              <div className="font-semibold">{a.label}</div>
              <div className="text-sm text-muted">{LEVEL_LABEL[a.level]}</div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">
          Below Level 3, the Tiering, Finance, Ops capacity and Pilot Analyst results no longer count on their own: a person in the
          owning team (Quality, Finance, Ops Excellence, the Experiment Lead) confirms each result on the launch page before the
          gate accepts it.
        </p>
      </Card>

      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-sans! text-lg">Sample for {sc.month}</h2>
          <span className="text-sm text-muted">
            {sc.sample.length} of {sc.outputs} agent outputs · {done} checked
          </span>
        </div>
        {sc.sample.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No agent outputs this month yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-hairline">
            {sc.sample.map((e) => {
              const c = checked.get(e.id);
              const launch = e.launchId ? getLaunch(e.launchId) : undefined;
              return (
                <li key={e.id} className="py-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold">{e.action}</div>
                      {e.details && <div className="text-muted">{e.details}</div>}
                      <div className="text-xs text-muted">
                        {actorName(e.actor)} ·{" "}
                        {launch ? (
                          <Link href={`/launches/${launch.id}`} className="underline">
                            {launch.name}
                          </Link>
                        ) : (
                          "—"
                        )}{" "}
                        · v{e.recordVersion ?? "–"} · {dateTime(e.at)}
                      </div>
                    </div>
                    {c && (
                      <span
                        className={`shrink-0 rounded-full px-3 py-1 text-[13px] font-semibold ${c.verdict === "correct" ? "bg-teal text-cream" : "bg-maroon text-cream"}`}
                      >
                        {c.verdict === "correct" ? "Correct" : "Error"}
                      </span>
                    )}
                  </div>
                  {c ? (
                    <p className="mt-1 text-xs">
                      {getUser(c.userId)?.name} · {dateTime(c.at)}
                      {c.note && <> · &ldquo;{c.note}&rdquo;</>}
                    </p>
                  ) : reviewer ? (
                    <form action={recordSpotCheckAction.bind(null, e.id)} className="mt-2 flex flex-wrap items-center gap-2">
                      <input name="note" maxLength={500} className="min-w-0 flex-1" placeholder="Note (required for an error)" />
                      <button name="verdict" value="correct" className={ghostButtonClass}>
                        Correct
                      </button>
                      <button name="verdict" value="error" className={`${ghostButtonClass} text-maroon`}>
                        Error
                      </button>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {!reviewer && <p className="mt-3 text-xs text-muted">Read only. Switch &ldquo;Viewing as&rdquo; to Finance or Quality to check.</p>}
      </Card>
    </main>
  );
}
