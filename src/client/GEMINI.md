# src/client

Main-thread client infrastructure bridging the Renderer and the Engine worker.

## Files

- `GameClient.ts`: Owns the Web Worker running `src/engine/worker.ts`. Exposes typed methods for commands, debug actions, time control, replay data, and mission persistence (`loadPersistedMissionState` / `clearMissionData`). Mission keys (`voidlock_mission_*`) are stored through an injected `StorageProvider` so the persistence layer can find and clear them.

## Boundaries

- May import from `src/engine` (worker bootstrap, map factory types) and `src/shared`.
- Must NOT be imported by `src/engine` code — the engine stays worker-side and DOM-free.
