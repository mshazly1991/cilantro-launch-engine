import Link from "next/link";
import { listWaiting } from "@/lib/data/store";
import { getCurrentUser } from "@/lib/session";
import { ROLE_LABEL } from "@/lib/labels";
import { dateTime } from "@/lib/format";
import { Source } from "@/components/ui";
import type { WaitingKind } from "@/lib/rules/waiting";

const KIND_LABEL: Record<WaitingKind, string> = {
  pack: "Team pack",
  pack_changes: "Changes asked",
  gate_seat: "Gate decision",
  gate_prep: "Your launch",
  ceo_exception: "Exception",
  finance_block: "Finance block",
  capacity_block: "Capacity block",
  agent_confirm: "Confirm agent",
  studio_brief: "Studio brief",
  council_pick: "Council pick",
  setup_list: "Set-up",
  guardian_flag: "Guardian flag",
  close_out: "Close-out",
};

/** Blocks and exceptions in red; gate decisions as yellow badges; the rest neutral. */
function kindClass(kind: WaitingKind): string {
  if (kind === "finance_block" || kind === "capacity_block" || kind === "guardian_flag") return "bg-maroon text-cream";
  if (kind === "gate_seat" || kind === "ceo_exception") return "bg-sun text-teal";
  return "bg-butter text-coffee ring-1 ring-hairline";
}

export default async function WaitingPage() {
  const user = await getCurrentUser();
  const items = listWaiting(user);
  return (
    <main className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-3xl leading-tight">Waiting for You</h1>
        <p className="mt-1 text-sm text-muted">
          Everything that needs you as {user.name} · {ROLE_LABEL[user.role]}, oldest first. Each one opens the screen where you act.
        </p>
      </div>
      <ul className="space-y-3">
        {items.map((i) => (
          <li key={i.key}>
            <Link href={i.href} className="block rounded-2xl bg-white p-4 shadow-card hover:bg-butter">
              <span className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-3 py-0.5 text-[12px] font-semibold ${kindClass(i.kind)}`}>{KIND_LABEL[i.kind]}</span>
                {i.since && <span className="text-xs text-muted">Waiting since {dateTime(i.since)}</span>}
              </span>
              <b className="mt-2 block">{i.title}</b>
              <span className="mt-1 block text-sm">{i.detail}</span>
              <Source>{i.source}</Source>
            </Link>
          </li>
        ))}
        {!items.length && (
          <li className="rounded-2xl bg-white p-4 text-sm shadow-card">
            {user.role === "admin" ? "The Admin manages users and roles only, so no launch work waits for you." : "Nothing is waiting for you right now."}
          </li>
        )}
      </ul>
    </main>
  );
}
