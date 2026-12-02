import { markUrgentAction } from "@/app/actions";
import { getLimits, getUser } from "@/lib/data/store";
import { canMarkUrgent } from "@/lib/rules/permissions";
import { ruleValue } from "@/lib/rules/rulebook";
import { earliestPilotStart, noticeOk } from "@/lib/rules/schedule";
import { todayIso } from "@/lib/rules/pilot";
import { dateTime } from "@/lib/format";
import type { Launch, User } from "@/lib/types";
import { Card, CardTitle, ghostButtonClass } from "@/components/ui";

/** Stores get N working days' notice after Gate 1 (IT's rule). The Launch Owner can mark it Urgent, with a reason. */
export function NoticeCard({ launch, user }: { launch: Launch; user: User }) {
  if (launch.stage !== "prepare") return null;
  const days = ruleValue(getLimits().quarter, "noticeWorkingDays");
  const earliest = earliestPilotStart(launch, days);
  const ok = noticeOk(launch, todayIso(), days);
  const urgent = canMarkUrgent(user, launch);

  return (
    <Card>
      <CardTitle
        aside={
          <span className={`rounded-full px-3 py-1 text-[13px] font-semibold ${ok ? "bg-teal text-cream" : "bg-butter text-coffee ring-1 ring-hairline"}`}>
            {launch.urgent ? "Urgent" : ok ? "Notice given" : "Waiting"}
          </span>
        }
      >
        Store Notice
      </CardTitle>
      <p className="text-sm">
        Stores get {days} working days&rsquo; notice (Sunday to Thursday) after Gate 1.
        {earliest && <> The pilot can start from <b>{earliest}</b>.</>}
      </p>
      {launch.urgent && (
        <p className="mt-2 rounded-xl bg-cream p-3 text-sm">
          Marked Urgent by {getUser(launch.urgent.userId)?.name} on {dateTime(launch.urgent.at)}: &ldquo;{launch.urgent.reason}&rdquo;
        </p>
      )}
      {urgent.ok && !ok && (
        <details className="mt-3 rounded-xl bg-cream px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold">Mark Urgent: go live sooner</summary>
          <form action={markUrgentAction.bind(null, launch.id)} className="mt-2 space-y-2">
            <textarea name="reason" required minLength={10} rows={2} className="w-full" placeholder="Why the stores need less notice" />
            <button className={ghostButtonClass}>Mark Urgent</button>
          </form>
        </details>
      )}
    </Card>
  );
}
