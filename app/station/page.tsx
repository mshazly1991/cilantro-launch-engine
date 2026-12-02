import Link from "next/link";
import { listLaunches } from "@/lib/data/store";
import { approvedTrainingPack, IN_STORES } from "@/lib/rules/copilot";
import { StageChip } from "@/components/ui";

export default async function StationIndexPage() {
  const inStores = listLaunches().filter((l) => IN_STORES.includes(l.stage));
  return (
    <main className="mx-auto max-w-xl space-y-5">
      <div>
        <h1 className="text-3xl leading-tight">At the Station</h1>
        <p className="mt-1 text-sm text-muted">
          New products in stores. Pick one to ask the station copilot. It answers from the approved Training pack only.
        </p>
      </div>
      <ul className="space-y-3">
        {inStores.map((l) => {
          const pack = approvedTrainingPack(l);
          return (
            <li key={l.id}>
              <Link href={`/station/${l.id}`} className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-card hover:bg-butter">
                <span>
                  <b className="block">{l.name}</b>
                  <span className="text-xs text-muted">{pack ? `Training pack draft ${pack.draftNumber}` : "No approved Training pack yet"}</span>
                </span>
                <StageChip stage={l.stage} />
              </Link>
            </li>
          );
        })}
        {!inStores.length && <li className="text-sm">No new products in stores right now.</li>}
      </ul>
    </main>
  );
}
