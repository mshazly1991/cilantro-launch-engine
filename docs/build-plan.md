# Build plan

One Claude Code session per milestone. Start each with: *"Read CLAUDE.md and docs/. We are on milestone N."*

| # | Milestone | Definition of done |
|---|---|---|
| 0 | **Plan** – propose architecture and file structure, no code | Owner approves the plan |
| 1 | **Scaffold + Launch Record + tiering** – Next.js app, Cilantro styling, "Viewing as" switcher, portfolio view with 60/30/10 mix, launch detail/edit, seed data loaded, tier computed with reasons | Create a launch, change an ingredient to "new", see the tier move 1→2 with the reason; tiering tests pass |
| 2 | **Finance agent** – limits per category, PASS/BLOCK with numbers, Finance-only override with reason | A seed launch below margin is blocked; Launch Owner cannot override; Finance can, and it is logged |
| 3 | **Gates, council, audit log** – G1–G4 per tier rules, written approvals, vetoes, maker≠checker, threshold lock at G1, audit log page | Quality veto stops G1; preparer cannot approve; editing thresholds after G1 is refused; every action in the audit log |
| 4 | **Brief agent** – five team packs from the record (Claude API or template fallback), each approved by its team; G2 readiness board | All packs green → G2 can pass; overlapping-pilot warning works |
| 5 | **Pilot readout + Scale memo** – simulated 14 days for test/control, daily chart, thresholds, memo with case against, G3 decision | Council decides Scale/Iterate/Stop; Stop moves launch to "stopped" |
| 6 | **Day-90 keep/fix/kill** – portfolio flags, one-in-one-out warning | A weak sustained product shows a KILL proposal |
| 7 | **Share** – publish demo (claude.ai artifact or Vercel), README with run steps | Link works for the course |

## Course-demo cut (if time is short)

Milestones 1–3 plus the template version of 4 and 5. AI calls can be switched on later by adding `ANTHROPIC_API_KEY`.
