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
- **Checks:** gross margin % ≥ band minimum; price within band; pilot cost within budget.
- **Output:** PASS or BLOCK with the reasons and numbers (EGP).
- **Override:** only a user with role Finance, with a written reason; logged.
- **Never:** sets the final price.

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
- **Scale memo (LLM):** result vs locked thresholds, recommendation (SCALE / ITERATE / STOP), **the strongest case against**, rollout and stock plan, data sources.
- **Never:** decides. The council decides at G3.

### Portfolio agent (rule-based, MVP-light) – Level 1
- At Day 30 / Day 90: scores product vs targets; flags KEEP / FIX / KILL proposal; applies one-in-one-out warning.

## Later agents

Scout (opportunity ranking), Formulator (spec/BOM drafting), Forecaster, Studio (images, videos), Setup (ERP/app config, Level 2), Guardian (photo checks, complaints, stock-outs), Station copilot.
