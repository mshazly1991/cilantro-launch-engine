import { decidePackAction, editPackAction, generatePacksAction, publishAction, redraftPackAction } from "@/app/actions";
import { canPublish, PUBLISH_CHANNELS } from "@/lib/rules/closeout";
import { aiConnected, briefModel } from "@/lib/agents/brief";
import { getUser } from "@/lib/data/store";
import { dateTime } from "@/lib/format";
import {
  canDecidePack,
  canGeneratePacks,
  canRedraftPack,
  PACK_APPROVER,
  PACK_TEAM_LABEL,
  PACK_TEAMS,
  PACK_TITLE,
  packState,
  type PackState,
} from "@/lib/rules/packs";
import type { Launch, PackTeam, User } from "@/lib/types";
import { buttonClass, Card, CardTitle, ghostButtonClass, Source } from "@/components/ui";
import { Markdown } from "@/components/Markdown";
import { PendingButton } from "@/components/PendingButton";

const STATE_CHIP: Record<PackState, { label: string; style: string }> = {
  missing: { label: "Not drafted", style: "bg-cream text-muted" },
  draft: { label: "Waiting for approval", style: "bg-peach/60 text-coffee" },
  changes_requested: { label: "Changes asked", style: "bg-orange text-cream" },
  out_of_date: { label: "Out of date", style: "bg-maroon text-cream" },
  approved: { label: "✓ Approved", style: "bg-butter text-teal ring-1 ring-hairline" },
};

function StateChip({ state }: { state: PackState }) {
  const c = STATE_CHIP[state];
  return <span className={`inline-flex rounded-full px-3 py-1 text-[13px] font-semibold ${c.style}`}>{c.label}</span>;
}

function AiTag({ source }: { source: "ai" | "template" }) {
  return (
    <span className="inline-flex rounded-full bg-teal px-3 py-1 text-[12px] font-semibold text-cream">
      {source === "ai" ? "AI draft" : "AI draft · template"}
    </span>
  );
}

function PackItem({ launch, team, user }: { launch: Launch; team: PackTeam; user: User }) {
  const pack = launch.packs?.[team];
  const state = packState(launch, team);
  const decide = canDecidePack(user, launch, team);
  const redraft = canRedraftPack(user, launch, team);
  const mine = user.role === PACK_APPROVER[team];

  return (
    <details className="group rounded-xl bg-cream" open={mine && state !== "approved"}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3">
        <span>
          <span className="font-semibold">{PACK_TEAM_LABEL[team]}</span>
          <span className="text-muted"> · {PACK_TITLE[team]}</span>
        </span>
        <StateChip state={state} />
      </summary>

      {pack ? (
        <div className="space-y-4 border-t border-hairline px-4 pb-4 pt-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <AiTag source={pack.source} />
            <span>
              Draft {pack.draftNumber} · Brief agent{pack.model ? ` (${pack.model})` : ""} · record v{pack.recordVersion} ·{" "}
              {dateTime(pack.generatedAt)}
            </span>
          </div>
          {pack.source === "template" && (
            <p className="text-xs text-muted">Template draft: AI isn&rsquo;t connected, so the agent filled a fixed template from the record.</p>
          )}

          <div className="rounded-xl bg-white p-4">
            <Markdown source={pack.content} />
          </div>

          {pack.decidedBy && (
            <p className="text-sm">
              <b>{pack.status === "approved" ? "Approved" : "Changes asked"}</b> by {getUser(pack.decidedBy)?.name ?? pack.decidedBy} ·{" "}
              {pack.decidedAt && dateTime(pack.decidedAt)}
              {pack.note && <span className="mt-1 block italic">&ldquo;{pack.note}&rdquo;</span>}
            </p>
          )}

          {pack.editedBy && (
            <p className="text-xs text-muted">
              Edited by {getUser(pack.editedBy)?.name ?? pack.editedBy}
              {pack.editedAt ? ` · ${dateTime(pack.editedAt)}` : ""}
            </p>
          )}

          {decide.ok && (
            <details className="rounded-xl bg-white px-4 py-3">
              <summary className="cursor-pointer text-sm font-semibold">Edit the draft</summary>
              <form action={editPackAction.bind(null, launch.id, team)} className="mt-3 space-y-2">
                <textarea name="content" rows={12} required minLength={20} defaultValue={pack.content} className="w-full font-mono text-xs" dir="auto" />
                <button className={ghostButtonClass}>Save edit</button>
                <p className="text-xs text-muted">Your edit is logged. Approve the pack as a separate step.</p>
              </form>
            </details>
          )}

          {decide.ok && (
            <form action={decidePackAction.bind(null, launch.id, team)} className="space-y-2">
              <label className="block">
                <span className="mb-1 block text-[13px] font-semibold">Note (needed to ask for changes)</span>
                <textarea name="note" rows={2} maxLength={500} className="w-full" placeholder="e.g. Use the short Arabic line, drop the image brief" />
              </label>
              <div className="flex flex-wrap gap-2">
                <button name="decision" value="approve" className={buttonClass}>
                  Approve pack
                </button>
                <button name="decision" value="changes" className={ghostButtonClass}>
                  Ask for changes
                </button>
              </div>
            </form>
          )}

          {redraft.ok && (state === "changes_requested" || state === "out_of_date") && (
            <form action={redraftPackAction.bind(null, launch.id, team)}>
              <PendingButton className={ghostButtonClass} pending="The agent is redrafting…">
                Ask the agent for a new draft
              </PendingButton>
            </form>
          )}

          {/* T15: re-running the agent over an approved pack asks first; the approval resets. */}
          {state === "approved" && canRedraftPack(user, launch, team, true).ok && (
            <details className="text-sm">
              <summary className="cursor-pointer text-xs font-semibold text-muted">Ask the agent again</summary>
              <form action={redraftPackAction.bind(null, launch.id, team)} className="mt-2 space-y-2">
                <label className="flex items-start gap-2 text-xs">
                  <input type="checkbox" name="confirmOverwrite" required className="mt-0.5" />
                  <span>Overwrite the approved pack. {PACK_TEAM_LABEL[team]}&rsquo;s approval resets and they review the new draft.</span>
                </label>
                <PendingButton className={ghostButtonClass} pending="The agent is redrafting…">
                  Overwrite with a new draft
                </PendingButton>
              </form>
            </details>
          )}

          {!decide.ok && state === "draft" && (
            <p className="text-xs text-muted">
              {mine ? decide.why : `Only ${PACK_TEAM_LABEL[team]} approves this pack. The agent and the Launch Owner never do.`}
            </p>
          )}
        </div>
      ) : (
        <p className="border-t border-hairline px-4 py-3 text-sm text-muted">The Launch Owner asks the Brief agent for this pack.</p>
      )}
    </details>
  );
}

export function TeamPacksCard({ launch, user }: { launch: Launch; user: User }) {
  if (launch.stage !== "prepare" && !launch.packs) return null;
  const states = PACK_TEAMS.map((t) => packState(launch, t));
  const approved = states.filter((s) => s === "approved").length;
  const gen = canGeneratePacks(user, launch);
  const publish = canPublish(user, launch);
  const connected = aiConnected();

  return (
    <Card>
      <CardTitle
        aside={
          <span className="text-[13px] font-semibold">
            {approved} of {PACK_TEAMS.length} approved
          </span>
        }
      >
        Team Packs
      </CardTitle>
      <p className="mb-4 text-sm text-muted">
        The Brief agent drafts one pack per team from the locked record. Each team approves its own pack in one step. Gate 2 opens
        when all {PACK_TEAMS.length} are approved.
      </p>

      <div className="mb-4 h-2.5 rounded-full bg-butter">
        <div className="h-2.5 rounded-full bg-teal" style={{ width: `${(approved / PACK_TEAMS.length) * 100}%` }} />
      </div>

      {gen.ok && (
        <form action={generatePacksAction.bind(null, launch.id)} className="mb-4 flex flex-wrap items-center gap-3">
          <PendingButton className={buttonClass} pending="The agent is drafting…">
            {launch.packs ? "Draft missing packs" : "Ask the Brief agent for team packs"}
          </PendingButton>
          <span className="text-xs text-muted">
            {connected ? `Writes with Claude (${briefModel()}).` : "AI not connected: the agent fills fixed templates."}
          </span>
        </form>
      )}

      <div className="space-y-3">
        {PACK_TEAMS.map((t) => (
          <PackItem key={t} launch={launch} team={t} user={user} />
        ))}
      </div>

      {/* W14: IT publishes the product on its channels for the pilot stores. The Setup agent takes this over in milestone 8. */}
      <div className="mt-4 rounded-xl bg-cream px-4 py-3 text-sm">
        {launch.published ? (
          <p>
            <b>Published</b> on {launch.published.channels.join(", ")} by {getUser(launch.published.userId)?.name ?? "IT"} ·{" "}
            {dateTime(launch.published.at)}
          </p>
        ) : publish.ok ? (
          <form action={publishAction.bind(null, launch.id)} className="flex flex-wrap items-center gap-3">
            <button className={buttonClass}>Publish on {PUBLISH_CHANNELS.join(", ")}</button>
            <span className="text-xs text-muted">For the pilot stores only. Logged.</span>
          </form>
        ) : (
          <p className="text-muted">
            <b className="text-coffee">Not published yet.</b> IT publishes it on {PUBLISH_CHANNELS.join(", ")} after approving the IT pack.
          </p>
        )}
      </div>
      <Source>the locked Launch Record (sample data). Order sizes use the record&rsquo;s demand forecast.</Source>
    </Card>
  );
}
