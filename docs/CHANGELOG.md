# Changelog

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
