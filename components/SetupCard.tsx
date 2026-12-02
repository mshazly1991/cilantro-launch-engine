import type { Launch, SetupChangeList, User } from "@/lib/types";
import { decideSetupAction, prepareSetupAction } from "@/app/actions";
import { canApproveSetup, canRequestSetup, nextSetupStep, openChangeList, SETUP_SOURCE } from "@/lib/rules/setup";
import { ON_MENU } from "@/lib/rules/portfolio";
import { todayIso } from "@/lib/rules/pilot";
import { getUser, listStores } from "@/lib/data/store";
import { dateTime } from "@/lib/format";
import { buttonClass, Card, CardTitle, ghostButtonClass, Source } from "@/components/ui";

const title = (l: SetupChangeList) => (l.phase === "pilot" ? "Pilot stores" : `Area ${l.area} · week ${l.week}`);

function ChangeList({ list, launch, user }: { list: SetupChangeList; launch: Launch; user: User }) {
  const stores = listStores();
  const decide = canApproveSetup(user, launch, list, todayIso());
  const name = (id?: string) => (id ? (getUser(id)?.name ?? id) : "");
  return (
    <div className="rounded-xl bg-cream p-4 text-sm">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <b>{title(list)}</b>
        <span className="rounded-full bg-teal px-3 py-1 text-[12px] font-semibold text-cream">AI draft · change list</span>
        <span className="text-xs text-muted">
          From {list.effectiveDate} · asked by {name(list.requestedBy)} · {dateTime(list.preparedAt)}
        </span>
      </div>
      <ul className="space-y-1">
        {list.changes.map((c, i) => (
          <li key={i}>
            <b>{c.system}:</b> {c.action}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">
        Approved stores: {list.approvedStoreIds.map((id) => stores.find((s) => s.id === id)?.name ?? id).join(", ")}. Anything outside them is refused.
      </p>
      {list.status === "applied" && (
        <p className="mt-2">
          <b>Applied</b> by the Setup agent after approval by {name(list.approvedBy)} · {dateTime(list.appliedAt!)}
        </p>
      )}
      {list.status === "rejected" && (
        <p className="mt-2">
          <b>Rejected</b> by {name(list.rejectedBy)}: <span className="italic">&ldquo;{list.rejectedReason}&rdquo;</span> Nothing was applied.
        </p>
      )}
      {list.status === "prepared" &&
        (decide.ok ? (
          <form action={decideSetupAction.bind(null, launch.id, list.id)} className="mt-3 space-y-2">
            <label className="block">
              <span className="mb-1 block text-[13px] font-semibold">Reason (needed to reject)</span>
              <textarea name="reason" rows={2} maxLength={500} className="w-full" />
            </label>
            <div className="flex flex-wrap gap-2">
              <button name="decision" value="approve" className={buttonClass}>
                Approve, then the agent applies it
              </button>
              <button name="decision" value="reject" className={ghostButtonClass}>
                Reject
              </button>
            </div>
          </form>
        ) : (
          <p className="mt-2 text-xs text-muted">
            <b className="text-coffee">Waiting for IT.</b> {user.role === "it_erp" ? decide.why : "Only IT approves a change list."}
          </p>
        ))}
    </div>
  );
}

/** Setup agent (Prepare and Rollout, Level 2): prepares the change list; IT approves; then the agent applies it. */
export function SetupCard({ launch, user }: { launch: Launch; user: User }) {
  if (launch.stage !== "prepare" && !ON_MENU.includes(launch.stage)) return null;
  const lists = launch.setup ?? [];
  const step = nextSetupStep(launch, listStores(), todayIso());
  const request = canRequestSetup(user, launch, step);
  const open = openChangeList(launch);
  const applied = lists.filter((s) => s.status === "applied");

  return (
    <Card>
      <CardTitle aside={<span className="text-[13px] font-semibold">{applied.length} applied</span>}>Set-up on POS, App and Talabat</CardTitle>
      <p className="mb-4 text-sm text-muted">
        The Setup agent turns the approved IT pack and the rollout plan into a change list. IT approves it, then the agent applies it and
        logs both. Pilot: POS and the app in the test stores only. Rollout: one area a week, with Talabat.
      </p>
      <div className="space-y-3">
        {[...lists].reverse().map((l) => (
          <ChangeList key={l.id} list={l} launch={launch} user={user} />
        ))}
        {!launch.setup && ON_MENU.includes(launch.stage) && (
          <p className="text-sm">Rolled out before the Setup agent: areas follow the one-a-week plan.</p>
        )}
      </div>
      {request.ok ? (
        <form action={prepareSetupAction.bind(null, launch.id)} className="mt-4">
          <button className={buttonClass}>
            Ask Setup for the {step!.phase === "pilot" ? "pilot change list" : `area ${step!.area} change list`}
          </button>
        </form>
      ) : (
        !open &&
        !(step === undefined && applied.length) &&
        (user.role === "it_erp" || user.role === "launch_owner") && <p className="mt-3 text-xs text-muted">{request.why}</p>
      )}
      <Source>{SETUP_SOURCE}.</Source>
    </Card>
  );
}
