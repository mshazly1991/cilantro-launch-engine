import { completeCloseOutAction } from "@/app/actions";
import { canCompleteCloseOut } from "@/lib/rules/closeout";
import { getUser } from "@/lib/data/store";
import { ROLE_LABEL } from "@/lib/labels";
import { dateTime } from "@/lib/format";
import type { Launch, User } from "@/lib/types";
import { Card, CardTitle, ghostButtonClass } from "@/components/ui";

/** W24: after Stop or Kill, IT deactivates the product and Supply Chain clears the stock. Stores are already told. */
export function CloseOutCard({ launch, user }: { launch: Launch; user: User }) {
  const tasks = launch.closeOut;
  if (!tasks?.length) return null;
  const done = tasks.filter((t) => t.doneAt).length;

  return (
    <Card>
      <CardTitle aside={<span className="text-[13px] font-semibold">{done} of {tasks.length} done</span>}>Taking It Off</CardTitle>
      <p className="mb-3 text-sm text-muted">
        {launch.stage === "stopped" ? "Stopped." : "Killed at Gate 4."} The stores were told the same day (see the audit log). Each team closes its own task.
      </p>
      <ul className="space-y-2">
        {tasks.map((t) => {
          const can = canCompleteCloseOut(user, launch, t.key);
          return (
            <li key={t.key} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cream px-4 py-3 text-sm">
              <span>
                <b>{t.label}</b>
                <span className="block text-muted">
                  {ROLE_LABEL[t.role]} · by {t.dueDate}
                  {t.doneAt && ` · done by ${getUser(t.doneBy ?? "")?.name ?? t.doneBy}, ${dateTime(t.doneAt)}`}
                </span>
              </span>
              {t.doneAt ? (
                <span className="rounded-full bg-butter px-3 py-1 text-[13px] font-semibold text-teal ring-1 ring-hairline">✓ Done</span>
              ) : can.ok ? (
                <form action={completeCloseOutAction.bind(null, launch.id, t.key)}>
                  <button className={ghostButtonClass}>Mark done</button>
                </form>
              ) : (
                <span className="rounded-full bg-white px-3 py-1 text-[13px] font-semibold text-muted">Open</span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
