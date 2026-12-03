# Changelog

## Milestone 14: the Formulator researches and scores recipes (2026-12-03)

- **Our real SKUs.**
  - A new snapshot, `data/sources/skus.json` (git-ignored), holds 232 SKUs and the recipes of the top 400 products we sell, from Zaki's finance recipes.
  - The Formulator uses our SKUs first, at the median portion our recipes in the category use: for example, 15 g Signature beans, 130 ml milk and 65 g pistachio in a cold drink.
  - It never treats a finished item (a sandwich counted per piece) or a retail pack as a flavour. Without the file, it uses the sample ingredient list, labelled.
- **Up to three recipes, each scored:**
  - "Ready now" uses only what we stock.
  - "Full flavour" includes new ingredients, marked "to source".
  - "Signature" adds a visible finish.
  - Impact covers flavours delivered, the persona, margin headroom and a visible finish. Ease covers new ingredients, suppliers and equipment, and seconds at the station. The reasons behind each score are shown.
- **Recommendation:**
  - Cost is checked against Finance's limit: the top of the price band less VAT, at the minimum margin. An option over it is never recommended while another is inside.
  - The recommendation always comes with the case against.
  - The persona comes from Scout's card, or is matched now for ideas carded before milestone 13.
- **Prep method:** each recipe has a step-by-step method, as a template. Quality sets the standards and food-safety temperatures.
- **Applying:**
  - The Launch Owner applies any recipe with one of its prices, or keeps today's price.
  - The method is saved on the Spec (`prepMethod`) for the standards and the Training pack.
  - The log notes when the owner didn't take the recommended recipe.
- **Recipe research:** the owner can ask for cited recipe research on the web, using the milestone 13 research module. It's costed and logged.
- 208 tests passing (7 new), type check and `npm run build` clean. Checked in the browser on L-010 (Iced Pistachio Latte) with real SKUs, and on L-011 with sample data. Demo data restored afterwards.
- **Caveat: costs.**
  - Zaki has no purchase prices. Only 6 of the 232 SKUs have a cost, and those are supermarket shelf prices (milk, coconut milk, honey, Lotus spread, mayonnaise, lemon).
  - Every other cost is the sample cost or an estimate. The card says which, and the case against says Finance must confirm them before Spec lock.
  - Suppliers aren't readable through Zaki. Equipment is still a sample list.

## Milestone 13: Scout and Forecaster on real data (2026-12-03)

- **Data sources.**
  - New `lib/sources/` reads two snapshots from `data/sources/`, which is git-ignored, so company data never reaches GitHub:
    - Zaki POS sales, trends and complaints: 83 trading stores, 4 Sep–2 Dec 2026.
    - The Cilantro Customer Personas 2026 artifact: six personas, as of 3 Nov 2026.
  - When a snapshot is missing, each number falls back to sample data, labelled as such.
  - The Zaki figures are labelled "Zaki POS warehouse query (not a certified metric)" because they come from our own SQL on Zaki tables, not registered metrics.
  - Size and decaf lines are combined into one product, and items launched mid-window are rated over the days they were actually on sale.
- **Scout ranks by gross profit:** about EGP k per month across every store, net of VAT and of what the idea takes from items we already sell.
  - Cannibalisation share: 70% for a look-alike, 50% for a crowded category, 25% for one live item, 10% otherwise.
  - The card shows the range, the middle, the method and each source.
  - It adds the persona the idea is most for (a keyword match; never a category alone or a generic word), dated Zaki trends, and category complaints.
  - An idea with no category gets no gross-profit estimate and ranks last; nothing is invented.
- **Forecaster:**
  - Uses recent Zaki launches as comparables. When real sales exist, another launch's untested forecast is left out.
  - Adds total sales (the pilot as designed, and a month on all stores, net of VAT) and a materials list: recipe × units, with new ingredients marked.
- **Web research, on request:**
  - Scout (council and CEO) and the Forecaster (Launch Owner) can ask Claude to search the web.
  - Only cited sentences become findings, each with its link and date.
  - Each run is logged with its cost, including USD 0.01 per search.
  - Without Claude it says so and adds nothing.
- **Spot-check** now lists every agent that writes to the log: Scout, Formulator, Forecaster, Studio, Guardian, Setup, the Station copilot and the assistant.
- 201 tests passing (16 new), type check and `npm run build` clean.
- Checked in the browser: Idea Inbox ranking, gross profit, personas and complaints; the forecast's totals and materials; the research button without AI.
- **Not tested against the live Claude API:** there's no `ANTHROPIC_API_KEY` on this machine.
- **CEO decisions recorded** in `docs/agents.md` and `docs/build-plan.md`, for milestones 15 and 16:
  - Complaints misses are overridden by Quality or Ops Excellence up to 10%, the CEO beyond 10%, never over a food-safety veto.
  - Studio draws AI visuals with Claude (vector only; photos stay as shot briefs).
  - The Pilot Analyst recommends, the Experiment Lead verifies, and the council decides. CLAUDE.md needs no change for this.
- **Caveats to know:**
  - New cold drinks really sell about 0.2–0.5 units per store per day. Many "launches" are canned or size variants, so Scout's numbers for cold drinks are low and honest.
  - The trends include the season (summer vs autumn).
  - Persona shares cover app, delivery and QR orders only, not walk-ins.

## Milestone 12: the assistant thinks, with a cost cap (2026-12-03)

- "Ask the Launch Engine" sends open questions to Claude with adaptive thinking, at high effort. Claude works over a richer role-scoped picture: every launch's stage, tier, price, margin, next gate, Finance and capacity status and open flags; the viewer's "Waiting for you" list; and the launch in focus. It's told to lead with the answer, name the facts it used, and give the strongest point against any recommendation. "What's waiting for me?" and "Why is this blocked?" stay rule-based and free.
- **Cap:** USD 1 per employee per Cairo day, as a new CEO-owned rule on the Rules page (editable in steps of USD 0.05).
  - Spend is summed from the audit log, so there's no separate counter to drift or tamper with.
  - Each call's output allowance is sized so the worst case fits what's left, which means the cap can't be overshot.
  - At the cap, AI answers pause until midnight, Cairo time, and the rule-based answers keep working.
  - One AI answer runs at a time per person.
  - Server-side model fallback is off for these calls.
- **Cost:** worked out from each answer's token usage (thinking counts as output) and a list-price table (`lib/rules/aiCost.ts`).
  - Stored as `aiUsage` on the audit event, including refused or cut-off answers that were still billed.
  - The panel shows "AI today: USD x of USD y" and each answer's cost.
- 185 tests passing (10 new): cost and Cairo-day totals, worst-case sizing, the cap reached and paused, rule answers still working, another person unaffected, a failed answer still counted, one-at-a-time, and only the CEO changing the cap. Type check and `npm run build` clean.
- Checked in the browser: the Rules page shows the CEO's new rule, and the panel shows today's allowance. **Not yet tested against the live Claude API**: there's no `ANTHROPIC_API_KEY` on this machine, so the tests use a stand-in for Claude. Demo data restored afterwards.

## Plan: the agents' next level (2026-12-03)

- Docs only. `docs/agents.md` gains "Next level": the CEO's expected outcomes and guardrails for Scout, Formulator, Forecaster, Brief, Studio, Pilot Analyst, Guardian and the assistant. The other agents stay as they are.
- Highlights:
  - Scout ranks by gross-profit potential, from trends, online talk, Zaki sales, complaints and personas.
  - Forecaster adds materials.
  - Formulator uses existing SKUs first and writes the prep method.
  - Brief writes for personas and the Training pack becomes a full kit.
  - Studio covers every channel, with AI draft images.
  - The pilot pass mark is 85% of each target, with Finance (≤ 10%) and CEO (> 10%) overrides.
  - Guardian adds a first root-cause analysis and corrective actions.
  - The assistant uses Claude, capped at USD 1 per employee per day.
- The integrity rules are unchanged: agents recommend, people decide.
- Build plan gains milestones 12 to 16, built before milestone 11 (on hold).

## Milestone 10: "Waiting for you" (2026-12-03)

- New **Waiting for you** page (`/waiting`). It lists everything that needs the current "Viewing as" person, oldest first, and each item opens the exact card on the launch page or the idea in the Idea Inbox. The header shows the count.
- One set of rules in `lib/rules/waiting.ts`. An item shows only when the permission rule behind its button says this person can act, so integrity rules carry over automatically. Maker ≠ checker: the owner or proposer never sees a seat on their own launch, and an idea's submitter never gets its pick. Only Finance sees a Finance block. Quality's veto never reaches the CEO, because nobody can overrule it.
- Items covered:
  - team packs to approve, or to redraft when the record changed (that team);
  - changes asked on the owner's pack (Launch Owner);
  - gate seats to decide (that seat);
  - council vetoes and deadlocks (CEO);
  - Finance blocks (Finance) and Ops capacity blocks (Ops Excellence);
  - agent results to confirm after a spot-check drop (owning team);
  - Studio briefs (Marcom);
  - ideas for the monthly council pick (council seats and the CEO);
  - Setup change lists, once their week starts (IT);
  - open Guardian flags (its team);
  - close-out tasks after Stop or Kill;
  - the owner's own launches to get ready for, or submit to, the next gate.
- Each item has a stable key (e.g. `gate_seat:L-002:G1:round-1:quality`) so milestone 11 can notify once per item. Every item shows its source.
- The assistant's "What's waiting for me today?" now answers from the same rules, so it always matches the list. The old copy in `lib/agents/assistant.ts` is gone.
- 175 tests passing (13 new in `lib/rules/waiting.test.ts`; the assistant test now checks its answer against the list). Type check and `npm run build` clean.
- Checked in the browser for every role: each sees only its own items, the header count matches, and a click lands on the right card below the sticky header. Demo data restored afterwards.

## Plan: notifications (2026-12-02)

- Docs only. Build plan gains milestone 10 ("Waiting for you", an in-app list of every item needing the viewer's action, with the rules in `lib/rules/waiting.ts`) and milestone 11 (real logins, then Slack DMs with an Open button and a monthly Launch Council digest; approvals stay in the app). PRD and data model updated (WaitingItem, Notification, SlackLink).

## Fix: measurable standards can be added (2026-12-02)

- Gate 1 needs at least one measurable standard, but the launch page had no way to add one, so new launches (such as those picked from the Idea Inbox) couldn't reach Spec lock.
- The Measurable Standards card now has an add form (what is measured, target, ± tolerance, unit) and a Remove button. The Launch Owner edits them before Spec lock, like the rest of the record; Quality checks them at Gate 1 (maker ≠ checker). Each change is logged, bumps the record version and restarts a Gate 1 review in progress. A second standard for the same thing is refused. Rules in `lib/rules/standards.ts`.
- 162 tests passing (3 new). Type check clean. Checked in the browser: adding "Wrap weight 220 g ± 10" turned the Gate 1 check green; no sideways scroll at 375 px. Demo data restored afterwards.

## Milestone 9: Share (2026-12-02)

- README rewritten: status, run steps, optional Claude key, checks, a 12-step demo walkthrough by role, and how to host a shared demo. It also explains why a serverless host can't keep changes until the Supabase data layer lands.
- Hosting decision: the shared demo runs on an office machine on the Cilantro network until the Supabase data layer lands. The README has the steps and a new `npm run start:office` script, which serves the production build on port 3000 for the network. Tested on this machine through its network address. Other machines also need the firewall step, which wasn't tested from a second device.

## Milestone 8: Rollout agents (2026-12-02)

- **Setup agent (Level 2, act after approval):** prepares ERP, POS, app and Talabat changes as a change list. A named IT person approves it, then the agent applies it (simulated), and both steps are logged.
  - **Pilot:** POS and the app in the test stores only. Never a control store, and no Talabat before Scale. This replaces IT's manual "Publish" before Gate 2.
  - **Rollout:** one area a week. An area's list can't be approved before its week starts.
  - **Every apply:** refuses any store outside the approved list.
  - **Iterate:** clears the lists.
- **Guardian agent (Level 3, act and report):** once per on-menu day it checks the stores selling the product for complaint spikes, stock-out risk and audit misses against the standards. Each flag shows the store, evidence, standard and source, and is sent to the owning team. Only Quality, Ops Excellence or Supply Chain (by kind) close a flag, with a note. It never pulls a product.
- **Station copilot (Level 1):** new "Station" page, built for phones. Crew ask questions and get quoted lines from the approved Training pack. If the pack doesn't cover something, especially a food-safety question, it says so and sends them to the trainer. Every question is logged.
- **Sample data:** launches already on the menu before this milestone have no Setup lists and follow the one-area-a-week plan; the Guardian watches all their stores.
- 159 tests passing (15 new). Type check and build clean.
- **Checked in the browser:**
  - IT approves the pilot list, and Gate 2's set-up check passes.
  - IT approves area 1 after Scale; area 2 is refused before week 2.
  - Guardian flags show, and Quality closes one.
  - The copilot quotes build steps and shelf life, and declines "Does it have nuts?" and a temperature question the pack doesn't cover.
  - No sideways scroll at phone width.
  - The demo data was staged for the walk and restored afterwards.

## Milestone 7: Idea Inbox, early-stage agents and the assistant (2026-12-02)

- **Idea Inbox (`/ideas`):** anyone except the Admin submits an idea with its source, evidence, a rough price and what it might need. "New launch" is now "Submit an idea", and the old form redirects there. The inbox shows the quarter's budget left, free menu slots and the council month.
- **All launches come through the inbox:** the only way to create a launch is the council's pick. The data layer has no other create path, and `Launch.ideaId` is required. A pick needs a council seat or the CEO (the CEO alone for a provisional Tier 3), never the submitter. It also needs a Launch Owner as owner and a written reason, and is refused when the budget is used up. It records the budget left and free slots, creates the launch in Design with Gate 0 passed, and is logged on both. Closing the month's council carries unpicked ideas over.
- **Portfolio prompts:** raised once each when no Tier 3 bet has been picked this quarter, a menu slot is free, or a review decided FIX or KILL.
- **Scout agent:** a card per idea (why now, evidence with sources, provisional tier using the real tier rules, rough sales and margin ranges, case against with cannibalisation) and a ranking with reasons. It never picks. Logged as `agent:scout`.
- **Formulator and Forecaster (Design):** a draft recipe, cost and three price options, and a demand estimate from comparables with the method and range shown. Only the Launch Owner asks for them and applies them before Spec lock; the owner chooses the price. Finance, tiering and capacity re-check as usual.
- **Studio agent (Prepare):** image and video brief written from the approved Marcom pack. Only Marcom approves it, and it goes out of date if the Marcom pack changes.
- **Ask the Launch Engine:** a chat panel on every page. "Why is this launch blocked?" and "What's waiting for me today?" are answered from the records (labelled not AI, with sources). Other questions go to Claude, or show "AI not connected" when there's no key. Every question and answer is logged as `agent:assistant`; it never changes a record.
- **Data:** each sample launch gets a picked seed idea; Fresh-baked Cookies now starts in Design, since the pick is its bet decision. Four open sample ideas seed the inbox. Saved data is upgraded on load, logged once.
- 144 tests passing (19 new). Type check and build clean. Checked in the browser: submit, pick (Halloumi wrap → L-011 in Design), Formulator and Forecaster applied, assistant answers on a phone-width screen, no sideways scroll at 375 px. Demo data restored afterwards. The Studio card was covered by tests, not clicked through in the browser.

## Review fixes (2026-12-02)

An independent review of the Should-gaps and open-items commits found these, and each is fixed with a test:
- **Finance override and budget:** an override now covers only the checks that were failing when Finance granted it. If the budget runs out afterwards, the override lapses and Finance has to decide again (integrity rule 8). Overrides granted before the budget check existed never cover a budget block.
- **Budget spend:** a launch's spend is now recorded when it passes Gate 1, with its date, and logged as "Launch budget spent". Before, the system guessed spend from lock dates, so sample launches already on the menu counted as this quarter's spend. After an Iterate, capex isn't counted twice, but the new pilot's stock is. A new quarter re-checks open launches automatically.
- **Demo clocks:** only the Experiment Lead can fast-forward the 24-hour and 48-hour timers. The CEO decides deadlocks, so can't also skip the wait that creates one. The log keeps the original times. The same now applies to the pilot clock and the on-menu clock: the CEO sits at Gates 3 and 4 for Tier 3, so can't rush the day those decisions open.
- **Confirmations of lowered agents:** a confirmation now covers the agent's result as well as the record version. If Finance changes limits and the tier or Finance result moves, the confirmation lapses. A confirmation also re-checks gates that are waiting for the CEO.
- **Cairo dates:** "today", the store-notice count, quarters and spot-check months now follow the Cairo calendar, not UTC.
- Left as is: overwriting an approved pack while Gate 2 is in review keeps the gate waiting until that team approves again. It's the intended effect, and the gate recovers on its own.
- 125 tests passing. Type check and build clean.

## Open items closed (2026-12-02)

- **Tier 2 24-hour window:** if any seat still hasn't decided 24 hours after a Tier 2 council submission, the written round automatically becomes a council meeting. It's logged, the seats and the owner are told, and the 48-hour deadlock clock to the CEO starts. Gate 1 shows "Written approval due by …", and there's a logged demo button to let the 24 hours pass.
- **Launch budget:** the Finance agent now checks launch cost (capex plus pilot stock) against what's left of Finance's quarterly budget. Launches that passed Gate 1 this quarter count as spent. When a launch locks or Finance changes the budget, unlocked launches are checked again. Only Finance overrides a budget block, and the override lapses if the cost changes. The Rules page now says the Finance agent checks it.
- **Autonomy enforced:** once the spot-check lowers the Tiering, Finance, Ops capacity or Pilot Analyst agent below Level 3, the gate needs a person from the owning team to confirm that agent's result. New "Agent Results to Confirm" card on the launch page. Each confirmation is logged and lapses when the record changes.
- Tests: the spot-check test moved to the end of its file, because it lowers a random agent and spot-checks survive a reset. 120 tests passing (6 new). Type check and build clean. Checked in the browser on Kretze Pretzels: a lowered tiering agent blocks Gate 1 until Quality confirms, then submit, then the 24-hour window turns into a meeting. Also checked the budget line on Cheesecake Range, and there's no sideways scroll on a phone. Demo data restored afterwards.

## Spec alignment – Should tests (2026-12-02)

- **T32 objection → meeting:** any seat in a written council round can object with a reason. The gate shows "Council meeting called (30 minutes)" and the other seats and the owner are notified (logged).
- **T33 deadlock → CEO:** 48 hours after the objection with no decision, the gate goes to the CEO ("With the CEO"). The CEO approves (clears the council seats; Quality's sign-off still needed) or sends it back. A logged demo button lets the Experiment Lead or CEO pass the 48 hours.
- **T38 reminders:** the Pilot Analyst reminds the Launch Owner 3, 2 and 1 days before the pilot ends, once each, logged and shown on the readout.
- **T15:** re-running the Brief agent over an approved pack needs a confirm tick; the team's approval resets and the overwrite is logged.
- **Store notice:** Gate 2 needs 5 working days (Sunday to Thursday) after Gate 1, unless the Launch Owner marks it Urgent with a reason. New Store Notice card.
- **Taste and customer tests (W7, W8):** recorded by the Launch Owner in Design; Gate 1 needs a Good taste result and a customer score. Iterate clears both.
- **Control stores (W9):** the Pilot Analyst suggests matched control stores; "Use these control stores" applies them, logged.
- **Rules page** (replaces Limits): every rule with its owner; only the owner edits it, every change logged. Quality owns the complaints baseline used by the Scale rule; Supply Chain owns stock cover used in the rollout plan; IT owns the notice period.
- **Monthly spot-check page:** Finance and Quality mark sampled agent outputs Correct or Error. An error lowers that agent's autonomy level by one (shown, logged). Limiting what a lowered agent does on its own comes in milestone 8.
- Timed jobs (deadlock, reminders) run on each page load.
- 114 tests passing (17 new). Type check and production build clean. In the browser: objection → meeting → 48 hours → CEO approve → Quality approve on Kretze Pretzels; Store Notice; Rules page as Ops Excellence; spot-check as Finance; no sideways scroll on a phone.
- Still open: the Tier 2 24-hour written-approval window is not enforced; a lowered autonomy level is recorded but not yet enforced (milestone 8); the quarterly launch budget is not checked automatically.

## Spec alignment – Must tests (2026-12-02)

Checked against "Agentic Workflow Spec & Test Script" and closed the Must gaps:

- **T1 Find and bet:** new launches start in Find and bet; a bet decision (G0) commits them to Design. Tier 1 owner commits alone; Tier 2 the council; Tier 3 adds the CEO. Checks: idea written, target customer named.
- **T2/T7 Finance:** margin is now on the price without 14% VAT. Limits follow the spec (beverages 65%, 60–220 EGP; food 50%; snacks 45%). Premium Latte test case added (L-007).
- **T11 Ops capacity agent:** checks prep time (limit 90 s) and new equipment; blocks Spec lock; only Ops Excellence can override, and the override lapses if prep or equipment changes.
- **T14:** each team can edit its own pack draft; the edit is logged.
- **T17:** a "Stop rule hit" status on the readout; Ops Excellence confirms the early stop with a reason.
- **T19:** the Scale rule is computed by code from five conditions (units ≥ 95% of target, attachment, test beats control, margin floor, complaints ≤ baseline). The memo adds Risks and the conditions.
- **T26:** every audit entry stores the actor's role. The log is append-only, also across demo resets.
- **T28:** Admin role and Users page. The Admin assigns roles and is refused on launch data in the data layer.
- **T30:** IT publishes the product (POS, app, Talabat) before Go-live; stores are notified at Go-live, Scale, Stop and Kill.
- **T34:** Stop or Kill creates close-out tasks for IT (1 day) and Supply Chain (3 days).
- **T35:** Iterate keeps the pilot targets, control stores and stop rule locked; only the CEO can change them, with a reason.
- **T36:** Gate 3 Tier 1 is Ops Excellence only; Gate 4 is the council (+ CEO for Tier 3). Finance is not a seat. A FIX is re-checked 30 days later.
- Sample data updated (cookie in Find and bet with a new oven, Cheesecake as food, muffin fixed at Day 30 and 60). Reset demo data to load it.
- 97 tests passing (20 new). Type check and production build clean. Checked the bet decision, Premium Latte blocks and the Users page in the browser.
- **Still open (Should tests):** objection → meeting (T32), 48-hour deadlock escalation (T33), reminders (T38), the 5-working-day notice before Go-live, taste and customer test steps, control-store suggestions, a Quality rules page and the spot-check.

## Milestone 6 – Day-90 keep/fix/kill (2026-12-02)

- Portfolio agent (`lib/rules/portfolio.ts`): at Day 30 and Day 90 after rollout it scores a product on the menu (sales vs forecast, attachment, repeat buyers, complaints, margin, net range growth after cannibalisation) and proposes KEEP, FIX or KILL with the case against. Every measure shows its source ("POS – simulated sample data", later Zaki certified metrics).
- Gate 4 is live: the Launch Owner proposes keep/fix/kill (may differ from the agent, with a reason); Ops Excellence, Finance and the CEO decide. KILL → "Taken off the menu"; KEEP or FIX at Day 30 reopens Gate 4 for Day 90; FIX at Day 90 schedules another review 30 days later. Each decision is stored with the agent's proposal and logged.
- One in, one out: the quarter has 3 menu slots. A Scale at Gate 3 is refused while they are all used; killing a product frees one.
- Portfolio page: "New items on the menu X of 3 slots" with a warning when full, and "Day N on the menu · agent proposes KILL" on live products.
- Launch page: new Keep, Fix or Kill card (measures table, proposal, case against, past reviews, logged demo clock for the Experiment Lead or CEO).
- Sample data: Cardamom Latte (Day 33, proposes KEEP) and Date and Walnut Muffin (Day 96, proposes KILL). Reset demo data to load them.
- 14 new tests (77 total). Type check and production build clean. Walked the muffin through Gate 4 to KILL in the browser; the slot count dropped from 2 to 1 of 3.

## Milestone 5 – Pilot readout and Gate 3 memo (2026-12-02)

- Pilot Readout agent (`lib/rules/pilot.ts`): daily test-vs-control data, simulated deterministically per launch and labelled "POS – simulated sample data". Measures units per store per day, attachment rate, uplift vs control (net growth across the whole category range, so cannibalisation counts) and complaints per 1,000 units.
- Results are judged against the thresholds locked at Gate 1. The stop rule written in words at Gate 1 is read and checked day by day (e.g. "Complaints above 5 per 1,000 units for 3 days in a row"); if the agent can't read a rule, it says so.
- Recommendation rule: SCALE only if every bar is met; STOP if the stop rule fired or a bar is missed by more than half; otherwise ITERATE.
- Decision memo (`lib/agents/readout.ts`): result vs locked thresholds, recommendation, **the case against** (always present), a rollout and stock plan (areas 1 → 5) or what to change, and data sources. Claude writes it when a key is set; the memo is rejected and the template used if Claude drops the case against or changes the recommendation. Logged as `agent:readout`.
- Gate 3 checks: pilot running, at least day 7 (early call) or complete, and a current memo with the case against. The Launch Owner may propose against the agent's recommendation, with a reason; the council decides. Stop → stopped, Scale → rollout, Iterate → back to Design (memo and packs cleared).
- Pilot Readout card: threshold tiles with Met/Missed, stop-rule status, two charts (units per store vs target; range sales test vs control), each with a table view. A logged demo control lets the Experiment Lead or CEO move the pilot clock forward.
- Shared Claude helper (`lib/agents/claude.ts`) used by the Brief and Readout agents.
- 10 new tests (63 total). Type check and production build clean. Walked Spice White Mocha through readout, memo and Gate 3 to Rollout in the browser; the Stop path is covered by data-layer tests.
- Not yet: Day-30/90 keep/fix/kill (milestone 6).

## Milestone 4 – Brief agent and team packs (2026-12-02)

- Brief agent (`lib/agents/brief.ts`): after Spec lock, drafts one pack per team from the locked record: Marcom (story, English and Arabic menu copy, image brief), Training (build steps, standards, crew script), IT and ERP (coding sheet, which stores to turn on), Quality (inspection checklist, new suppliers to audit), Supply Chain (first pilot order = recipe × forecast × pilot stores × days + 10%).
- With `ANTHROPIC_API_KEY` set, Claude writes each pack (model from `ANTHROPIC_MODEL`, default `claude-opus-5-5`, with server-side refusal fallback). Without a key, or on any error, the agent uses a labelled template draft. The key stays on the server. See `.env.example`.
- Pack rules (`lib/rules/packs.ts`): only a Launch Owner asks for packs; only that team approves its own pack (the agent and the owner never do); asking for changes needs a note, which goes to the agent for the next draft; a record change makes packs out of date.
- Gate 2 check "Team packs approved": Go-live can't be submitted until all 5 are approved against the current record.
- Team Packs card on the launch page: progress, "AI draft" tag on every pack, approve / ask for changes / redraft. Every draft and decision is logged (`agent:brief` for drafts).
- 10 new tests (53 total). Type check and production build clean. Walked Kretze Pretzels through Gate 1, packs (including a changes round) and Gate 2 to a live pilot in the browser.
- Not yet: pilot readout and Scale memo (milestone 5), Day-30/90 review (milestone 6).

## Milestone 3 – Gates, council, vetoes, threshold lock (2026-12-02)

- Gate engine (`lib/rules/gates.ts`): seats per gate and tier, automatic checks, rounds, approve/veto in writing.
- Gate 1 checks: recipe costed, standards set, Finance agent pass/override, forecast, complete pilot design. Gate 2 checks: spec locked, no overlapping pilot, pilot cap per area. Gate 3: pilot running plus the Launch Owner's written Scale/Iterate/Stop proposal.
- Maker ≠ checker: the Launch Owner and the submitter can never approve; only seated roles decide, once per round.
- Vetoes: Quality's is absolute, the CEO's is final, Ops Excellence and Marcom vetoes escalate to the CEO, who can overrule with a reason.
- Gate 1 pass locks the record and pilot targets; data layer refuses edits after lock. Only the CEO can change locked pilot targets, with a logged reason.
- A record change while Gate 1 is open restarts the review.
- Pilot design card (test and control stores, thresholds, stop rule, duration), gates panel with tracker, portfolio "Next gate" line, error page for refused actions.
- Sample data: Kretze Pretzels and Fresh-baked Cookies now have pilot designs; Spice White Mocha starts with Gates 1 and 2 passed.
- 21 new tests (43 total), including data-layer tests that bypass the UI. Type check and production build clean.
- Not yet: team packs at Gate 2 (milestone 4), pilot readout and memo at Gate 3 (milestone 5), Gate 4 (milestone 6).

## Milestone 2 – Finance agent (2026-12-02)

- Finance agent (`lib/agents/finance.ts`): checks recipe costed, gross margin vs category minimum, price within band. PASS or BLOCK, with the numbers. Runs on every change and logs as `agent:finance` when its result changes.
- Override: only a Finance person, with a written reason (10+ characters), enforced in the server action. Logged with the reason.
- An override covers one specific block: if the price or margin changes, it lapses automatically and the agent re-decides (logged).
- Finance Limits page: Finance edits minimum margin and price band per category; every launch in that category is re-tiered and re-checked. Others see it read-only.
- Portfolio: Finance status chip on every launch and a "Finance blocks" count.
- Existing local data is upgraded automatically (checks run once on first load).
- 9 new tests (22 total). Type check and production build clean.

## Milestone 1 – Scaffold, Launch Record, tiering (2026-12-02)

- Next.js 15 + TypeScript + Tailwind 4 app with Cilantro design tokens.
- Portfolio view: 60/30/10 risk mix vs target with warnings, launch cards (tier, category, stage, margin, owner).
- Launch Record: product basics, ingredients (new/existing, new supplier), equipment, scope flags, standards, cost and margin.
- Tiering agent (`lib/rules/tier.ts`): tier computed on every save, with reasons; tier changes logged as `agent:tiering`.
- Audit log: every edit logged with actor, record version and details; reset demo data button.
- "Viewing as" role switcher; only a Launch Owner can edit an unlocked record (enforced in server actions).
- Data in `data/db.json` (local, git-ignored), seeded from `seed/launches.json`.
- 13 unit tests (tiering, cost, mix, permissions). Type check and production build clean.
- Not yet: Finance agent (milestone 2), gates and council (milestone 3).
