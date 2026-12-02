import type { GuardianFlag, Launch, User } from "@/lib/types";
import { resolveFlagAction } from "@/app/actions";
import { canResolveFlag, FLAG_LABEL, flagDeciders, openFlags } from "@/lib/rules/guardian";
import { liveStoreIds } from "@/lib/rules/setup";
import { ON_MENU } from "@/lib/rules/portfolio";
import { todayIso } from "@/lib/rules/pilot";
import { getUser, listStores } from "@/lib/data/store";
import { ROLE_LABEL } from "@/lib/labels";
import { dateTime } from "@/lib/format";
import { buttonClass, Card, CardTitle, Source } from "@/components/ui";

function Flag({ flag, launch, user }: { flag: GuardianFlag; launch: Launch; user: User }) {
  const resolve = canResolveFlag(user, launch, flag.id);
  const open = flag.status === "open";
  return (
    <div className={`rounded-xl p-4 text-sm ${open ? "border-2 border-maroon bg-white" : "bg-cream"}`}>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <b className={open ? "text-maroon" : ""}>{FLAG_LABEL[flag.kind]}</b>
        <span className="rounded-full bg-teal px-3 py-1 text-[12px] font-semibold text-cream">AI flag</span>
        <span className="text-xs text-muted">
          On-menu day {flag.day} · {dateTime(flag.raisedAt)} · for {flagDeciders(flag).map((r) => ROLE_LABEL[r]).join(" or ")}
        </span>
      </div>
      <p>{flag.evidence}.</p>
      <p className="text-xs text-muted">
        Standard: {flag.standard}. Source: {flag.source}.
      </p>
      {!open && (
        <p className="mt-2">
          <b>Closed</b> by {getUser(flag.resolvedBy ?? "")?.name ?? flag.resolvedBy}
          {flag.resolvedAt && ` · ${dateTime(flag.resolvedAt)}`}: <span className="italic">&ldquo;{flag.note}&rdquo;</span>
        </p>
      )}
      {open && resolve.ok && (
        <form action={resolveFlagAction.bind(null, launch.id, flag.id)} className="mt-3 space-y-2">
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold">What was done</span>
            <textarea name="note" rows={2} maxLength={500} required minLength={10} className="w-full" />
          </label>
          <button className={buttonClass}>Close the flag</button>
        </form>
      )}
    </div>
  );
}

/** Guardian agent (Rollout and Sustain, Level 3): flags against the standards. Quality and Ops decide. */
export function GuardianCard({ launch, user }: { launch: Launch; user: User }) {
  if (!ON_MENU.includes(launch.stage) && !launch.guardianFlags?.length) return null;
  const flags = [...(launch.guardianFlags ?? [])].reverse();
  const open = openFlags(launch);
  const watched = liveStoreIds(launch, listStores(), todayIso()).length;

  return (
    <Card>
      <CardTitle
        aside={
          <span className={`rounded-full px-3 py-1 text-[13px] font-semibold ${open.length ? "bg-maroon text-cream" : "bg-cream"}`}>
            {open.length ? `${open.length} open` : "No open flags"}
          </span>
        }
      >
        Guardian Checks
      </CardTitle>
      <p className="mb-4 text-sm text-muted">
        Every on-menu day the Guardian agent checks complaints, stock and store audits in the {watched} stores selling it, against the
        standards. It flags the store and the evidence and tells the team. It never pulls the product or signs off food safety: Quality,
        Supply Chain and Ops Excellence decide.
        {launch.guardianCheckedDay !== undefined && ` Last checked on day ${launch.guardianCheckedDay}.`}
      </p>
      {flags.length ? (
        <div className="space-y-3">
          {flags.map((f) => (
            <Flag key={f.id} flag={f} launch={launch} user={user} />
          ))}
        </div>
      ) : (
        <p className="text-sm">Nothing flagged so far.</p>
      )}
      <Source>complaints, stock counts and store audits (sample data). Complaints baseline from the Rules page.</Source>
    </Card>
  );
}
