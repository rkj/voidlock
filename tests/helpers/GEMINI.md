# tests/helpers

Shared test fixtures and builders. Import via the `@tests/helpers` alias
(configured in `vitest.config.ts` and `tsconfig.tests.json`); everything is
re-exported from the barrel (`@tests/helpers`). Never copy-paste these into
individual tests — extend the shared builder instead.

## Files

- `MockFactory.ts`: `createMockUnit` / `createMockEnemy` /
  `createMockGameState` — fully-typed builders (no `as` casts), take
  `Partial<>` overrides.
- `MapFactory.ts`: `makeFloorMap(w, h, overrides?)` (all-floor rectangle),
  `makeCorridorMap(length, overrides?)` (1-tall corridor).
- `EngineFactory.ts`: `makeEngine(overrides?)` — `CoreEngine` with the
  default test config (floor map, seed 123, empty squad).
- `CanvasStub.ts`: `createMockCanvasContext()`, `createMockCanvas(w, h)`,
  `stubCanvasGetContext()` (installs on `HTMLCanvasElement.prototype` for
  jsdom tests).
- `GraphUtils.ts`: graph/walkability helpers for map assertions
  (`mapToAdjacencyList`, `hasCycleDFS`, `checkConnectivity`,
  `calculateFillRate`).
