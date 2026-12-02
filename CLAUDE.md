# Cilantro Launch Engine

The agentic product-launch workflow for Cilantro (café chain, Egypt). One **Launch Record** per product replaces the old 73-day relay between 13 teams. AI agents do the drafting, checking and coordinating; accountable people make the calls on taste, safety and money.

Read these before any work:
- `docs/PRD.md` – what the app does, users, MVP scope
- `docs/workflow-and-gates.md` – stages, gates, tiers, council, vetoes
- `docs/agents.md` – each agent's job and autonomy level
- `docs/data-model.md` – entities and fields
- `docs/build-plan.md` – milestones and definitions of done

## Integrity rules (non-negotiable – enforce in code, not just UI)

1. **Maker ≠ checker.** Whoever (person or agent) prepared an item can never approve it. Enforce on the server/data layer.
2. **Thresholds lock at Gate 1.** Pilot targets, control stores and stop rule are frozen at Spec lock. Changing them later needs a Portfolio Owner (CEO) override, which is logged.
3. **Some decisions are always human:** food safety, final price, anything customer-facing, go-live, scale, kill.
4. **Agents never:** approve their own output, change thresholds, sign off food safety, set the final price, or decide go-live / scale / kill.
5. **Every action is logged** in the audit log: actor (person or agent), action, launch, record version, timestamp, reason.
6. **Every recommendation shows the case against.** A SCALE memo must include the strongest evidence for STOP, and vice versa.
7. **Every number shows its source** (e.g. "POS – sample data", later "Zaki certified metric").
8. **Agent blocks can only be overridden by a person in that function** (Finance block → Finance person; never the Launch Owner).
9. **Quality's food-safety veto is absolute.** No role, including the CEO, can overrule it in the app.
10. **Tier is computed, never chosen.** Nobody can downgrade a launch to dodge review.

## Stack

- Next.js (App Router) + TypeScript (strict) + Tailwind CSS
- Data: a repository layer (`lib/data/`) with a local JSON/in-memory implementation for the MVP. Supabase (Postgres + auth + row-level security) replaces it later without touching UI code.
- Agents: server-side only (`lib/agents/`). Rule-based agents (Finance, tiering) are pure TypeScript functions with unit tests. LLM agents (Brief, Pilot Readout memo) call the Claude API via `@anthropic-ai/sdk`, model from env `ANTHROPIC_MODEL` (default `claude-opus-5-5`). If `ANTHROPIC_API_KEY` is missing, they return a clearly labelled **template draft** so the demo always works.
- Never expose the API key to the browser.
- Tests: Vitest for rules (tiering, Finance agent, maker≠checker, gate checks).

## Design

Cilantro design system: cream background, Coffee Brown text and primary, Happy Yellow accents, Recoleta (or a serif fallback) for headlines, a clean sans for body. Simple, readable, works on a phone. Gates are shown as yellow diamonds/badges; blocks in red; agent output marked with an "AI draft" tag.

## Conventions

- Money is **EGP**. Weeks run Sunday–Saturday.
- Plain business language in the UI; no jargon. The users are the Menu Team, Ops Excellence, Marcom, Quality, Finance, Supply Chain, Training, IT and the CEO.
- Roles are simulated in the MVP with a **"Viewing as"** switcher in the header (no real login yet).
- Keep components small; put business rules in `lib/rules/`, not in components.
- Each milestone ends with: tests passing, `npm run build` clean, a short note in `docs/CHANGELOG.md`.
