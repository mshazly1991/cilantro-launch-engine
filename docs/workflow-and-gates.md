# Workflow and gates

## Stages

| # | Stage | Agents do | People decide |
|---|---|---|---|
| 1 | **Find and bet** | Scout agent writes a card per idea in the Idea Inbox and ranks them (milestone 7) | Launch Council picks bets monthly; each bet has an owner and a reason |
| 2 | **Design and validate** | Draft spec, BOM, cost, 3 price options, measurable standards; forecast demand; summarise panel feedback | R&D sets the recipe; Tasting Team judges taste; Quality signs food safety and shelf life |
| 3 | **Prepare** | Brief agent generates every team pack from the Launch Record | Each team approves its own pack in one step |
| 4 | **Pilot** | Pilot Readout agent: daily results vs control; alerts | Experiment Lead watches; early stop only under locked rules |
| 5 | **Roll out and sustain** | Release stock, materials, training, coding area by area (areas 1→5) | Ops confirms each area; Quality checks against standards |

### Stage 1 in detail: Idea Inbox → Scout → monthly council (built in milestone 7)

- **Idea Inbox:** anyone can submit an idea:
  - a one-line idea;
  - the source: sales data, customer feedback or Talabat reviews, store staff, seasonal calendar, supplier, competitor, or portfolio gap;
  - the evidence;
  - who submitted it.
- **Portfolio prompts:** the portfolio also raises prompts into the inbox, for example no Tier 3 bet this quarter, a menu slot freeing up, or a weak daypart or category.
- **Scout agent (Level 1, draft only):** writes a card per idea:
  - the idea and why now;
  - the evidence, with sources ("POS – sample data", later "Zaki certified metric");
  - a provisional tier;
  - a rough sales range and margin range;
  - the case against, including cannibalisation risk.

  It ranks the cards and never picks.
- **Monthly Launch Council:**
  - Picks ideas. Each pick gets an owner and a written reason, and the council checks the quarter's launch budget and free menu slots first.
  - A picked idea becomes a Launch Record in **Design**, linked back to its idea. The council's pick **is** that launch's bet decision (G0), recorded with the pick's reason.
  - Unpicked ideas stay in the inbox for next month.
- Every step (submit, Scout card, rank, pick, carry over) is logged in the audit log.
- **All launches come through the inbox.** The only way to create a Launch Record is a council pick of an idea at G0. "New launch" becomes "Submit an idea": a Launch Owner submits like anyone else and waits for the council.
  - Enforced in the data layer, not by hiding a button: creating a launch without a picked idea is refused, and `Launch.ideaId` is required.
  - Every tier goes to the monthly council; the CEO joins the pick when Scout's provisional tier is 3. Once the record exists, the Tiering agent sets the real tier as usual, and later gates follow it.
  - Sample launches: each gets a linked seed idea marked as picked (see `docs/data-model.md`, migration note).
- **As built (`lib/rules/ideas.ts`):**
  - Anyone except the Admin submits. The submitter never picks their own idea (maker ≠ checker).
  - A council seat (Ops Excellence, Marcom, Quality) or the CEO records the pick; when Scout's provisional tier is 3, only the CEO records it. The owner must be a Launch Owner, and the reason at least 10 characters. A pick needs a Scout card, a category and a working price (the council sets them at the pick if the idea has none). No pick when the quarter's launch budget is used up.
  - The pick records the budget left and free menu slots, creates the launch in Design with Gate 0 passed, and is logged on the idea and the launch.
  - "Close this month's council" carries unpicked ideas over (logged). Carried-over ideas can still be picked.
  - Portfolio prompts are raised once each: no Tier 3 bet picked this quarter, a free menu slot, and a product whose last Day 30/90 review decided FIX or KILL.

## Gates

| Gate | When | Checks | Decider |
|---|---|---|---|
| **G1 Spec lock** | End of Design | Record complete: measurable standards, BOM cost, price, forecast, pilot design (test stores, control stores, thresholds, stop rule). Finance agent passes or is overridden. Quality food-safety sign-off. | Launch Owner + Quality (food safety). **Locks thresholds.** |
| **G2 Go-live** | End of Prepare | All team packs approved; no red readiness item; no overlapping pilot in the same stores | Ops Excellence confirms store capacity; CEO only on exception |
| **G3 Scale / Iterate / Stop** | End of pilot (Day 14, or Day 7 early call) | Results vs **locked** thresholds; memo with case against | Launch Council (Launch Owner proposes, cannot decide alone) |
| **G4 Keep / Fix / Kill** | Day 30 and Day 90 | Sales vs target, attachment, repeat, complaints, margin, cannibalisation | Monthly portfolio review; one-in-one-out menu cap |

Any red item at a gate → the launch waits and an exception goes to the CEO.

### Seats per gate and tier (as built, `lib/rules/gates.ts`)

The council is Ops Excellence, Marcom and Quality. Finance is not a seat: its say is the Finance agent's block, which only Finance can override.

| Gate | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| G0 Bet decision (commit to develop) | Council pick | Council pick | Council pick, recorded by the CEO |
| G1 Spec lock | Quality | Council | Council + CEO |
| G2 Go-live | Ops Excellence | Ops Excellence | Ops Excellence, CEO |
| G3 Scale / Iterate / Stop | Ops Excellence | Council | Council + CEO |
| G4 Keep / Fix / Kill | Council | Council | Council + CEO |

- **G0:** the monthly council's pick from the Idea Inbox, for every tier (the CEO records it for a provisional Tier 3). The launch starts in Design with G0 passed. The tier used here is Scout's provisional tier, because the record doesn't exist yet; the Tiering agent sets the real tier from the record, and Gates 1 to 4 follow it.
- **G1** also needs the Ops capacity agent to pass (prep time ≤ the quarter limit, 90 s; no new equipment) or Ops Excellence to override it, a **Good** taste test (Tasting Team) and a customer test score (CRM), both recorded by the Launch Owner. Iterate asks for both again.
- **G2** also needs IT to publish the product (POS, app, Talabat) after the IT pack is approved, and **5 working days' store notice** after Gate 1 (Sunday to Thursday; IT's rule), unless the Launch Owner marks the launch Urgent with a reason. Going live notifies the test stores.
- **Objection → meeting:** in a written council round, any seat can object with a reason. The round becomes a 30-minute council meeting and the other seats and the owner are notified. Seats still record their decisions in the app.
- **Tier 2 written window:** the council approves in writing within 24 hours of the submission. If any seat is still open after 24 hours, the round automatically becomes a council meeting (logged, seats and owner notified), and the 48-hour deadlock clock starts.
- **Deadlock → CEO:** with no decision 48 hours after the objection (or the automatic meeting), the gate goes to the CEO. The CEO approves (clears the council seats; Quality's food-safety sign-off is still needed) or sends it back to the owner. Once the CEO decides, the other council seats can't change it.
- **Pilot reminders:** the Pilot Analyst reminds the Launch Owner 3, 2 and 1 days before the pilot ends, once each, logged.
- **Control stores:** the Pilot Analyst suggests matched control stores (same area as each test store where possible, else the nearest; never a store in another live pilot). The owner or Experiment Lead applies them; it's logged.
- **G3 Iterate** goes back to Design as a new version: the recipe unlocks, the gates reset (the bet stays), but the **pilot targets, control stores and stop rule stay locked**. Only the CEO can change them, with a logged reason.
- **Early stop:** when the stop rule fires, the readout shows "Stop rule hit" and Ops Excellence confirms the stop, with a reason.
- **Stop or Kill** creates close-out tasks: IT deactivates the product within 1 day, Supply Chain clears the stock within 3 days. Each team marks only its own task done. The affected stores are notified.
- **Scale rule (computed by code):** SCALE only when units ≥ 95% of target, attachment ≥ target, test beats control, margin ≥ the Finance floor and complaints ≤ baseline. STOP if the stop rule fired. Otherwise ITERATE, listing what was missed.

Gate 4 runs at Day 30 and Day 90 after the Scale decision. A FIX is re-checked 30 days later. KEEP at Day 30 reopens it for Day 90; KEEP at Day 90 ends the reviews; KILL takes the product off the menu ("Taken off the menu") and frees its slot. **One in, one out:** a Scale at Gate 3 is refused while every menu slot is used.

How a gate runs:
- The Launch Owner submits once the automatic checks pass. The owner and the submitter can never approve (maker ≠ checker).
- Each seat approves or vetoes in writing; a veto needs a reason. Each submission is a new round; only this round's decisions count.
- **Quality veto**: absolute; nobody can overrule it. **CEO veto**: final. **Ops Excellence / Marcom veto**: escalates to the CEO, who can overrule with a reason.
- Any change to the record while Gate 1 is open restarts the review.
- G1 pass → record and pilot targets lock, stage moves to Prepare. After lock only the CEO can change pilot targets, with a logged reason.
- G2 pass → pilot goes live. G3 → Scale (rollout), Iterate (back to Design, record unlocked, pilot targets still locked) or Stop.
- The Admin assigns roles on the Users page and never edits launch data. Every audit entry records the actor's role.
- **Rules page:** each business rule belongs to one team and only that team changes it (Finance: margin, price band, budget; Ops Excellence: prep time, pilots per area; IT: store notice; Supply Chain: stock cover; Quality: complaints baseline; CEO: menu slots). Every change is logged.
- **Monthly spot-check:** Finance and Quality review about 10% of the month's agent outputs. Each error lowers that agent's autonomy level by one (never below 1). Below Level 3, the Tiering, Finance, Ops capacity and Pilot Analyst results count at a gate only after the owning team confirms them on the launch page (Quality, Finance, Ops Excellence, the Experiment Lead). A confirmation covers one record version (the Pilot Analyst: one pilot day) and is logged.
- **Launch budget:** the Finance agent checks each launch's cost (capex + pilot stock: cost per unit × forecast × test stores × pilot days) against what is left of the quarter's budget. A launch spends its cost when it passes Gate 1. Only Finance overrides a budget block.
- Re-running the Brief agent over an **approved** pack asks first; if confirmed, that team's approval resets.

## Risk tiers (computed, never chosen)

| Tier | Rule | Target mix | Who decides gates | Time to pilot |
|---|---|---|---|---|
| **1 Variation** | All ingredients existing **and** all equipment existing **and** price within category band | **60%** | Launch Owner + agents; Finance and Quality checks automatic; no council meeting | ~7 days |
| **2 New ingredient** | Any new ingredient or supplier, **all equipment existing**, price within band | **30%** | Council approves **in writing** in the record within 24h; Quality audits new supplier (start at the Bet decision) | ~21 days |
| **3 Bet** | Any new equipment, new category, new partner, capex, **or** price outside band | **10%** | Council meeting + CEO | Case by case |

Tier logic (in `lib/rules/tier.ts`):
```
if newEquipment || newCategory || newPartner || capex > 0 || !priceWithinBand -> 3
else if anyNewIngredient || newSupplier -> 2
else -> 1
```

The portfolio view shows the actual mix vs 60/30/10. Warn if Tier 3 = 0% in a quarter (too safe) or Tier 1 > 70% (menu filling with near-duplicates).

## Launch Council

| Seat | Role | Veto |
|---|---|---|
| Launch Owner | Proposes | None – proposes, never decides alone |
| Ops Excellence | Store capacity, consistency at peak | Store capacity / complexity |
| Marcom | Brand fit, launch story | Brand |
| Quality | Food safety, standards, supplier | **Food safety – absolute, cannot be overruled** |
| Finance **agent** | Margin, price, cost vs Finance's limits | Automatic block; only a Finance person overrides |
| CEO (Portfolio Owner) | Not a member | Exceptions, deadlocks (within 48h), Tier 3 |

Written approval by default. A meeting happens only when someone objects or vetoes (30 min); deadlock → CEO.

## Portfolio rules

- Quarterly launch budget and fixed number of menu slots (**one in, one out**, counts hardest for Tier 1).
- Margin bands per category, reviewed quarterly against Day-90 results.
- Max live pilots per area (default 2); no overlapping pilots in the same store.
- Variation readouts must show **net growth across the range**, not just the new item (cannibalisation check).

## Agent autonomy levels

| Level | Agent may | Examples |
|---|---|---|
| 1 Draft | Prepare only; a person decides | Spec, BOM, price options, standards, scale/kill recommendation |
| 2 Act after approval | Execute once a named person approves | ERP/app/Talabat setup, supply orders, publishing training/marketing |
| 3 Act and report | Act and log | Data pulls, forecasts, readiness status, daily readouts, reminders |
| Never | – | Approve own work, change thresholds, food safety, final price, go-live, scale, kill |

New agents start at Level 1; move up only after 3 launches without errors. Owners spot-check ~10% of agent output monthly.
