import { overrideFinanceBlock } from "@/app/actions";
import { financeStatus } from "@/lib/agents/finance";
import { getUser } from "@/lib/data/store";
import { dateTime } from "@/lib/format";
import type { Launch, User } from "@/lib/types";
import { buttonClass, Card, CardTitle, FinanceChip, Source } from "@/components/ui";
import { canOverrideFinance } from "@/lib/rules/permissions";

export function FinanceCard({ launch, user }: { launch: Launch; user: User }) {
  const check = launch.financeCheck;
  const status = financeStatus(check);

  return (
    <Card>
      <CardTitle aside={<FinanceChip status={status} />}>Finance Agent</CardTitle>
      {!check ? (
        <p className="text-sm text-muted">Not checked yet.</p>
      ) : (
        <>
          <ul className="space-y-2 text-sm">
            {check.items.map((i) => (
              <li key={i.label} className="flex gap-2">
                <span
                  aria-label={i.ok ? "Passes" : "Fails"}
                  className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    i.ok ? "bg-butter text-teal ring-1 ring-hairline" : "bg-maroon text-cream"
                  }`}
                >
                  {i.ok ? "✓" : "✕"}
                </span>
                <span>
                  <b>{i.label}</b>
                  <span className="block text-muted">{i.detail}</span>
                </span>
              </li>
            ))}
          </ul>

          {status === "block" && (
            <div className="mt-4 rounded-xl bg-salmon/40 p-3 text-sm">
              <p className="font-semibold text-maroon">Blocked. This launch can&rsquo;t pass Spec lock until it&rsquo;s fixed or Finance overrides it.</p>
              {canOverrideFinance(user) ? (
                <form action={overrideFinanceBlock.bind(null, launch.id)} className="mt-3 space-y-2">
                  <label className="block">
                    <span className="mb-1 block text-[13px] font-semibold">Reason for override</span>
                    <textarea
                      name="reason"
                      required
                      minLength={10}
                      maxLength={500}
                      rows={2}
                      className="w-full"
                      placeholder="e.g. Traffic driver: expected to lift coffee attachment"
                    />
                  </label>
                  <button className={buttonClass}>Override block</button>
                </form>
              ) : (
                <p className="mt-2 text-muted">
                  Only a Finance person can override it. The Launch Owner can change the price or the recipe instead.
                </p>
              )}
            </div>
          )}

          {check.override && (
            <div className="mt-4 rounded-xl bg-cream p-3 text-sm">
              <p className="font-semibold">
                Overridden by {getUser(check.override.userId)?.name ?? "Finance"} · {dateTime(check.override.at)}
              </p>
              <p className="mt-1">&ldquo;{check.override.reason}&rdquo;</p>
              <p className="mt-1 text-xs text-muted">Lapses automatically if the price or margin changes.</p>
            </div>
          )}
        </>
      )}
      <p className="mt-4 text-xs text-muted">
        The agent applies Finance&rsquo;s limits on every change. It never sets the final price.
      </p>
      <Source>sample data, limits set by Finance</Source>
    </Card>
  );
}
