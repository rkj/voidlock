import type { CoreEngineConfig } from "@src/shared/types";
import { CoreEngine } from "@src/engine/CoreEngine";
import { makeFloorMap } from "./MapFactory";

/**
 * A CoreEngine with the config defaults most tests repeat: all-floor 10x10
 * map, fixed seed, empty squad, agent control on, debug overlay off.
 */
export function makeEngine(overrides: Partial<CoreEngineConfig> = {}): CoreEngine {
  return new CoreEngine({
    map: makeFloorMap(),
    seed: 123,
    // Seeded scenarios in the tests were written against the first stream
    prngVersion: 1,
    squadConfig: { soldiers: [], inventory: {} },
    agentControlEnabled: true,
    debugOverlayEnabled: false,
    ...overrides,
  });
}
