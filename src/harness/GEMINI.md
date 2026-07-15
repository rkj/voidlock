# src/harness

This directory contains tools for performing headless balance simulations.

## Files

- `BalanceSimulator.ts`: A tool to run many automated games in the background to collect statistics on win rates and casualties for balancing purposes. Drives `CoreEngine` directly with `agentControlEnabled`.

## Functionality

- **Balancing**: Facilitates large-scale simulations to tune game parameters (enemy health, weapon damage, spawn rates).
- **Usage**: `npm run balance-sim -- --seed 1 --iterations 100 --size 8 --mission Default --timeout-minutes 5 [--json]`. Iteration `i` runs with seed `base + i`, so any anomalous run can be replayed with `--seed <seed> --iterations 1`. `--json` emits a machine-readable summary (per-run `{seed, result, ticks, casualties}` with Timeout separated from Lost) for diffing balance changes.

## Connections

- Uses `src/engine/CoreEngine.ts` to run the simulation.

## Related ADRs

- [ADR 0006: Autonomous Agent Architecture](../../docs/adr/0006-autonomous-agent-architecture.md)
- [ADR 0007: Command Pattern & Queue](../../docs/adr/0007-command-pattern-queue.md)
