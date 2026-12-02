/**
 * Setup agent (Prepare and Rollout, Level 2: act after approval). Turns the approved IT pack and the rollout
 * plan into a change list. Simulated until there is system access. Rule-based.
 */
import type { Launch, SetupChangeList, Store } from "@/lib/types";
import { bomCostEgp } from "@/lib/rules/cost";
import { PILOT_CHANNELS, ROLLOUT_CHANNELS, type SetupStep } from "@/lib/rules/setup";

const egp = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} EGP`;

export function prepareChangeList(launch: Launch, step: SetupStep, stores: Store[]): Omit<SetupChangeList, "id" | "requestedBy" | "preparedAt" | "status"> {
  const code = `NEW-${launch.id}`;
  const names = (ids: string[]) => ids.map((id) => stores.find((s) => s.id === id)?.name ?? id).join(", ");
  const ids = step.approvedStoreIds;
  const changes: SetupChangeList["changes"] =
    step.phase === "pilot"
      ? [
          {
            system: "ERP",
            action: `Create item ${code} "${launch.name}" with ${launch.spec.ingredients.length} recipe lines (cost ${egp(bomCostEgp(launch.spec))} per unit)`,
            storeIds: ids,
          },
          ...PILOT_CHANNELS.map((system) => ({
            system,
            action: `Turn on ${code} at ${egp(launch.spec.proposedPriceEgp)} in the pilot stores (${names(ids)}) from ${step.effectiveDate}`,
            storeIds: ids,
          })),
        ]
      : ROLLOUT_CHANNELS.map((system) => ({
          system,
          action: `Turn on ${code} at ${egp(launch.spec.proposedPriceEgp)} in area ${step.area} (${names(ids)}) from ${step.effectiveDate}`,
          storeIds: ids,
        }));
  return {
    phase: step.phase,
    area: step.area,
    week: step.week,
    effectiveDate: step.effectiveDate,
    changes,
    approvedStoreIds: ids,
    preparedBy: "agent:setup",
    recordVersion: launch.version,
  };
}
