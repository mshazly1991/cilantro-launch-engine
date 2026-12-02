# PRD – Cilantro Launch Engine

## Problem

Launching a new product takes ~73 days from idea to all stores and passes through 13 teams. Key bottlenecks:

1. **Handoffs and rewrites** – about 6 separate briefs (R&D, Marcom, Growth, Training, coding, supply); IT re-types every product from email, Excel and WhatsApp.
2. **Gates are checklists, not evidence** – the Menu Team approves its own gates; most pilots have no written pass threshold.
3. **Slow, unstandardised customer checks** – 3–7 days, no agreed criteria.
4. **Product specs never reach store checks** – size, temperature and build vary by store (e.g. Sriracha size complaints, Spanish Latte variation).
5. **Pilots read by hand** – 3 days to evaluate; pilots overlap in the same stores.
6. **Food supply sets the pace** – 2 weeks for food stock.
7. **No keep-or-kill decision after launch** – nobody owns Day 30 / Day 90 results.

## Vision

An always-on launch system: one live Launch Record per product, a crew of AI agents that draft and check, and a small number of accountable human decisions. Faster launches **with** integrity.

Targets: ~73 days → ~35 days to all stores for new products; ~7 days to pilot for variations. ~6 briefs → 1 record. ~25–30 handoffs → 0 (everyone works from the record).

## Users and roles (MVP simulates them with a "Viewing as" switcher)

| Role | Does in the app |
|---|---|
| Launch Owner (Menu Team) | Owns the launches the council assigns; proposes at gates; never approves alone. Like anyone, submits ideas to the Idea Inbox (from milestone 7, every launch starts as a council pick from the inbox) |
| Ops Excellence | Council seat; veto on store capacity/complexity; confirms go-live capacity |
| Marcom | Council seat; veto on brand; approves Marcom pack |
| Quality | Council seat; **absolute food-safety veto**; signs food safety and shelf life |
| Finance (person) | Sets margin/price limits; only one who can override a Finance agent block |
| Supply Chain, Training, IT/ERP | Approve their own team pack |
| Experiment Lead | Designs pilot (test/control stores, thresholds, stop rule) |
| Portfolio Owner (CEO) | Exceptions, deadlocks, Tier 3 bets, threshold-change overrides |

## MVP scope (course demo)

1. **Portfolio view** – all launches with stage, tier, status; 60/30/10 mix vs target.
2. **Launch Record** – spec, ingredients, equipment, BOM cost, price, measurable standards, forecast, pilot design. Tier computed automatically.
3. **Finance agent** – checks margin and price band; blocks if outside; Finance-person override only.
4. **Gates + council** – 4 gates, seats, vetoes, written approvals, maker≠checker, audit log.
5. **Brief agent** – generates team packs (Marcom, Training, IT/ERP setup, Quality checklist, Supply order) from the record; each team approves its own.
6. **Pilot readout** – simulated daily sales vs control stores; Scale memo with recommendation **and** the case against.
7. **Day-90 keep/fix/kill** flag on the portfolio view.

## Out of scope (later)

Real login/SSO, Supabase, Zaki/Odoo/Talabat integrations, real photo and complaint feeds, deployment hardening.

The seven next agents (Scout, Formulator, Forecaster, Studio, Setup, Guardian, Station copilot) are planned as milestones 7 and 8, on sample data first. See `docs/build-plan.md` and `docs/agents.md`.

## Success for the demo

A viewer can take one Tier 1 and one Tier 2 launch from record → Spec lock → packs → Go-live → pilot readout → Scale decision, see a Finance block and a Quality veto in action, and see the audit log of every step.
