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
| 7 | **Idea Inbox, early-stage agents and the in-app assistant** – Idea Inbox (anyone submits an idea with its source and evidence; the portfolio raises prompts), Scout (Find) working from the inbox, the monthly Launch Council pick, Formulator and Forecaster (Design), Studio (Prepare), plus "Ask the Launch Engine", a chat panel on every page; see `docs/agents.md` and `docs/workflow-and-gates.md` | Anyone can submit an idea; a portfolio prompt appears when no Tier 3 bet is in the quarter or a menu slot frees up. Scout writes a card per idea (why now, evidence with sources, provisional tier, rough sales and margin range, case against including cannibalisation) and ranks them, never picks. The council picks an idea with an owner and a written reason, after checking budget and menu slots; it becomes a Launch Record in Design linked to its idea; unpicked ideas stay for next month; every step is logged. Every launch comes through the inbox: "New launch" becomes "Submit an idea", the data layer refuses to create a launch without a picked idea (Launch.ideaId required, with a test), and the sample launches get linked seed ideas marked as picked; Formulator drafts spec, BOM, cost and 3 price options that the Launch Owner edits; Forecaster fills units per store per day with its method shown; Studio adds image and video briefs. The assistant answers "why is this launch blocked?" and "what's waiting for me today?" for the current "Viewing as" role, with sources, and every question and answer is in the audit log; it can't approve, veto, edit or move a gate. Without an API key it shows "AI not connected". Every number shows its source; all output tagged "AI draft"; nothing approved by an agent |
| 8 | **Rollout agents** – Setup (Prepare and Rollout, Level 2), Guardian (Rollout and Sustain), Station copilot (Rollout); see `docs/agents.md` | Setup prepares ERP/app/Talabat config and "applies" it (simulated) only after a named person approves, logged; Guardian flags complaints, stock-outs and audit misses against the standards; the copilot answers crew questions only from the approved Training pack and says when it doesn't know |
| 9 | **Share** – publish demo (claude.ai artifact or Vercel), README with run steps | Link works for the course |

Milestones 7 and 8 run on sample data, show the source of every number, and are built so each agent can switch to the real system later (Zaki, Odoo, Talabat, photo and complaint feeds) without UI changes.

## Course-demo cut (if time is short)

Milestones 1–3 plus the template version of 4 and 5. AI calls can be switched on later by adding `ANTHROPIC_API_KEY`.
