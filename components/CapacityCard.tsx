import { overrideCapacityAction } from "@/app/actions";
import { canOverrideCapacity, capacityStatus, type CapacityStatus } from "@/lib/rules/capacity";
import { getUser } from "@/lib/data/store";
import { dateTime } from "@/lib/format";
import type { Launch, User } from "@/lib/types";
import { buttonClass, Card, CardTitle, Source } from "@/components/ui";

const CHIP: Record<CapacityStatus, { label: string; style: string }> = {
  pass: { label: "Capacity ✓ Pass", style: "bg-butter text-teal ring-1 ring-hairline" },
  block: { label: "Capacity ✕ Blocked", style: "bg-maroon text-cream" },
  overridden: { label: "Capacity · Overridden", style: "bg-orange text-cream" },
  not_run: { label: "Capacity · Not checked", style: "bg-cream text-muted" },
};

export function CapacityCard({ launch, user }: { launch: Launch; user: User }) {
  const check = launch.capacityCheck;
  const status = capacityStatus(check);
  const chip = CHIP[status];

  return (
    <Card>
      <CardTitle aside={<span className={`inline-flex rounded-full px-3 py-1 text-[13px] font-semibold ${chip.style}`}>{chip.label}</span>}>
        Ops Capacity Agent
      </CardTitle>
      {check && (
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
      )}

      {status === "block" && (
        <div className="mt-4 rounded-xl bg-salmon/40 p-3 text-sm">
          <p className="font-semibold text-maroon">Blocked. Spec lock waits until it&rsquo;s fixed or Ops Excellence overrides it.</p>
          {canOverrideCapacity(user) ? (
            <form action={overrideCapacityAction.bind(null, launch.id)} className="mt-3 space-y-2">
              <label className="block">
                <span className="mb-1 block text-[13px] font-semibold">Reason for override</span>
                <textarea name="reason" required minLength={10} maxLength={500} rows={2} className="w-full" placeholder="e.g. New oven approved for the pilot stores only" />
              </label>
              <button className={buttonClass}>Override block</button>
            </form>
          ) : (
            <p className="mt-2 text-muted">Only Ops Excellence can override it. The Launch Owner can simplify the recipe or the method instead.</p>
          )}
        </div>
      )}

      {check?.override && (
        <div className="mt-4 rounded-xl bg-cream p-3 text-sm">
          <p className="font-semibold">
            Overridden by {getUser(check.override.userId)?.name ?? "Ops Excellence"} · {dateTime(check.override.at)}
          </p>
          <p className="mt-1">&ldquo;{check.override.reason}&rdquo;</p>
          <p className="mt-1 text-xs text-muted">Lapses automatically if the prep time or the equipment changes.</p>
        </div>
      )}
      <Source>the Launch Record; prep-time limit set by Ops Excellence</Source>
    </Card>
  );
}
