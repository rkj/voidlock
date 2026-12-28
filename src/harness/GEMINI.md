# src/harness

This directory contains tools for performing headless balance simulations and
simulation audits.

## Files

- `BalanceSimulator.ts`: A tool to run many automated games in the background to collect statistics on win rates and casualties for balancing purposes. Drives `CoreEngine` directly with `agentControlEnabled`.

- `SimulationAudit.ts`: Stuck-unit and crash detector. Runs seeded missions across mission types, node types, generators, map sizes and squad sizes, and checks invariants while each one plays.

- `TacticalPlayer.ts`: the two automated players behind `AutomatedPlayer`: autonomous (no orders) and tactical (one order per 500 ms from what the client sees).
- `PlanPlayer.ts`: the tactical player with the tuning plan's escort and carry rules, and `createPlayer`, which picks the rules per mission type.
- `ArmRunner.ts`, `arms/`: cumulative tuning arms on the same seeds, with each step's acceptance checks.
- `TargetReport.ts`: a sweep and campaigns against the targets, cell by cell.
- `SetReport.ts`: two tuning sets side by side, and how Search & Recover missions are lost.
- `MissionRun.ts`: runs one mission with a player.
- `MissionSweep.ts`: difficulty, stage, mission type, size and player on paired seeds.
- `CampaignRunner.ts`: whole campaigns through the campaign manager with one spending policy.
- `BalanceReport.ts`: markdown tables from a sweep and a campaign run.
- `MissionTrace.ts`: objective progress and timings, deaths on the way out and spawn counts.
- `overrides.ts`: `--override key=value` tuning values for both runners.
- `CompareReport.ts`: paired comparison of two result files.
- `scenario.ts`, `cli.ts`: shared loadout, seeds, shard merging and command line helpers.

How the players and runners measure balance, and how to run them: [balance spec](../../docs/spec/balance.md).

## Functionality

- **Balancing**: Facilitates large-scale simulations to tune game parameters (enemy health, weapon damage, spawn rates).
- **Usage**: `npm run balance-sim -- --seed 1 --iterations 100 --size 8 --mission Default --timeout-minutes 5 [--json]`. Iteration `i` runs with seed `base + i`, so any anomalous run can be replayed with `--seed <seed> --iterations 1`. `--json` emits a machine-readable summary (per-run `{seed, result, ticks, casualties}` with Timeout separated from Lost) for diffing balance changes.

- **Audit sweep**: `npx tsx --tsconfig ./tsconfig.json src/harness/SimulationAudit.ts --out sweep.json` runs 580 missions (a few minutes). `--seed`, `--seeds`, `--sizes 8+12` and `--squads 4` narrow or widen it. To use more cores, run `--shard 0/4 --out s0.json` … `--shard 3/4 --out s3.json` in parallel, then `--merge s0.json s1.json s2.json s3.json --out sweep.json`.
- **Newer enemies**: `--force lurker` (or `acid-marksman`, `brood-tender`, `breacher`, `signal-leech`) adds that type at the vents by hand, roster or not, and tallies how often it acted. With `signal-leech` it also stands a sentry beside the squad (up to three in a run), since the random players seldom place one. `--sample 60` runs an even spread of 60 generated missions.
- **Replay**: every violation carries a `replay` string; `--replay "<string>"` runs that one mission again. Output holds no timestamps or absolute paths, so the same code and flags give byte-identical JSON.
- **Players**: `ai` only starts the mission (the BalanceSimulator's player). `orders` also issues seeded random player orders, including ones with stale targets. The prologue gets scripted pickup and extract orders, as its squad waits for the player.
- **Invariants and thresholds** (from the game's constants): a movement goal without displacement for 5 s; waiting for a door for 3 s (a door may close and reopen, 1 s each); an AI unit idle for 5 s with nothing that explains it; circling within 3 cells for 20 s; a soldier under agent control and an enemy in sight and range of each other for 10 s with neither moving or shooting; no discovery, kill, damage or objective change for 60 s; non-finite or off-map positions, entities in wall cells, paths with illegal steps; unreachable objectives, extraction or spawn points; zero speed or non-finite timers; missions that can no longer be won or cannot end (including more objectives to carry out than soldiers, and an artifact that is not in exactly one place); exceptions, and missions still running after 8 simulated minutes.

## Connections

- Uses `src/engine/CoreEngine.ts` to run the simulation.

## Related ADRs

- [ADR 0006: Autonomous Agent Architecture](../../docs/adr/0006-autonomous-agent-architecture.md)
- [ADR 0007: Command Pattern & Queue](../../docs/adr/0007-command-pattern-queue.md)
