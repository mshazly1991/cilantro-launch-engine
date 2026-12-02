import type { Launch, User } from "@/lib/types";
import { decideStudioAction, generateStudioAction } from "@/app/actions";
import { approvedMarcomPack, canDecideStudio, canRequestStudio, studioBriefStale } from "@/lib/rules/studio";
import { getUser } from "@/lib/data/store";
import { dateTime } from "@/lib/format";
import { buttonClass, Card, CardTitle, ghostButtonClass } from "@/components/ui";
import { Markdown } from "@/components/Markdown";
import { PendingButton } from "@/components/PendingButton";

const STATUS: Record<NonNullable<Launch["studioBrief"]>["status"], string> = {
  draft: "Waiting for Marcom",
  approved: "Approved by Marcom",
  changes_requested: "Changes asked",
};

/** Studio agent (Prepare, Level 1): image and video briefs from the approved Marcom pack. Marcom approves. */
export function StudioCard({ launch, user }: { launch: Launch; user: User }) {
  if (launch.stage !== "prepare" && launch.stage !== "pilot") return null;
  const b = launch.studioBrief;
  const request = canRequestStudio(user, launch);
  const decide = canDecideStudio(user, launch);
  const stale = studioBriefStale(launch);

  return (
    <Card>
      <CardTitle aside={b && <span className="rounded-full bg-cream px-3 py-1 text-[13px] font-semibold">{stale ? "Out of date" : STATUS[b.status]}</span>}>
        Image and Video Brief
      </CardTitle>
      <p className="text-sm text-muted">
        The Studio agent writes the shot list, framing and copy overlay from the approved Marcom pack. Marcom approves it. The agent never
        publishes anything; making the images needs an image tool later.
      </p>

      {!b ? (
        <p className="mt-3 text-sm">{approvedMarcomPack(launch) ? "No brief yet." : "Waiting for Marcom to approve its pack."}</p>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="rounded-full bg-teal px-3 py-1 text-[12px] font-semibold text-cream">{b.source === "ai" ? "AI draft" : "AI draft · template"}</span>
            <span>
              Draft {b.draftNumber} · Studio agent{b.model ? ` (${b.model})` : ""} · from Marcom pack draft {b.marcomDraftNumber} · {dateTime(b.generatedAt)}
            </span>
          </div>
          <div className="rounded-xl bg-cream p-4">
            <Markdown source={b.content} />
          </div>
          {b.decidedBy && (
            <p className="text-sm">
              <b>{b.status === "approved" ? "Approved" : "Changes asked"}</b> by {getUser(b.decidedBy)?.name ?? b.decidedBy}
              {b.decidedAt && ` · ${dateTime(b.decidedAt)}`}
              {b.note && <span className="mt-1 block italic">&ldquo;{b.note}&rdquo;</span>}
            </p>
          )}
          {decide.ok && (
            <form action={decideStudioAction.bind(null, launch.id)} className="space-y-2">
              <label className="block">
                <span className="mb-1 block text-[13px] font-semibold">Note (needed to ask for changes)</span>
                <textarea name="note" rows={2} maxLength={500} className="w-full" />
              </label>
              <div className="flex flex-wrap gap-2">
                <button name="decision" value="approve" className={buttonClass}>
                  Approve the brief
                </button>
                <button name="decision" value="changes" className={ghostButtonClass}>
                  Ask for changes
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {request.ok && (!b || stale || b.status === "changes_requested") && (
        <form action={generateStudioAction.bind(null, launch.id)} className="mt-4">
          <PendingButton className={buttonClass} pending="Studio is writing…">
            {b ? "Ask Studio for a new draft" : "Ask Studio for the brief"}
          </PendingButton>
        </form>
      )}
      {!request.ok && !b && user.role === "marcom" && <p className="mt-3 text-xs text-muted">{request.why}</p>}
    </Card>
  );
}
