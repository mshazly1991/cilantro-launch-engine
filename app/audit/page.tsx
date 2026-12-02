import Link from "next/link";
import { resetDemoData } from "@/app/actions";
import { actorName, getLaunch, listAudit } from "@/lib/data/store";
import { dateTime } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import { Card, ghostButtonClass } from "@/components/ui";

export default function AuditPage() {
  const events = listAudit();
  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl">Audit Log</h1>
          <p className="mt-1 text-muted">
            Every action by a person or an agent: who, their role, what, the record version, when and why. Entries can&rsquo;t be
            edited or deleted; a demo reset adds to the log and keeps the history.
          </p>
        </div>
        <form action={resetDemoData}>
          <button className={ghostButtonClass}>Reset demo data</button>
        </form>
      </div>
      <Card className="p-0! overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="bg-butter text-left text-[13px]">
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Who</th>
                <th className="px-4 py-3">Launch</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Version</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id} className="border-b border-hairline align-top last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{dateTime(e.at)}</td>
                  <td className="px-4 py-3 font-semibold">
                    {actorName(e.actor)}
                    {e.actor.startsWith("agent:") && (
                      <span className="ml-2 rounded-full bg-peach px-2 py-0.5 text-xs">Agent</span>
                    )}
                    {e.role && e.role !== "agent" && e.role !== "system" && (
                      <span className="block text-xs font-normal text-muted">{ROLE_LABEL[e.role]}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {e.launchId ? (
                      <Link href={`/launches/${e.launchId}`} className="hover:underline">
                        {getLaunch(e.launchId)?.name ?? e.launchId}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">{e.action}</div>
                    {e.details && <div className="text-muted">{e.details}</div>}
                    {e.reason && <div className="italic">Reason: {e.reason}</div>}
                  </td>
                  <td className="px-4 py-3">{e.recordVersion ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </main>
  );
}
