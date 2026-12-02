# Cilantro Launch Engine

The agentic product-launch workflow for Cilantro: one Launch Record per product, evidence gates (Bet, Spec lock, Go-live, Scale, Keep/fix/kill), risk tiers, a Launch Council with clear vetoes, and AI agents that draft and check while people decide.

- Project brief and integrity rules: [CLAUDE.md](CLAUDE.md)
- Product requirements: [docs/PRD.md](docs/PRD.md)
- Workflow, gates, tiers: [docs/workflow-and-gates.md](docs/workflow-and-gates.md)
- Agents: [docs/agents.md](docs/agents.md)
- Data model: [docs/data-model.md](docs/data-model.md)
- Build plan and what changed: [docs/build-plan.md](docs/build-plan.md), [docs/CHANGELOG.md](docs/CHANGELOG.md)

## Status

Milestones 1 to 8 are built. Every agent in [docs/agents.md](docs/agents.md) runs on sample data, and each one logs its actions in the audit log:

- **Find:** Scout.
- **Design:** Formulator, Forecaster, Tiering, Finance, Ops capacity.
- **Prepare:** Brief, Studio, Setup.
- **Pilot:** Pilot Readout.
- **Rollout and Sustain:** Guardian, Portfolio, Station copilot.
- **Every page:** the Launch Engine assistant.

**Still to come:**

- Real sign-in (today a "Viewing as" switcher simulates roles).
- A database (Supabase) in place of the local JSON file.
- Live data from POS, Zaki, the ERP, the app and Talabat.

## Run It

Needs Node.js 20 or newer.

```powershell
npm install
```

```powershell
npm run dev
```

Open http://localhost:3000. Use **Viewing as** in the header to switch roles. Data lives in `data/db.json`, created from `seed/launches.json` on first run. **Reset demo data** on the Audit log page reloads the samples.

### Optional: Connect Claude

Without a key, every AI agent still works: it writes a clearly labelled template draft, and the assistant shows "AI not connected". To use Claude, copy `.env.example` to `.env.local` and set:

```
ANTHROPIC_API_KEY=...
ANTHROPIC_MODEL=claude-opus-5-5
```

The key is only read on the server and never reaches the browser.

### Checks

```powershell
npm test
```

```powershell
npm run typecheck
```

```powershell
npm run build
```

## Demo Walkthrough (about 15 minutes)

Each step names the role to pick in **Viewing as**.

1. **Idea Inbox** (anyone): submit an idea. Scout writes a card with sources, a provisional tier and the case against, and re-ranks the inbox.
2. **Council pick** (Ops Excellence): pick an idea, name a Launch Owner and give a reason. The launch opens in Design with Gate 0 passed.
3. **Design** (Launch Owner): ask the Formulator for a recipe and price options, and the Forecaster for demand. Apply them. Tier, Finance and Ops capacity re-check every save. Only Finance overrides a Finance block.
4. **Gate 1 – Spec lock** (Launch Owner, then the council seats): record the taste and customer tests, then submit. The owner can't approve; Quality's veto can't be overruled, even by the CEO. Passing locks the recipe and the pilot targets.
5. **Prepare** (Launch Owner, then each team): ask the Brief agent for the five team packs. Each team approves its own pack. Marcom can ask Studio for the image brief.
6. **Set-up** (IT): ask the Setup agent for the pilot change list and approve it. The agent turns the item on in the test stores only.
7. **Gate 2 – Go-live** (Launch Owner, then Ops Excellence): the pilot starts.
8. **Pilot** (Experiment Lead): move the pilot clock forward. The readout compares test and control stores against the locked targets. The Launch Owner asks for the decision memo, which always includes the case against.
9. **Gate 3 – Scale** (council): on Scale, IT approves one area a week through the Setup agent. The Guardian flags complaint spikes, stock-outs and audit misses for Quality, Supply Chain or Ops to close.
10. **Station** (anyone): ask the station copilot "How do I make it?" or "Does it have nuts?". It quotes the Training pack or sends you to the trainer.
11. **Gate 4 – Keep, fix or kill** (Experiment Lead moves the on-menu clock; then the council): the Portfolio agent proposes; the council decides.
12. **Audit log**: every step above, with who (person or agent), what, when, the record version and the reason.

Sample launches are already at most stages, so you can jump to any step: Spice White Mocha is in its pilot, Cardamom Latte is rolling out, and Date and Walnut Muffin is due its Day-90 review.

## Hosting a Shared Demo

The app saves to a local file (`data/db.json`), so it needs a host with a writable disk. Serverless hosts such as Vercel can show the pages but can't keep changes until the Supabase data layer replaces the JSON file. For now the shared demo runs on an office machine on the Cilantro network.

### On the Office Machine (Windows)

1. Install Node.js 20 or newer and copy or clone this project. If you want Claude, add `.env.local` as above.
2. Install and build once (again after every update):

   ```powershell
   npm install
   ```

   ```powershell
   npm run build
   ```

3. Allow port 3000 through the Windows firewall on the office network. This is a one-time step in an **administrator** PowerShell; ask IT if the machine is managed:

   ```powershell
   New-NetFirewallRule -DisplayName "Cilantro Launch Engine" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Domain,Private
   ```

4. Start it for the network. Keep the window open, and the machine awake and on the office network:

   ```powershell
   npm run start:office
   ```

5. Find the machine's address and share `http://<address>:3000` with the launch teams:

   ```powershell
   Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | Select-Object InterfaceAlias, IPAddress
   ```

**Things to know:**

- **Back up the data:** everyone's changes go into `data/db.json` on that machine. Copy it somewhere safe before **Reset demo data** or an update.
- **Who can get in:** anyone on the network with the link can pick any role in **Viewing as**. Share the link only with the launch teams until real sign-in is built. Don't open the port to the internet.
- **Claude key:** keep `ANTHROPIC_API_KEY` in `.env.local` on that machine only, never in the code.
