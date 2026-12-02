# Changelog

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
