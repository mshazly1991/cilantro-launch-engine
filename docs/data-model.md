# Data model

TypeScript types live in `lib/types.ts`. MVP storage: JSON / in-memory via `lib/data/`. Later: Supabase tables with the same shape and row-level security.

## Launch
| Field | Type | Notes |
|---|---|---|
| id | string | |
| name | string | e.g. "Spice White Mocha" |
| category | 'hot_beverage' \| 'cold_beverage' \| 'food' \| 'bakery' \| 'dessert' | |
| ownerId | string | Launch Owner |
| stage | 'find' \| 'design' \| 'prepare' \| 'pilot' \| 'rollout' \| 'sustain' \| 'stopped' | |
| tier | 1 \| 2 \| 3 | computed |
| tierReasons | string[] | computed |
| version | number | increments on every change |
| lockedAt | date? | set at G1; thresholds frozen after |
| createdAt, updatedAt | date | |

## Idea (Idea Inbox, milestone 7)
| Field | Type | Notes |
|---|---|---|
| id | string | e.g. "I-012" |
| title | string | one-line idea |
| kind | 'submitted' \| 'portfolio_prompt' | a prompt is raised by the portfolio (no Tier 3 bet this quarter, a menu slot freeing up, a weak daypart or category) |
| source | 'sales_data' \| 'customer_feedback' \| 'store_staff' \| 'seasonal_calendar' \| 'supplier' \| 'competitor' \| 'portfolio_gap' | customer feedback includes Talabat reviews |
| evidence | string | what the submitter saw |
| submittedBy | string | userId, or 'system' for a portfolio prompt |
| submittedAt | date | |
| scoutCard | `{ whyNow, evidence: { text, source }[], provisionalTier: 1 \| 2 \| 3, salesRange: { low, high, unit }, marginRangePct: { low, high }, caseAgainst, cannibalisationRisk, rank, preparedBy: 'agent:scout', source: 'ai' \| 'template', generatedAt }?` | AI draft; every number carries its source ("POS – sample data", later "Zaki certified metric") |
| status | 'open' \| 'picked' \| 'carried_over' | unpicked ideas carry over to the next monthly council |
| councilMonth | string? | 'YYYY-MM' of the council that reviewed it |
| pick | `{ ownerId, reason, decidedBy, at, budgetLeftEgp, freeMenuSlots }?` | the council's pick; a written reason is required |
| launchId | string? | the Launch Record created from the pick (starts in Design) |

Launch gets a required **ideaId** linking back to its picked idea (milestone 7). The only way to create a Launch Record is the council's pick of an idea at G0; the data layer refuses to create a launch without a picked idea, so hiding the button is not the only guard.

**Migration note (milestone 7):** each sample launch (L-001 to L-007) gets a seed idea with `status: 'picked'`, `kind: 'submitted'`, a `pick` (owner = the launch's owner, reason "Sample data: picked before the Idea Inbox existed") and `launchId` set; the launch gets that `ideaId`. A saved `data/db.json` from before milestone 7 is upgraded on load the same way, and the upgrade is logged once.

## Spec (embedded in Launch)
description, ingredients: `{ name, isNew, supplier, supplierIsNew, qty, unit, unitCostEgp }[]`, equipment: `{ name, isNew }[]`, newCategory: boolean, newPartner: boolean, capexEgp: number, bomCostEgp (computed), proposedPriceEgp, standards: `{ attribute, target, tolerance, unit }[]` (e.g. weight 180 g ±5), shelfLifeHours, forecastUnitsPerStorePerDay.

## PilotDesign (embedded; frozen at G1)
testStoreIds, controlStoreIds, startDate, durationDays (default 14), thresholds: `{ metric: 'uplift_vs_control_pct' | 'attachment_pct' | 'units_per_store_day' | 'complaints_per_1000', operator: '>=' | '<=', value }[]`, stopRule (text + metric).

## Limits (set by Finance)
per category: minMarginPct, priceBandMinEgp, priceBandMaxEgp. Quarterly: launchBudgetEgp, menuSlots, maxLivePilotsPerArea.

## Gate
launchId, gate: 'G1' | 'G2' | 'G3' | 'G4', status: 'open' | 'passed' | 'failed' | 'waiting_exception', decision?: 'scale' | 'iterate' | 'stop' | 'keep' | 'fix' | 'kill', decidedAt, recordVersion.

## Approval
id, launchId, gate or packId, role, userId, decision: 'approve' | 'object' | 'veto', reason, recordVersion, at. Rule: `userId !== preparedBy` of the item.

## AgentCheck
launchId, agent: 'finance' | 'tiering' | 'portfolio', result: 'pass' | 'block' | 'flag', reasons, numbers, at, override?: `{ userId, role, reason, at }`.

## TeamPack
id, launchId, team: 'marcom' | 'training' | 'it_erp' | 'quality' | 'supply', content (markdown), preparedBy ('agent:brief' or userId), source: 'ai' | 'template', status: 'draft' | 'approved' | 'changes_requested', approvedBy, recordVersion.

## PilotDay
launchId, day, storeId, isControl, units, revenueEgp, transactions, attachedTransactions, complaints.

## Readout / Memo
launchId, generatedAt, metrics vs thresholds, recommendation, caseAgainst, rolloutPlan, sources, source: 'ai' | 'template'.

## Store
id, name, area (1–5).

## User (simulated)
id, name, role: 'launch_owner' | 'ops_excellence' | 'marcom' | 'quality' | 'finance' | 'supply' | 'training' | 'it_erp' | 'experiment_lead' | 'ceo'.

## AuditEvent
id, at, actor ('user:<id>' | 'agent:<name>'), action, launchId, recordVersion, details, reason?. Append-only.
