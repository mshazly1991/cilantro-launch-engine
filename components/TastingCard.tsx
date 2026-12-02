import { recordCustomerTestAction, recordTasteTestAction } from "@/app/actions";
import { getUser } from "@/lib/data/store";
import { TASTE_LABEL } from "@/lib/rules/gates";
import { canRecordTests } from "@/lib/rules/permissions";
import type { Launch, User } from "@/lib/types";
import { Card, CardTitle, ghostButtonClass, Source } from "@/components/ui";

const TASTE_STYLE = { good: "bg-teal text-cream", rework: "bg-orange text-cream", reject: "bg-maroon text-cream" } as const;

/** W7/W8: taste and customer tests, recorded by the Launch Owner in Design. Both are needed at Spec lock. */
export function TastingCard({ launch, user }: { launch: Launch; user: User }) {
  if (launch.stage === "find") return null;
  const can = canRecordTests(user, launch).ok;
  const taste = launch.tasteTest;
  const customer = launch.customerTest;
  if (!can && !taste && !customer && launch.stage !== "design") return null;

  return (
    <Card>
      <CardTitle>Taste and Customer Tests</CardTitle>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl bg-cream p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-muted">Tasting Team</span>
            {taste ? (
              <span className={`rounded-full px-3 py-0.5 text-[13px] font-semibold ${TASTE_STYLE[taste.result]}`}>{TASTE_LABEL[taste.result]}</span>
            ) : (
              <span className="text-[13px] text-muted">Not recorded</span>
            )}
          </div>
          {taste && (
            <p className="mt-2 text-sm">
              {taste.note && <>&ldquo;{taste.note}&rdquo; · </>}
              {taste.date} · recorded by {getUser(taste.recordedBy)?.name}
            </p>
          )}
          {can && (
            <form action={recordTasteTestAction.bind(null, launch.id)} className="mt-3 space-y-2">
              <fieldset className="flex flex-wrap gap-2 text-sm">
                {(["good", "rework", "reject"] as const).map((r) => (
                  <label key={r} className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1 font-semibold">
                    <input type="radio" name="result" value={r} required defaultChecked={taste?.result === r} /> {TASTE_LABEL[r]}
                  </label>
                ))}
              </fieldset>
              <input name="note" maxLength={300} className="w-full" placeholder="What the Tasting Team said (needed for Rework or Reject)" />
              <button className={ghostButtonClass}>Record taste result</button>
            </form>
          )}
        </div>
        <div className="rounded-xl bg-cream p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-muted">Customer test</span>
            {customer ? (
              <span className="font-display text-2xl font-bold">{customer.score}/10</span>
            ) : (
              <span className="text-[13px] text-muted">Not recorded</span>
            )}
          </div>
          {customer && (
            <p className="mt-2 text-sm">
              {customer.people} customers{customer.note && <> · &ldquo;{customer.note}&rdquo;</>} · {customer.date} · recorded by{" "}
              {getUser(customer.recordedBy)?.name}
            </p>
          )}
          {can && (
            <form action={recordCustomerTestAction.bind(null, launch.id)} className="mt-3 grid grid-cols-2 gap-2">
              <input name="score" type="number" min={0} max={10} step="0.1" required placeholder="Score out of 10" />
              <input name="people" type="number" min={1} step="1" required placeholder="Customers" />
              <input name="note" maxLength={300} className="col-span-2" placeholder="What customers said" />
              <button className={`${ghostButtonClass} col-span-2`}>Record customer test</button>
            </form>
          )}
        </div>
      </div>
      <p className="mt-3 text-xs text-muted">Spec lock needs a Good taste result and a customer test. Iterate asks for both again.</p>
      <Source>Tasting Team and CRM, recorded by the Launch Owner</Source>
    </Card>
  );
}
