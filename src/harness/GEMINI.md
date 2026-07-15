# src/harness

This directory contains tools for performing headless balance simulations.

## Files

- `BalanceSimulator.ts`: A tool to run many automated games in the background to collect statistics on win rates and casualties for balancing purposes. Drives `CoreEngine` directly with `agentControlEnabled`.

## Functionality

- **Balancing**: Facilitates large-scale simulations to tune game parameters (enemy health, weapon damage, spawn rates). Run via `npm run balance-sim`.

## Connections

- Uses `src/engine/CoreEngine.ts` to run the simulation.

## Related ADRs

- [ADR 0006: Autonomous Agent Architecture](../../docs/adr/0006-autonomous-agent-architecture.md)
- [ADR 0007: Command Pattern & Queue](../../docs/adr/0007-command-pattern-queue.md)
