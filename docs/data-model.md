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
| category | Category? | missing for some portfolio prompts; the council sets it at the pick |
| priceEgp | number? | the submitter's rough menu price; the council sets a working price at the pick if missing |
| needs | `{ newEquipment?, newIngredient?, newCategory? }?` | what the submitter thinks it needs; Scout's provisional tier uses the real tier rules on these |
| promptKey | string? | portfolio prompts only, so each is raised once |
| scoutCard | `{ whyNow, evidence: { text, source }[], provisionalTier: 1 \| 2 \| 3, provisionalTierReasons, salesRange: { low, high, unit, source }, marginRangePct: { low, high, source }, caseAgainst: string[], cannibalisationRisk: { level, text, source }, grossProfit?: { lowEgp, highEgp, midEgp, method, source }, persona?: { id, name, why, source }, research?: WebResearch, score, rank, rankReasons, preparedBy: 'agent:scout', source: 'ai' \| 'template', generatedAt }?` | AI draft; every number carries its source ("POS – sample data", or "Zaki POS warehouse query (not a certified metric) … (pulled d Mon yyyy)"). Since milestone 13, `score` = thousand EGP of net gross profit per month (0 with no category); `research` is kept when the card is rebuilt |
| status | 'open' \| 'picked' \| 'carried_over' | unpicked ideas carry over to the next monthly council |
| councilMonth | string? | 'YYYY-MM' of the council that reviewed it |
| pick | `{ ownerId, reason, decidedBy, role, at, budgetLeftEgp, freeMenuSlots }?` | the council's pick; a written reason is required |
| launchId | string? | the Launch Record created from the pick (starts in Design) |

Launch gets a required **ideaId** linking back to its picked idea (milestone 7). The only way to create a Launch Record is the council's pick of an idea at G0; the data layer refuses to create a launch without a picked idea, so hiding the button is not the only guard.

Launch also gets the milestone 7 agent drafts, each prepared by an agent and applied or approved by a person:
- **formulatorDraft:** `{ ingredients, equipment, prepSeconds, costEgp, priceOptions: { label, priceEgp, marginPct, inBand }[], notes, source, preparedBy: 'agent:formulator', recordVersion, generatedAt, appliedAt?, appliedBy? }`. The Launch Owner applies it and chooses the price (or keeps today's).
- **forecastDraft:** `{ unitsPerStorePerDay, low, high, comparables: { launchId?, name, units, basis }[], adjustments: { label, pct }[], method, source, totals?: { pilotStores, pilotDays, pilotUnits, pilotNetSalesEgp, rolloutStores, monthlyUnits, monthlyNetSalesEgp, source }, materials?: { ingredient, unit, perUnit, pilotQty, monthlyQty, isNew }[], research?: WebResearch, preparedBy: 'agent:forecaster', recordVersion, generatedAt, appliedAt?, appliedBy? }`. A comparable without `launchId` is a real product from Zaki.
- **formulatorDraft (milestone 14 additions):** `recipeOptions?: { label, summary, ingredients, equipment, prepSeconds, costEgp, withinCostLimit, priceOptions, impact: { score, reasons }, ease: { score, reasons }, newItems, prepMethod }[]`, `recommended?` (index), `caseAgainst?`, `costLimit?: { maxEgp, source }`, `persona?: { name, why, source }`, `prepMethod?`, `research?`. The top-level ingredients, equipment, cost and price options are the recommended recipe's.
- **WebResearch (milestone 13):** `{ findings: { text, title, url, date }[], summary, at, model, costUsd, askedBy }`. Only cited sentences become findings. The run is an AuditEvent with `aiUsage` (tokens plus `webSearches`).

## Source snapshots (milestone 13, files, not in the database)
`data/sources/zaki-snapshot.json` (`ZakiSnapshot`: categories with 6 months and a 3-month trend, products with units per store per day, average price and first-sold date, complaints by category and product) , `data/sources/personas.json` (`PersonaFile`: personas with share, needs, occasions, favourite categories and keywords) and, from milestone 14, `data/sources/skus.json` (`SkuFile`: SKUs with recipe unit, cost per recipe unit, how many products use them and in which categories; recipes of products we sell). Both are git-ignored; types in `lib/sources/types.ts`. Missing files mean "not connected": agents fall back to labelled sample data.
- **studioBrief:** `{ content, source: 'ai' | 'template', model?, preparedBy: 'agent:studio', marcomDraftNumber, recordVersion, draftNumber, generatedAt, status: 'draft' | 'approved' | 'changes_requested', decidedBy?, decidedAt?, note? }`. Marcom approves it.

Audit events can carry an **ideaId** for Idea Inbox steps.

Launch also gets the milestone 8 rollout agents' records:
- **setup:** `SetupChangeList[]`, each `{ id, phase: 'pilot' | 'area', area?, week?, effectiveDate, changes: { system: 'ERP' | 'POS' | 'Cilantro app' | 'Talabat', action, storeIds }[], approvedStoreIds, preparedBy: 'agent:setup', requestedBy, recordVersion, preparedAt, status: 'prepared' | 'applied' | 'rejected', approvedBy?, approvedAt?, appliedAt?, rejectedBy?, rejectedReason? }`. IT approves; then the agent applies it. Applying the pilot list sets **published** (POS and app). Scale starts an empty list; a launch on the menu with no list at all was rolled out before the Setup agent and follows the one-area-a-week plan. Iterate clears it.
- **guardianFlags:** `GuardianFlag[]`, each `{ id, kind: 'complaints' | 'stock' | 'audit', storeId, day, evidence, standard, source, ownerRole, raisedAt, status: 'open' | 'resolved', resolvedBy?, resolvedAt?, note? }`. At most one open flag per store and kind.
- **guardianCheckedDay:** the last on-menu day the Guardian checked, so it runs once a day.

**Migration note (milestone 7):** each sample launch (L-001 to L-007) gets a seed idea with `status: 'picked'`, `kind: 'submitted'`, a `pick` (owner = the launch's owner, reason "Sample data: picked before the Idea Inbox existed") and `launchId` set; the launch gets that `ideaId`. A saved `data/db.json` from before milestone 7 is upgraded on load the same way, and the upgrade is logged once. A sample launch that hadn't reached its bet decision (Fresh-baked Cookies) now starts in Design, since the pick is its bet decision. The sample file also seeds four open ideas for the inbox demo.

## Spec (embedded in Launch)
description, ingredients: `{ name, isNew, supplier, supplierIsNew, qty, unit, unitCostEgp }[]`, equipment: `{ name, isNew }[]`, newCategory: boolean, newPartner: boolean, capexEgp: number, bomCostEgp (computed), proposedPriceEgp, standards: `{ attribute, target, tolerance, unit }[]` (e.g. weight 180 g ±5), shelfLifeHours, forecastUnitsPerStorePerDay, prepSeconds?, prepMethod?: string[] (milestone 14: the applied recipe's step-by-step method).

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

## WaitingItem (milestone 10, computed, not stored)
`{ key, kind: 'pack' | 'pack_changes' | 'gate_seat' | 'gate_prep' | 'ceo_exception' | 'finance_block' | 'capacity_block' | 'agent_confirm' | 'studio_brief' | 'council_pick' | 'setup_list' | 'guardian_flag' | 'close_out', userId, launchId?, ideaId?, title, detail, href, source, since? }`. An item exists only when the permission rule behind its button lets that user act. Worked out from the records by `lib/rules/waiting.ts` each time it's shown; `key` is stable for the same item (e.g. `gate_seat:L-002:G2:round-1:quality`), so milestone 11 can tell a new item from one already notified.

## Notification (milestone 11)
`{ id, channel: 'slack_dm' | 'slack_channel', userId?, slackChannel?, itemKey?, kind: 'waiting' | 'council_digest', text, href, status: 'sent' | 'failed', error?, sentAt }`. At most one `slack_dm` per user and `itemKey`; one `council_digest` per month. Each send (or failure) is also an AuditEvent with actor `system`. Notifications only inform and link; no decision is taken in Slack.

## SlackLink (milestone 11)
`{ userId, slackUserId, linkedBy, linkedAt }`. One Slack user per app user, set up after real sign-in; a DM goes only to a linked user.
