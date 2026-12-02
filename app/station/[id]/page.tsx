import Link from "next/link";
import { notFound } from "next/navigation";
import { getLaunch, getUser } from "@/lib/data/store";
import { getCurrentUser } from "@/lib/session";
import { approvedTrainingPack, canAskCopilot } from "@/lib/rules/copilot";
import { dateTime } from "@/lib/format";
import { StationCopilot } from "@/components/StationCopilot";

export default async function StationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const launch = getLaunch(id);
  if (!launch) notFound();
  const user = await getCurrentUser();
  const allowed = canAskCopilot(user, launch);
  const pack = approvedTrainingPack(launch);

  return (
    <main className="mx-auto max-w-xl space-y-5">
      <div>
        <Link href="/station" className="text-sm font-semibold underline">
          ← All products
        </Link>
        <h1 className="mt-2 text-3xl leading-tight">{launch.name}</h1>
        <p className="mt-1 text-sm text-muted">
          Station copilot. Ask how to build it, what good looks like, or when to throw it away. Answers quote the approved Training pack only.
          If the pack doesn&rsquo;t cover it, ask your trainer.
        </p>
        {pack && (
          <p className="mt-1 text-xs text-muted">
            Training pack draft {pack.draftNumber}, approved by {getUser(pack.decidedBy ?? "")?.name ?? "Training"}
            {pack.decidedAt && ` · ${dateTime(pack.decidedAt)}`}
          </p>
        )}
      </div>
      {allowed.ok ? <StationCopilot launchId={launch.id} /> : <p className="rounded-xl bg-white p-4 text-sm">{allowed.why}</p>}
    </main>
  );
}
