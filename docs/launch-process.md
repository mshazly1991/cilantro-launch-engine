# Launch process: steps, gates and who does what

**Status: proposed (2026-12-03), not built yet.** This is the target operating model agreed with the CEO. `docs/workflow-and-gates.md` describes what is built today; where they differ, this document is the direction and the build plan will close the gap step by step.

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

- **Step owner:** a person (open question: the Domain Lead or the head of the Menu Team).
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
- **Efficiency KPIs:** days from recipe ready to G1 submitted; rework rounds; human touches.

| Task | Done by | A/H | Solid line | Checked by | Done when |
|---|---|---|---|---|---|
| Validation plan (panel, customer test, due dates) | Validation Lead | A | Domain Lead | Launch Owner | Every task assigned with a due date |
| Taste test | Tasting Team | H | Menu Team | – (taste is human) | Verdict Good / Not yet, with notes |
| Panel feedback summary | Validation Lead | A | Domain Lead | Tasting Team lead | Summary matches the scores; dissent kept |
| Customer test design (questions, target personas) | Validation Lead | A | Domain Lead | CRM | Test approved by CRM |
| Run the customer test | CRM | H | Marcom (CRM) | Launch Owner records the score | Score against the bar, sample size stated |
| Demand forecast | Forecaster | A | Supply Chain (planning) | Launch Owner applies | Range with comparables and sources; totals and materials |
| Pilot design: test and control stores, targets, stop rule | Pilot Analyst suggests | A | Experiment Lead | Experiment Lead applies | Matched control stores, measurable targets, stop rule |
| Business case check (margin, budget) | Finance agent | A | Finance | Finance overrides only | Pass, or block with the numbers |
| G1 pack and readiness checklist | Validation Lead | A | Domain Lead | Launch Owner submits | Every G1 item complete or flagged red |
| **G1 Spec lock** | See gates | H | – | – | Record and pilot targets locked |

If the taste test or customer test fails, the launch goes back to Recipe design (logged).

### Step 4. Prepare (agent-led)

- **Step owner:** Prepare Lead (agent).
- **Starts:** G1 passed.
- **Outcome KPIs:** all pilot stores ready on day 1: stock in, crew trained, live in POS, app and Talabat at the right price, materials in store, standards card up; no week-1 stock-outs.
- **Efficiency KPIs:** G1 → G2 days against plan (floor: 5 working days' store notice); packs approved first time; human touches; agent cost per launch.

| Task | Done by | A/H | Solid line | Checked by | Done when |
|---|---|---|---|---|---|
| Readiness plan back from the go-live date | Prepare Lead | A | Domain Lead | Launch Owner | Every task assigned with a due date and definition of done |
| Team packs (Marcom, Training, IT, Quality, Supply) | Brief | A | Each team | Each team approves its own pack | All approved |
| Pilot stock order (forecast × stores × days + buffer, lead times) | Supply agent | A | Supply Chain | Supply Chain approves; then the agent places it | Stock received in every pilot store |
| Supplier ready (Tier 2) | Quality | H | Quality | – | Audit passed |
| System change list: ERP item, recipe, POS price, app, Talabat | Setup | A | IT | IT approves; then the agent applies it | Product live in test stores only, price correct |
| Training kit (prep method, video script, why we launch, selling and upsell) | Training agent with Brief | A | Training | Training approves | Kit approved |
| Train and certify crew | Trainers and store managers, scheduled by the Training agent | H | Training / Ops | Quiz result | ≥ 90% of crew per pilot store passed |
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
| Stock per area | Supply agent | A | Supply Chain | Supply Chain approves | Stock in before the area goes live |
| System change list per area | Setup | A | IT | IT approves | Live in the area's stores |
| Training per area | Training agent; trainers and store managers | A + H | Training / Ops | Quiz result | ≥ 90% of crew per store passed |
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
- Judge a person's performance.

## 6. Open questions

1. Who owns Find and bet: the Domain Lead or the head of the Menu Team?
2. Solid lines for Scout, Forecaster and the Portfolio agent: Menu Team, Supply Chain (planning) and Finance are proposed above.
3. Speed targets per step (today's baseline first): G1 → G2, recipe ready → G1, pilot end → G3.
4. Which systems agents may write to after approval (ERP purchase orders, POS), and which stay drafts that people enter.
5. "Crew trained": a quiz in the app, or the store manager's confirmation.
6. Daily batched approvals ("3 things need you today") instead of one notification each, once Slack (milestone 11) is in.
