# Launch process: steps, gates and who does what

**Status: proposed (2026-12-03), not built yet; CEO decisions recorded the same day (section 6).** This is the target operating model agreed with the CEO. `docs/workflow-and-gates.md` describes what is built today; where they differ, this document is the direction and the build plan will close the gap step by step.

## 1. Accountability: three levels

| Level | Who | Accountable for | Measured on |
|---|---|---|---|
| **Domain** | **Product Launch Domain Lead** (one person, across all launches) | Business results and the end-to-end process | Hits (kept at Day 90), cheap stops (stopped in the pilot with little waste), wrong calls (scaled, then killed), launches on time from pick to rollout, cycle time, cost per launch, tier mix vs 60/30/10, net growth across the range |
| **Step** | **Step owner**, a person or an agent | The step's outcome and its efficiency | Each step's outcome and efficiency KPIs (below) |
| **Task** | **Sub-agents and people** doing the tasks | The task done **in full, on time** | In full: meets its definition of done and the checker accepts it first time. On time: by its due date |

Other roles:
- **Launch Owner** (Menu Team, one per product): accountable for this product's decisions and business case: chooses the recipe and the price, proposes at each gate, never decides a gate alone. The product's results roll up to the Domain Lead.
- **CEO (Portfolio Owner):** Tier 3 decisions, exceptions, deadlocks after 48 hours, and the only person who can change locked pilot targets (with a logged reason).
- **Functions** (Menu Team / R&D, Ops Excellence, Marcom and CRM, Quality, Finance, Supply Chain, Training, IT): own their people and their sub-agents.

### Solid and dotted lines

| | Dotted line, to the step owner | Solid line, to the function |
|---|---|---|
| Decides | **What** is done, **by when**, in what order | **How** it is done and to what standard |
| Owns | The step plan, due dates, definitions of done, chasing, re-planning, the step KPIs | Competence, rules, approvals, vetoes and blocks, the sub-agent's autonomy level |

- Agent step owners report to the Domain Lead, who presents their scorecards at the monthly portfolio review. Their results move their autonomy level up or down.
- Function heads see their people's in-full, on-time record on dotted-line tasks, as input to reviews they run themselves. An agent never judges a person's performance.
- Sub-agents' autonomy levels stay with their function's monthly spot-check (Finance and Quality review ~10% of agent output).
- Agents in the early steps (decided 2026-12-03):

  | Agent | Dotted line (what, by when) | Solid line (how, standards, autonomy) |
  |---|---|---|
  | Scout | Domain Lead | Menu Team |
  | Forecaster | Domain Lead (takes its Customer validation tasks from the Validation Lead) | Supply Chain |
  | Portfolio agent | Domain Lead | Finance |

### Fair measurement

- The step owner sets every task's **due date** and **definition of done** when it assigns it.
- Every day of delay is attributed to whoever held it (an agent, a person, a supplier, a system, or a task it waited on). A task blocked by another task does not count against its assignee.
- The step owner answers for late tasks in its step: its job is to plan, chase and re-plan so the step still lands.
- All KPIs are computed by code from the audit log. Nobody, person or agent, can edit their own KPI data.

### Escalation

Late or blocked task → step owner chases → head of the assignee's function → Domain Lead → CEO.
A function's veto or agent block is never overridden by the step owner; it can only escalate it (rule 8). Quality's food-safety veto is absolute (rule 9).

## 2. The flow

```
Find and bet ──G0──▶ Recipe design ──handoff──▶ Customer validation ──G1──▶ Prepare ──G2──▶ Pilot ──G3──▶ Roll out and sustain ──G4 (Day 30, Day 90)
   person-led          person-led                   agent-led                agent-led       agent-led          agent-led
                            ▲                            │                                      │
                            └──── taste or customer test fails ─────────────────────────────────┘ Iterate (targets stay locked)
```

Gates are always decided by people. The handoff between Recipe design and Customer validation is not a gate: the Launch Owner marks the recipe ready.

## 3. Steps

Key: **A** = agent, **H** = human. "Checked by" is never the doer (maker ≠ checker).

### Step 1. Find and bet (person-led)

- **Step owner:** the Domain Lead.
- **Starts:** continuous; the council meets monthly.
- **Outcome KPIs:** share of picks that become hits or cheap stops; tier mix vs 60/30/10.
- **Efficiency KPIs:** days from submission to a council decision; share of ideas with real evidence; cards ready before the council.

| Task | Done by | A/H | Solid line | Checked by | Done when |
|---|---|---|---|---|---|
| Submit an idea | Anyone | H | Their function | Scout (completeness) | One-line idea, source, evidence |
| Raise portfolio prompts | Portfolio agent | A | Finance | Domain Lead | Gap stated with the numbers behind it |
| Write and rank idea cards | Scout | A | Menu Team | Council reads; spot-check | Card has evidence with sources, provisional tier, sales and gross-profit range, persona, case against |
| Web research on an idea (on request) | Scout research | A | Menu Team | Requester | Cited findings only, cost logged |
| Council pack (top cards, budget left, free slots) | Scout | A | Menu Team | Step owner | Ready 2 days before the council |
| **G0 pick** and Launch Owner assignment | Council (CEO records a provisional Tier 3) | H | – | – | Written reason, owner named, budget and slot checked |

### Step 2. Recipe design (person-led)

- **Step owner:** R&D lead (Menu Team).
- **Starts:** G0 passed.
- **Outcome KPIs:** recipes that pass customer validation first time; cost inside Finance's limit.
- **Efficiency KPIs:** days from G0 to "recipe ready"; kitchen iterations.

| Task | Done by | A/H | Solid line | Checked by | Done when |
|---|---|---|---|---|---|
| Draft and score recipe options | Formulator | A | Menu Team / R&D | Launch Owner | Up to 3 options, impact and ease scores, cost vs limit, prep method, case against |
| Recipe research (on request) | Formulator | A | Menu Team / R&D | Launch Owner | Cited sources |
| Kitchen trial | R&D chef | H | Menu Team / R&D | Launch Owner | Recipe cooked to the method, photos and notes logged |
| Choose recipe and price | Launch Owner | H | Menu Team | Finance agent, Ops capacity agent | Applied to the record; final price is always human |
| Confirm ingredient costs | Finance | H | Finance | Finance agent re-checks margin | Every estimated cost replaced or confirmed |
| Measurable standards (weight, temperature, look) | Formulator drafts | A | Menu Team / R&D | Quality sets them | Each standard has a target, tolerance and unit |
| Food safety and shelf life | Quality | H | Quality | – (absolute) | Signed, or vetoed with a reason |
| New supplier audit (Tier 2) | Quality | H | Quality | – | Audit passed before Prepare |
| Tier, margin and capacity checks | Tiering, Finance, Ops capacity agents | A | Domain Lead, Finance, Ops Excellence | Owning function overrides only | Run on every change; blocks shown with numbers |
| **Handoff:** recipe ready | Launch Owner | H | – | – | Recipe applied, checks pass or overridden by the owning function |

### Step 3. Customer validation (agent-led)

- **Step owner:** Validation Lead (agent).
- **Starts:** recipe ready.
- **Outcome KPIs:** a validated business case: taste Good, customer test at or above the bar, forecast and pilot design ready; share of validated launches that go on to pass the pilot.
- **Efficiency KPIs:** days from recipe ready to G1 submitted (target set after the baseline); rework rounds; human touches.

| Task | Done by | A/H | Solid line | Checked by | Done when |
|---|---|---|---|---|---|
| Validation plan (panel, customer test, due dates) | Validation Lead | A | Domain Lead | Launch Owner | Every task assigned with a due date |
| Taste test | Tasting Team | H | Menu Team | – (taste is human) | Verdict Good / Not yet, with notes |
| Panel feedback summary | Validation Lead | A | Domain Lead | Tasting Team lead | Summary matches the scores; dissent kept |
| Customer test design (questions, target personas) | Validation Lead | A | Domain Lead | CRM | Test approved by CRM |
| Run the customer test | CRM | H | Marcom (CRM) | Launch Owner records the score | Score against the bar, sample size stated |
| Demand forecast | Forecaster | A | Supply Chain | Launch Owner applies | Range with comparables and sources; totals and materials |
| Pilot design: test and control stores, targets, stop rule | Pilot Analyst suggests | A | Experiment Lead | Experiment Lead applies | Matched control stores, measurable targets, stop rule |
| Business case check (margin, budget) | Finance agent | A | Finance | Finance overrides only | Pass, or block with the numbers |
| G1 pack and readiness checklist | Validation Lead | A | Domain Lead | Launch Owner submits | Every G1 item complete or flagged red |
| **G1 Spec lock** | See gates | H | – | – | Record and pilot targets locked |

If the taste test or customer test fails, the launch goes back to Recipe design (logged).

### Step 4. Prepare (agent-led)

- **Step owner:** Prepare Lead (agent).
- **Starts:** G1 passed.
- **Outcome KPIs:** all pilot stores ready on day 1: stock in, crew trained, live in POS, app and Talabat at the right price, materials in store, standards card up; no week-1 stock-outs.
- **Efficiency KPIs:** G1 → G2 days against plan (floor: 5 working days' store notice; target set after the baseline); packs approved first time; human touches; agent cost per launch.

| Task | Done by | A/H | Solid line | Checked by | Done when |
|---|---|---|---|---|---|
| Readiness plan back from the go-live date | Prepare Lead | A | Domain Lead | Launch Owner | Every task assigned with a due date and definition of done |
| Team packs (Marcom, Training, IT, Quality, Supply) | Brief | A | Each team | Each team approves its own pack | All approved |
| Pilot stock order (forecast × stores × days + buffer, lead times) | Supply agent | A | Supply Chain | Supply Chain approves; then the agent places the purchase order in the ERP | Stock received in every pilot store |
| Supplier ready (Tier 2) | Quality | H | Quality | – | Audit passed |
| System changes in ERP and POS: item, recipe, price | Setup | A | IT | IT approves; then the agent applies them | Product live in POS in test stores only, price correct |
| App and Talabat listing | Setup drafts; IT enters | A + H | IT | IT | Live in test stores only, price matches POS (the agent checks) |
| Training kit (prep method, video script, why we launch, selling and upsell) | Training agent with Brief | A | Training | Training approves | Kit approved |
| Train and certify crew | Trainers and store managers, scheduled by the Training agent | H | Training / Ops | Quiz result and store manager | ≥ 90% of crew per pilot store passed the in-app quiz **and** the store manager confirms the store is trained |
| Marketing content, all channels | Studio | A | Marcom | Marcom approves (customer-facing) | Approved, tagged "AI draft" until approved |
| Print and deliver in-store materials | Marcom / vendor | H | Marcom | Store manager confirms | In every pilot store |
| Standards card for stations | Brief | A | Quality | Quality approves | Card at every pilot station |
| Store notice | Prepare Lead | A | IT (rule owner) | – | Sent ≥ 5 working days before go-live, or Urgent with a reason |
| Readiness board and G2 pack | Prepare Lead | A | Domain Lead | Launch Owner submits | Every item green or flagged red |
| **G2 Go-live** | See gates | H | – | – | Pilot live |

### Step 5. Pilot (agent-led)

- **Step owner:** Pilot Lead (agent).
- **Starts:** G2 passed. 14 days (Day 7 early call allowed).
- **Outcome KPIs:** the G3 call holds up at Day 90; problems caught within 24 hours; margin and complaints held during the pilot.
- **Efficiency KPIs:** G3 decided within 2 days of the pilot ending; daily data complete for every test and control store; memo verified first time.

| Task | Done by | A/H | Solid line | Checked by | Done when |
|---|---|---|---|---|---|
| Launch-day check: first sale in every test store by noon, right price | Pilot Lead | A | Domain Lead | – | All stores selling, or a flag raised |
| Daily data pull and quality check | Pilot Analyst | A | Experiment Lead | Experiment Lead (below Level 3) | Every store's day complete, gaps flagged |
| Daily readout vs locked targets and control | Pilot Analyst | A | Experiment Lead | Experiment Lead | Readout posted by 10:00 |
| Field signals: complaints, Talabat reviews, stock-outs, audits, with a first root-cause analysis | Guardian | A | Quality | Quality / Ops Excellence | Flag with evidence and suggested corrective actions |
| Corrective actions | Quality or Ops Excellence | H | Quality / Ops | – | Action taken and logged |
| Stock top-up or retraining | Supply agent / Training agent | A | Supply Chain / Training | That function approves | Done before stock runs out |
| Reminders to the Launch Owner (3, 2, 1 days before the end) | Pilot Lead | A | Domain Lead | – | Sent once each |
| Stop-rule watch and early-stop proposal | Pilot Analyst | A | Experiment Lead | Ops Excellence confirms | Confirmed or dismissed with a reason |
| Readout memo: recommendation at an 85% pass mark per target, with the case against | Pilot Analyst | A | Experiment Lead | Experiment Lead verifies | Verified, numbers with sources |
| Target overrides at readout | Finance (margin ≤ 10%), Quality or Ops Excellence (complaints ≤ 10%), CEO (> 10%) | H | Their function | – | Reason logged; never over a food-safety veto |
| **G3 Scale / Iterate / Stop** | See gates | H | – | – | Decision logged |
| Handoff: rollout plan (Scale), fix list to Recipe design (Iterate), close-out tasks (Stop: IT deactivates within 1 day, Supply Chain clears stock within 3 days) | Pilot Lead | A | Domain Lead | Each team marks its own task done | Handed over |

### Step 6. Roll out and sustain (agent-led)

- **Step owner:** Rollout Lead (agent).
- **Starts:** G3 Scale.
- **Outcome KPIs:** live in all areas on plan; audits pass the standards; sales vs the Day 30 / Day 90 target; complaints at or below baseline.
- **Efficiency KPIs:** one area a week on plan; days to close a flag.

| Task | Done by | A/H | Solid line | Checked by | Done when |
|---|---|---|---|---|---|
| Area-by-area rollout plan (areas 1 → 5) | Rollout Lead | A | Domain Lead | Ops Excellence | Dates per area |
| Stock per area | Supply agent | A | Supply Chain | Supply Chain approves; then the agent places the ERP order | Stock in before the area goes live |
| ERP and POS changes per area | Setup | A | IT | IT approves; then the agent applies them | Live in POS in the area's stores |
| App and Talabat per area | Setup drafts; IT enters | A + H | IT | IT | Live in the area, price matches POS |
| Training per area | Training agent; trainers and store managers | A + H | Training / Ops | Quiz result and store manager | ≥ 90% of crew per store passed the quiz and the store manager confirms |
| Area go-live confirmation | Ops Excellence | H | Ops Excellence | – | Confirmed per area |
| Crew questions at the station | Station copilot | A | Training | Training spot-check | Answers only from the approved Training pack, or says it doesn't know |
| Monitoring: complaints, stock, audits, first RCA, corrective actions suggested | Guardian | A | Quality | Quality / Ops act | Flag closed with a note |
| Day 30 / Day 90 review pack (sales, attachment, repeat, complaints, margin, cannibalisation, case against) | Rollout Lead with Portfolio agent | A | Domain Lead | Launch Owner proposes | Ready before the monthly review |
| **G4 Keep / Fix / Kill** | See gates | H | – | – | Decision logged; Kill creates close-out tasks and frees the slot |

## 4. Gates (always decided by people)

| Gate | Between | Evidence assembled by | Checks | Decided by (Tier 1 / 2 / 3) |
|---|---|---|---|---|
| **G0 Bet** | Find and bet → Recipe design | Scout | Card complete, budget left, free menu slot | Council / Council / Council, recorded by the CEO |
| **G1 Spec lock** | Customer validation → Prepare | Validation Lead | Standards, confirmed cost, price, forecast, pilot design, taste Good, customer test, Finance and Ops capacity pass or owner-function override, Quality food-safety sign-off | Quality / Council / Council + CEO. **Locks pilot targets.** |
| **G2 Go-live** | Prepare → Pilot | Prepare Lead | All packs approved, no red item, IT published, store notice given, no overlapping pilot | Ops Excellence / Ops Excellence / Ops Excellence + CEO |
| **G3 Scale / Iterate / Stop** | Pilot → Roll out | Pilot Analyst memo, verified by the Experiment Lead | Results vs **locked** targets, case against, a free menu slot for Scale | Ops Excellence / Council / Council + CEO |
| **G4 Keep / Fix / Kill** | Day 30 and Day 90 | Rollout Lead | Sales vs target, attachment, repeat, complaints, margin, cannibalisation | Council / Council / Council + CEO |

Gate rules (unchanged from today):
- The Launch Owner submits; the submitter and the preparer never approve.
- An objection turns a written round into a 30-minute meeting. No decision 48 hours later → the CEO.
- Quality's food-safety veto is absolute. The CEO's veto is final. An Ops Excellence or Marcom veto escalates to the CEO.

## 5. What agents never do (in any step)

- Approve their own output, or pass their own step.
- Decide a gate, go-live, scale, stop or kill.
- Sign off food safety, set the final price, or approve anything customer-facing.
- Change locked pilot targets, or a computed tier.
- Override a function's veto or another agent's block.
- Treat silence as a yes: a late approval escalates, it is never assumed.
- Write to any system other than the ERP and POS, or write to those two without a named person's approval first. Everything else (the app, Talabat, other systems) stays a draft that people enter.
- Judge a person's performance.

## 6. Decisions (CEO, 2026-12-03)

1. **Find and bet** is owned by the Domain Lead.
2. **Early-step agents:** Scout and the Forecaster have a dotted line to the Domain Lead and a solid line to the Menu Team and Supply Chain respectively; the Portfolio agent's solid line is Finance.
3. **Speed targets:** measure today's baseline first, then set targets for G1 → G2 (never below 5 working days' store notice) and recipe ready → G1. Pilot end → G3: within 2 days.
4. **System writes:** agents may write to the **ERP and POS**, only after a named person approves each change. Everything else stays a draft that people enter.
5. **Crew trained** needs **both** the in-app quiz (≥ 90% of crew per store) and the store manager's confirmation.
6. **Daily batched approvals:** later, with Slack (milestone 11).

Still to do before targets are set: measure today's baseline for each step (G0 → G1, G1 → G2, pilot end → G3) from past launches.

## 7. Build plan: agent-led Prepare and Pilot

### What exists today (milestones 1–14)

- **Prepare:** Brief writes the team packs and each team approves its own; the readiness board feeds G2; Setup prepares ERP, POS, app and Talabat change lists that IT approves and the agent applies (simulated); 5 working days' store notice; Studio drafts marketing for Marcom.
- **Pilot:** a simulated 14-day pilot with test and control stores; daily readout against locked targets; stop rule and early-stop confirmation; reminders 3, 2 and 1 days before the end; the memo with the case against; G3; close-out tasks after Stop or Kill; Guardian flags (rollout only).
- **Across both:** "Waiting for you" is computed from the records each time; there is **no task entity** with an assignee, due date, definition of done or checker; nothing measures in-full, on-time, step efficiency or the domain's results; no Domain Lead role.

So the gap is the **spine**: tasks, step owners and scorecards. The agents already exist as separate buttons; the work is to make a step owner run them as one plan.

### How agent step owners are built

- **Step owners are rule-based TypeScript, not LLM calls.** Planning, assigning, chasing, escalating and re-planning are deterministic, unit-tested functions in `lib/rules/` and `lib/agents/`. Claude is used only where it already is: drafting text (packs, content, the memo, root-cause analysis).
- **Event-driven.** A gate passing starts the next step's plan; a daily tick (like the Guardian's daily check) runs chasing, escalation, the launch-day check and the daily pilot checks. Every action is logged with actor `agent:<step-owner>`.
- **External systems behind adapters.** ERP and POS writes go through an adapter interface that is simulated in the MVP and replaced with the real connection once IT opens it, without touching UI code. Writes happen only after a named person's approval (decision 4).

### Milestones

The two milestones already planned (15 and 16) feed straight into this: 15 builds the Training kit the Training agent needs, and 16 builds the Pilot Analyst and Guardian analysis the Pilot Lead needs. Proposed order: **17 → 18 → 15 → 19 → 16 → 20 → 21**, with 22 when IT is ready and 11 (Slack) when the sign-in method is chosen.

| # | Milestone | What it builds | Definition of done |
|---|---|---|---|
| **17** | **Tasks, step owners and scorecards (the spine)** | `Task` (step, assignee person or agent, solid-line function, checker, due date, definition of done, depends-on, status, evidence, accepted first time, delay attribution) and `Step` (owner person or agent, outcome and efficiency KPIs). A **Domain Lead** role in "Viewing as". Chasing (in-app reminder before due, on late), escalation path (function head → Domain Lead → CEO), re-planning of dependent tasks. Task, step and domain scorecards computed from the audit log. A **baseline** page where the Domain Lead enters past launches' dates; step targets set on the Rules page by the Domain Lead. Existing "Waiting for you" items become tasks | The doer can never accept their own task; a late task escalates on schedule and never counts as done; a delay caused by a blocked dependency is attributed to the blocker, not the assignee; scorecards match a hand-worked example; nobody can edit their own KPI data; tests pass |
| **18** | **Prepare Lead and the Supply agent** | On G1 pass, the Prepare Lead builds the readiness plan back from the go-live date as tasks (packs, stock order, supplier ready, ERP and POS changes, app and Talabat drafts for IT, training, marketing, standards card, store notice) and assembles the G2 pack from them. The **Supply agent** drafts the pilot stock order (forecast × stores × days + buffer, supplier lead times, sample data until connected); Supply Chain approves; the agent places it through the ERP adapter (simulated). Setup changes: the agent applies ERP and POS only; **app and Talabat become drafts IT enters**, and the agent checks their price matches POS. Prepare KPIs | G1 → plan created automatically and logged; nothing is written to ERP or POS without a named approval; app and Talabat are never written by an agent; the readiness board is the task list; G2 cannot be submitted with a red task; Prepare scorecard shows G1 → G2 days against plan and first-time pack approvals |
| 15 | Persona-led Brief and full Studio content (planned) | As planned, including the Training kit | As planned |
| **19** | **Training agent: schedule, quiz, store sign-off** | Crew list per pilot store (sample data until connected); the Training agent schedules sessions from the approved kit, builds an in-app quiz per crew member from the prep method and standards, and tracks results; a **store manager** role confirms the store is trained | A store counts as trained only with ≥ 90% of crew passed **and** the store manager's confirmation; the quiz uses only the approved kit; a store manager can confirm only their own store; G2 readiness shows trained stores |
| 16 | Pilot Analyst at 85% and Guardian RCA (planned) | As planned | As planned |
| **20** | **Pilot Lead** | On G2 pass, the Pilot Lead runs the pilot plan: launch-day check (first sale in every test store by noon at the POS price), daily data-completeness check, Guardian flags extended to pilot stores, mid-pilot fixes as tasks (stock top-up through the Supply agent, retraining through the Training agent), stop-rule watch, memo request when the pilot ends, and the handoff tasks after G3 (rollout plan, fix list back to Recipe design, close-out). Pilot KPIs, including "G3 within 2 days of the pilot end" and, at Day 90, whether the G3 call held | Targets can't change from any Pilot Lead action; a missing store-day is flagged the same day; the memo is requested automatically and the Experiment Lead still verifies it; G3 lateness counts against the step and is attributed; tests pass |
| **21** | **Accountability reviews** | Monthly portfolio review page: the Domain Lead's scorecard, each step owner's scorecard, each agent's KPIs next to its spot-check result; agent autonomy moves on KPIs as well as spot-check errors; each function head sees their people's in-full, on-time record on dotted-line tasks | Autonomy changes are proposed by code and confirmed by the Domain Lead (logged); a function head sees only their own people; no person is rated by an agent |
| 22 | Real ERP and POS connections (with IT) | Replace the simulated adapters with IT's real ERP purchase orders and POS item and price changes, and read daily POS per store from Zaki | Same approval rules; a failed write is shown and logged, never retried silently |

### New data (summary)

- `Task`: `{ id, launchId, step, title, assignee: 'user:<id>' | 'agent:<name>', function, checker, dueAt, definitionOfDone, dependsOn[], status: 'open' | 'done' | 'accepted' | 'returned' | 'late' | 'escalated', evidence?, doneAt?, acceptedAt?, acceptedFirstTime?, delay?: { days, heldBy } }`.
- `Step`: `{ key, owner: 'user:<id>' | 'agent:<name>', outcomeKpis, efficiencyKpis, targets }`, with targets set by the Domain Lead.
- Roles: `domain_lead`, `store_manager` (with a store).
- `Baseline`: past launches' dates per step, entered by the Domain Lead.

### Prerequisites and risks

- **Baseline data** from the teams, before targets are set (milestone 17 can be built without it; targets stay blank).
- **Sample data** for crew lists, supplier lead times and stock on hand until those systems are connected; every such number is labelled "sample data" (rule 7).
- **Chasing only works if people see it:** until Slack (milestone 11), reminders and escalations are in-app only.
