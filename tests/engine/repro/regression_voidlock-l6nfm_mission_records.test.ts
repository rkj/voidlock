import { describe, it, expect, vi } from "vitest";
import {
  GameClient,
  MISSION_CONFIG_KEY,
  MISSION_LOG_KEY,
  MISSION_TICK_KEY,
} from "@src/client/GameClient";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import type { MapGenerationConfig, MapDefinition } from "@src/shared/types";
import { MapGeneratorType } from "@src/shared/types";
import { MapFactory } from "@src/engine/map/MapFactory";

class MockWorker {
  onmessage: unknown = null;
  onerror: unknown = null;
  postMessage = vi.fn();
  terminate = vi.fn();
}

const mockMap: MapDefinition = { width: 10, height: 10, cells: [] };
const factory = (config: MapGenerationConfig) => {
  const generator = new MapFactory(config);
  generator.generate = vi.fn().mockReturnValue(mockMap);
  generator.load = vi.fn().mockImplementation((data) => data ?? mockMap);
  return generator;
};

function setup() {
  vi.stubGlobal("Worker", MockWorker);
  const storage = new MockStorageProvider();
  const client = new GameClient(factory, storage);
  client.init({ seed: 1, mapGeneratorType: MapGeneratorType.Procedural });
  return { client, storage };
}

describe("voidlock-l6nfm [A05]: the saved mission", () => {
  it("does not keep the tick of the mission before", () => {
    const { client, storage } = setup();
    storage.save(MISSION_TICK_KEY, 90000);

    client.init({ seed: 2, mapGeneratorType: MapGeneratorType.Procedural });

    expect(client.loadPersistedMissionState()!.targetTick).toBe(0);
    vi.unstubAllGlobals();
  });

  it.each([
    ["config that is not a mission", MISSION_CONFIG_KEY, { seed: "x" }],
    ["log that is not a list", MISSION_LOG_KEY, { tick: 0 }],
    ["log entry without a command", MISSION_LOG_KEY, [{ tick: 0 }]],
    ["tick that is not a number", MISSION_TICK_KEY, "soon"],
  ])("is not resumed from a %s", (_name, key, value) => {
    const { client, storage } = setup();
    storage.save(key, value);

    expect(client.loadPersistedMissionState()).toBeNull();
    vi.unstubAllGlobals();
  });

  // A new mission writes its (empty) log at once, so a save without one is
  // damaged: resuming it would replay the mission with no orders
  it("is not resumed when the command log is missing", () => {
    const { client, storage } = setup();
    storage.save(MISSION_TICK_KEY, 5000);
    storage.remove(MISSION_LOG_KEY);

    expect(client.loadPersistedMissionState()).toBeNull();
    vi.unstubAllGlobals();
  });
});
