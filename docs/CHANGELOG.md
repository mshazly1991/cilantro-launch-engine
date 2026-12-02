# Changelog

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
