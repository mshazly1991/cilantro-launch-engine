# Agents

All agents run server-side, read from the Launch Record, write **drafts or checks** back to it, and log every action to the audit log with actor `agent:<name>`.

## MVP agents

### Tiering agent (rule-based) – Level 3, act and report
- **Input:** Launch Record ingredients, equipment, category, partner, capex, price, category price band.
- **Output:** tier (1/2/3) + the reasons ("new ingredient: matcha powder").
- **Runs:** on every record save. Tier changes are logged.
- **Never:** lets a person set the tier manually.

### Finance agent (rule-based) – checker with automatic block
- **Input:** BOM cost, proposed price, category margin band and price band (set by Finance), launch budget remaining.
- **Checks:** gross margin % ≥ band minimum; price within band; launch cost (capex + pilot stock) within what is left of the quarter's budget.
- **Output:** PASS or BLOCK with the reasons and numbers (EGP).
- **Override:** only a user with role Finance, with a written reason; logged.
- **Never:** sets the final price.

### Ops capacity agent (rule-based) – checker with automatic block
- **Input:** extra prep time at the station (seconds) and the equipment list.
- **Checks:** prep time given and ≤ the quarter limit (90 s); no new equipment.
- **Output:** PASS or BLOCK with the reasons. A block stops Spec lock.
- **Override:** only Ops Excellence, with a written reason; logged. It lapses if prep time or equipment changes.

### Brief agent (LLM) – Level 1, draft
- **Input:** the locked Launch Record.
- **Output:** five team packs, each marked "AI draft":
  - **Marcom** – product description, menu-board and app copy (EN + AR), image brief, key message
  - **Training** – build steps from standards, 60-second training script, selling script per station
  - **IT/ERP** – coding sheet: item name, variants, price, category, POS/app/Talabat fields
  - **Quality** – inspection checklist built from the measurable standards
  - **Supply** – first pilot order sized from forecast and pilot stores
- **Approval:** each pack approved by its own team; the agent never approves.
- **Fallback:** without an API key, returns a template pack filled from record fields, labelled "Template draft – AI not connected".

### Pilot Readout agent – Level 3 for daily readout, Level 1 for the memo
- **Input:** daily sales for test and control stores (simulated in MVP), complaints, audit scores, locked thresholds.
- **Daily readout:** uplift vs control, attachment rate, progress vs target, stop-rule status.
- **Status:** On track, At risk, or Stop rule hit. On Stop rule hit, Ops Excellence confirms the early stop.
- **Reminders:** tells the Launch Owner 3, 2 and 1 days before the pilot ends (logged as `agent:readout`).
- **Control stores (Level 1, suggest only):** matched controls for the chosen test stores; a person applies them.
- **Recommendation (computed by code, not the LLM):** SCALE only when units ≥ 95% of target, attachment ≥ target, test beats control, margin ≥ the Finance floor and complaints ≤ baseline; STOP if the stop rule fired; otherwise ITERATE.
- **Scale memo (LLM):** result vs locked thresholds, the five conditions, recommendation, **the strongest case against**, risks, rollout and stock plan (60 days' cover), data sources.
- **Never:** decides. The council decides at G3.

### Portfolio agent (rule-based, MVP-light) – Level 1
- At Day 30 / Day 90: scores product vs targets; flags KEEP / FIX / KILL proposal; applies one-in-one-out warning.
- As built (`lib/rules/portfolio.ts`): six measures, each pass / watch / fail with its source: sales vs forecast (fail under 70%), attachment, repeat buyers (fail under 15%), complaints per 1,000 (fail over 5), gross margin vs the Finance minimum, and net range growth after cannibalisation (fail below 0).
- KILL if sales fail and either net growth or repeat fails, or 3+ measures fail. FIX on any fail or 2+ on watch. Otherwise KEEP. Always lists the case against.
- **Never:** decides. The council (Ops Excellence, Marcom, Quality; plus the CEO for Tier 3) decides at G4.

### Autonomy after the spot-check
- An error found in the monthly spot-check lowers the agent one level. When the Tiering, Finance, Ops capacity or Pilot Analyst agent is below Level 3, its result on a launch counts at the gate only after a person confirms it: Quality (tier), Finance (Finance check), Ops Excellence (capacity), the Experiment Lead (readout). Each confirmation is logged and lapses when the record version (or pilot day) changes.

## Next agents (milestones 7 and 8)

Same rules as the MVP agents: Level 1 (draft) unless noted, every action in the audit log as `agent:<name>`, output tagged "AI draft", every number shows its source, and no agent approves its own work or decides go-live, scale or kill. Each runs on sample data now and has a data adapter so it can switch to the real system later without UI changes.

### Scout agent (Find stage, works from the Idea Inbox) – Level 1, draft only · milestone 7
- **Input:** the ideas in the Idea Inbox (submitted by anyone, or raised as portfolio prompts; see `docs/workflow-and-gates.md`, Stage 1), and sample sales trends by category ("POS – sample data", later "Zaki certified metric").
- **Output:** one card per idea, tagged "AI draft":
  - the idea and why now;
  - the evidence, each item with its source;
  - a provisional tier (the Tiering agent sets the real tier once the record exists);
  - a rough sales range and margin range;
  - the case against, including cannibalisation risk.
- **Ranks** the cards, with the reasons behind each rank.
- **Never:** picks the bets. The monthly Launch Council does.
- **As built (`lib/agents/scout.ts`):** numbers are rule-based on sample data: category trend, typical units for a new item in the category, margins of similar items (else the Finance minimum), and cannibalisation from live items and similar names in the same category. The provisional tier runs the real tier rules on what the submitter said it needs. The score adds demand signal and free slots and subtracts overlap and risk; each rank shows its reasons. Cards refresh with the timers; new cards and a changed ranking are logged as `agent:scout`. With an API key, Claude rewrites only the "why now" wording (numbers unchanged, logged).

### Formulator agent (Design stage) – Level 1 · milestone 7
- **Input:** the idea, existing ingredients and equipment, category limits.
- **Output:** draft spec, BOM, cost per unit and 3 price options with the margin of each. The Launch Owner edits and saves; the tiering and Finance agents then check the record as usual.
- **Never:** sets the final price.
- **As built (`lib/agents/formulator.ts`, rule-based):** starts from the category's base recipe, reuses ingredients we already buy when the product name matches one, and marks other flavours as new ("to source", estimated cost). Price options target the Finance minimum margin +3, +8 and +13 points, rounded up to 5 EGP and kept inside the price band (stepping up from the band floor so the three stay distinct). Only the Launch Owner, in Design before Spec lock, asks for it and applies it; applying it chooses one option or keeps today's price, and is logged as the owner's change.

### Forecaster agent (Design stage) – Level 1 · milestone 7
- **Input:** sales of comparable products (sample data, later Zaki).
- **Output:** units per store per day, with the method shown: which comparables, which adjustments, and a range.
- **Never:** changes a forecast after Spec lock.
- **As built (`lib/agents/forecaster.ts`):** the median of same-category products (actual units if on the menu or in a running pilot, else their own forecast), adjusted for price against the comparables (elasticity −0.5, capped at ±15%) and half the category trend; range ±25%. The Launch Owner applies it (logged); the locked record refuses it after Spec lock.

### Studio agent (Prepare stage) – Level 1 · milestone 7
- **Input:** the locked record and the approved Marcom pack.
- **Output:** image and video briefs (shot list, framing, copy overlay). Making the images needs an image tool later.
- **Never:** publishes anything customer-facing; Marcom approves.
- **As built (`lib/agents/studio.ts`, `lib/rules/studio.ts`):** Marcom or the Launch Owner asks for it in Prepare or Pilot, once the Marcom pack is approved for the current record. Hero image, shot list, framing and formats, copy overlay (from the pack's key message), a 15-second video and checks. Claude writes it when connected, else a labelled template. Only Marcom approves or sends it back; a newer Marcom pack makes it out of date.

### Launch Engine assistant ("Ask the Launch Engine", every page) – Level 1, read and explain · milestone 7
- **Input:** the Launch Records, gates and the audit log, limited to what the current "Viewing as" role can see.
- **Output:** plain-language answers to questions such as: why is this launch blocked, what's waiting for me today, which pilots are running in an area, what changed this week, what does this gate still need. Every answer shows its sources (which records, gates or log entries). It can point to the right button, and can draft text such as a veto reason or a change note, which the person edits and submits themselves.
- **Logged:** every question and answer goes in the audit log as `agent:assistant`.
- **Runs:** on the server only, so the API key never reaches the browser. Without `ANTHROPIC_API_KEY` the panel shows "AI not connected" instead of guessing.
- **Never:** approves, vetoes, overrides, edits a record or moves a gate, and never answers beyond the viewer's role.
- **As built (`lib/agents/assistant.ts`):** a floating panel on every page. "Why is this launch blocked?" (a launch number, name, or the page you're on) and "What's waiting for me today?" are always answered from the records by rules, labelled "From the records · not AI", with sources: gate checks, pending seats, agent blocks, packs and briefs to approve, the owner's next gate, and ideas the viewer can pick. Any other question goes to Claude with a role-scoped summary when a key is set, else "AI not connected".

### Setup agent (Prepare and Rollout) – Level 2, act after approval · milestone 8
- **Input:** the approved IT/ERP pack and the rollout plan.
- **Output:** ERP, app and Talabat configuration, prepared as a change list. It applies the change only after a named person approves it, and logs both. Simulated until there is system access.
- **Never:** applies a change without that approval, or turns an item on outside the approved stores and dates.
- **As built (`lib/agents/setup.ts`, `lib/rules/setup.ts`):** IT or the Launch Owner asks for the next list; only IT approves or rejects (with a reason). Pilot list (Prepare, once the IT pack is approved for this version): create the ERP item, then POS and the Cilantro app in the test stores only. It never reaches a control store and leaves Talabat for Scale. Applying it marks the product set up for Gate 2; this replaces IT's old manual "Publish". Rollout: one list per area, areas 1 → 5, on POS, the app and Talabat. Area k's list can't be approved before on-menu day (k−1)×7. Every apply re-checks that no change reaches a store outside the approved list. Prepared, approved and applied are each logged (`agent:setup` and the IT person), and stores are told. Simulated: there is no live system access yet.

### Guardian agent (Rollout and Sustain) – Level 3, act and report · milestone 8
- **Input:** complaints, stock levels and store audit results (sample data now; photo and complaint feeds later).
- **Output:** flags against the measurable standards: complaint spikes, stock-outs, audit misses, with the store and the evidence.
- **Never:** signs off food safety or pulls a product. Quality and Ops decide.
- **As built (`lib/agents/guardian.ts`, `lib/rules/guardian.ts`):** runs with the timers once per on-menu day, over the stores where the product is on (pilot stores plus the areas Setup has applied). It checks three things:
  - Complaints over the last 30 days at 1.5× the Quality baseline or more (whole complaints, so the rate matches the count).
  - Under 2 days of stock cover.
  - A weekly store audit with a measured standard outside its tolerance from the locked record.
  
  Each flag shows the store, the evidence, the standard and the source ("… – sample data"). It is logged as `agent:guardian` and sent to the owning team. There is only one open flag per store and kind. Quality closes complaint and audit flags, or Ops Excellence; Supply Chain closes stock flags. Closing needs a note of what was done, and it's logged. The Launch Owner and the CEO can't close flags.

### Station copilot (Rollout) – Level 1 · milestone 8
- **Input:** the approved Training pack only.
- **Output:** answers crew questions at the station, quoting the pack. If the pack doesn't cover it, it says so and points to the trainer.
- **Never:** invents a step, a standard or a food-safety answer.
- **As built (`lib/agents/copilot.ts`, `/station`):** a phone-first page per product in stores (pilot, rollout, sustain) with an approved Training pack for the current version. It's open to everyone except the Admin. Rule-based retrieval matches the crew's words to pack lines and quotes them with their section; "how do I make it" returns the build steps in order.
  - **Not covered:** if nothing matches, it says the pack doesn't cover it and to ask the trainer.
  - **Food-safety questions:** questions about allergens, nuts, dropped food and the like are answered only if a pack line says it in so many words. Otherwise it says stop and ask before serving.
  - **With Claude:** with an API key, Claude may word the answer, but only lines it quotes word for word from the pack are kept. With none, or a food-safety answer not in the pack, the rule-based answer is used.
  - **Logged:** every question is logged as `agent:copilot`.

## Next level (agreed with the CEO on 2026-12-03; milestones 12 to 16)

The targets below replace the "as built" behaviour as each milestone lands. The integrity rules in CLAUDE.md still apply in full:
- agents draft, check and recommend;
- people make the calls on food safety, price, anything customer-facing, go-live, scale and kill;
- every number shows its source;
- every recommendation shows the case against;
- everything is logged.

Unchanged for now: Tiering, Finance, Ops capacity, Setup, Station copilot and Portfolio.

**Shared groundwork:**
- **Real data adapters:**
  - Sales come from **Zaki** (certified metrics, labelled "Zaki certified metric").
  - Personas come from the **Cilantro Customer Personas 2026** artifact, plus the Customer Insight Pack and the Persona Mapping & Pilot Plan.
  - Complaints come from the **Food Safety Complaints Tracker** and the Review Pulse.
  - Each adapter falls back to the sample data, clearly labelled, when its source isn't connected, so the demo always works.
  - The app server needs its own read access to Zaki and to the artifacts; IT sets this up once.
- **Web research:** Claude's server-side web search, with every finding cited (URL and date). Social platforms (Google, Meta, TikTok) are read through public web results; there is no direct platform access.
- **Spot-check coverage:** every agent that produces output is in the monthly spot-check, not just six of them.

### 1. Scout – Level 1 · milestone 13
- **Outcome:** new product ideas with the highest potential to **increase gross profit (EGP)**, ranked by that potential.
- **Works from:**
  - global and Egyptian food and coffee trends;
  - the most talked-about products relevant to us online (Google, Meta, TikTok and others);
  - our own sales (Zaki);
  - our own complaints;
  - our personas;
  - the Idea Inbox.
- **Each card shows:**
  - the gross-profit estimate as a range, with the method, after cannibalisation;
  - which persona the idea is for;
  - the evidence, each item with its source and date;
  - the case against.
- **Never:** picks. The monthly council picks. It never presents a trend claim without a source.

### 3. Formulator – Level 1 · milestone 14
- **Outcome:** the recipe that best fits the consumer (the target persona).
- **Guardrails:**
  - Use ingredients (SKUs) and equipment we already have wherever possible. Every new item is flagged and counts toward the tier.
  - Optimise for impact and ease of implementation, and show both scores.
  - Keep cost per unit within Finance's limits for the category.
  - Research recipes online and cite them.
  - Write the step-by-step preparation method, which feeds the standards and the Training pack.
- **Never:** sets the final price, or changes the record without the Launch Owner applying it.
- **As built (milestone 14; `lib/agents/formulator.ts`, `components/FormulatorPanel.tsx`):**
  - **Ingredients:** the SKUs we stock come from `data/sources/skus.json` (Zaki finance recipes and supply-chain prices, git-ignored), with their real cost and the median portion our recipes in the category use. Without the file, it uses the sample ingredient list, labelled.
  - **Up to three recipes:**
    - "Ready now" uses only ingredients we stock. It's offered only when it still delivers at least half the flavours in the name.
    - "Full flavour" includes every flavour, with new ingredients marked "to source".
    - "Signature" is Full flavour plus a visible finish we stock, such as whipped cream.
  - **Scores, with the reasons shown:**
    - Impact: flavours delivered (50), built for the idea's persona (20), margin headroom at the Standard price (20), a visible finish (10).
    - Ease: starts at 100, then −25 per new ingredient, −10 per new supplier, −30 per new piece of equipment, and −1 for every 4 extra seconds at the station.
  - **Finance's cost limit:** the top of the price band less VAT, at the minimum margin. An option over it is never recommended while another is inside.
  - **Recommendation:** the best impact plus ease, always with the case against (the runner-up's advantages, new items, a missing persona, sample costs).
  - **Prep method:** a step-by-step method from the recipe. It's a template: Quality sets the standards and any food-safety temperatures.
  - **Applying:** the owner applies any recipe with one of its three prices (or keeps today's). The method goes on the Spec (`prepMethod`) for the standards and the Training pack. The log notes when the owner chose a recipe other than the recommended one.
  - **Research:** the owner can ask for cited recipe research on the web (Claude web search; costed and logged). Without Claude it says so.

### 4. Forecaster – Level 1 · milestone 13
- **Outcome:** a forecast of total sales (units and EGP, per store per day and in total) and of **materials**: units × recipe, giving the quantity of each ingredient for the pilot and for rollout.
- **Guardrails:**
  - Use our own data (Zaki, comparable launches).
  - Use external data from others who launched similar products, cited.
  - Show the method and a range.
- **Never:** changes a forecast after Spec lock.

### 7. Brief – Level 1 · milestone 15
- **Outcome:** detailed team packs written for the **target personas**: who we're targeting, why, and what they care about.
- **The Training pack becomes a full training kit:**
  - the detailed preparation method;
  - a how-to-prepare video (a script and shot list now, AI video when possible);
  - why we're launching this product;
  - a selling script;
  - when and how to upsell it.
- **Never:** approves. Each team approves its own pack.

### 8. Studio – Level 1 · milestone 15
- **Outcome:** content for every channel:
  - Meta, TikTok, internal channels, app visuals and Talabat visuals;
  - beauty shots, ad shots, digital and menu-board shots;
  - copy, captions and the tagline.
- **AI images when possible, with Claude (CEO, 2026-12-03):** Claude draws vector visuals (SVG) in Cilantro colours and type: menu-board and digital-board layouts, social and app/Talabat tiles, story frames. Claude can't make photographs, so beauty and ad shots stay as shot briefs for a photographer (or a photo-generation service added later).
- **Guardrails:** stick to the Cilantro design system (colours, type, tone).
- **Never:** publishes. Everything customer-facing needs Marcom's approval (integrity rule 3). AI images are tagged "AI draft".

### 10. Pilot Analyst – Level 3 daily, Level 1 memo · milestone 16
- **New pass mark:** each locked pilot target counts as met at **85%** of its value (units and attachment ≥ 85% of target), replacing today's 95% for units. It's a Rules-page value.
- **Margin and complaints:** still strict pass/fail. A miss can be accepted by override, each with a written reason and logged:
  - **Margin:** Finance up to 10% below the line, the CEO beyond 10%.
  - **Complaints (CEO, 2026-12-03):** Quality or Ops Excellence up to 10% above the line, the CEO beyond 10%. It never touches a Quality food-safety veto, which no one overrules (integrity rule 9).
- **Outcome:** a clear recommendation (Scale, Iterate or Stop) with the case against.
- **Recommends; a person verifies (CEO, 2026-12-03):** the Experiment Lead verifies the recommendation (numbers, pass marks, case against) before it goes to the council, and the verification is logged. The council still decides at Gate 3. This matches CLAUDE.md as it stands (integrity rules 1, 3 and 4), so no change to it is needed.

### 11. Guardian – Level 3 for flags, Level 1 for analysis · milestone 16
- **Outcome:** for each complaint flag:
  - a notification to the owning team ("Waiting for you" now, Slack after milestone 11);
  - an analysis (pattern by store, time and channel);
  - a first **root-cause analysis**;
  - suggested **corrective actions**.
- **Never:** pulls a product, signs off food safety, or carries out a corrective action. Quality or Ops decide and close the flag.

### 14. Ask the Launch Engine – Level 1 · milestone 12
- **Outcome:** connects to Claude and thinks questions through (adaptive thinking), over the role-scoped records, with sources.
- **Cost cap:** no more than **USD 1 per employee per day** (Cairo day) on the assistant. Cost is worked out from each answer's token usage and a price table in config. At the cap it stops answering with AI until the next day and says so; the rule-based answers keep working.
- **Logged:** every answer's cost goes in the audit log.
- **Never:** approves, edits or moves anything.
- **As built (milestone 12; `lib/rules/aiCost.ts`, `lib/agents/assistant.ts`):**
  - **How it answers:** questions other than the two rule-based ones go to Claude (`ANTHROPIC_MODEL`, default Claude Opus 5.5) with adaptive thinking at high effort. It works over a role-scoped summary of every launch (stage, tier, price, margin, next gate, Finance and capacity status, open flags), the viewer's own "Waiting for you" list, and the launch in focus. The prompt asks for the answer first, the facts used, and the strongest point against any recommendation.
  - **The cap:** a CEO-owned rule on the Rules page ("Assistant AI spend per employee per day", default USD 1). Spend is summed from the audit log by Cairo date. Before each call, the output allowance (thinking included, at most 12,000 tokens) is sized so even the worst case fits what is left. When less than 2,000 tokens fit, it doesn't call and says AI answers resume at midnight, Cairo time. Server-side model fallback is off for these calls, so a pricier model can't break the sizing. One AI answer runs at a time per person.
  - **Prices:** list prices per model in `PRICES`; an unknown model is priced as the most expensive.
  - **Logged:** every audit event for a Claude call carries `aiUsage` (who, model, tokens, USD), including refused or cut-off answers that were still billed.
  - **The panel:** shows "AI today: USD x of USD y" and each answer's cost.

### Decided (CEO, 2026-12-03)
- **Complaints override:** Quality or Ops Excellence up to 10%, the CEO beyond; never over a food-safety veto.
- **Image service:** Claude, for vector visuals; photographs stay as shot briefs.
- **Pilot Analyst:** recommends; the Experiment Lead verifies; the council decides.
