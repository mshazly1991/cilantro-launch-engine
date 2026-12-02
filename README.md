# Cilantro Launch Engine

The agentic product-launch workflow for Cilantro: one Launch Record per product, four evidence gates, risk tiers (60/30/10), a Launch Council with clear vetoes, and AI agents that draft and check while people decide.

- Project brief and rules: [CLAUDE.md](CLAUDE.md)
- Product requirements: [docs/PRD.md](docs/PRD.md)
- Workflow, gates, tiers: [docs/workflow-and-gates.md](docs/workflow-and-gates.md)
- Agents: [docs/agents.md](docs/agents.md)
- Data model: [docs/data-model.md](docs/data-model.md)
- Build plan: [docs/build-plan.md](docs/build-plan.md)

## Run it

Needs Node.js 20 or newer.

```powershell
npm install
npm run dev
```

Open http://localhost:3000. Use "Viewing as" in the header to switch roles. Data lives in `data/db.json`; "Reset demo data" on the Audit log page reloads the samples.

```powershell
npm test
```

Status: milestone 1 done (see [docs/CHANGELOG.md](docs/CHANGELOG.md)).
