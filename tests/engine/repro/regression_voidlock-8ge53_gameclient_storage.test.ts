import { describe, it, expect, vi, afterEach } from "vitest";
import {
  GameClient,
  MISSION_CONFIG_KEY,
  MISSION_LOG_KEY,
  MISSION_TICK_KEY,
} from "@src/client/GameClient";
import type { MissionConfig } from "@src/client/GameClient";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import type { MapGenerationConfig, MapDefinition } from "@src/shared/types";
import { MapGeneratorType, MissionType } from "@src/shared/types";
import { MapFactory } from "@src/engine/map/MapFactory";

class MockWorker {
  onmessage: unknown = null;
  onerror: unknown = null;
  postMessage = vi.fn();
  terminate = vi.fn();
}
vi.stubGlobal("Worker", MockWorker);

const mockMap: MapDefinition = { width: 10, height: 10, cells: [] };

const mockMapGeneratorFactory = (config: MapGenerationConfig) => {
  const generator = new MapFactory(config);
  generator.generate = vi.fn().mockReturnValue(mockMap);
  generator.load = vi.fn().mockImplementation((data) => data ?? mockMap);
  return generator;
};

function initSimulation(client: GameClient, targetTick = 0) {
  client.init({
    seed: 42,
    mapGeneratorType: MapGeneratorType.Procedural,
    squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    missionType: MissionType.Default,
    targetTick,
  });
}

describe("regression voidlock-8ge53: GameClient persists via StorageProvider", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    vi.stubGlobal("Worker", MockWorker);
  });

  it("persists mission config and log through the injected provider", () => {
    const provider = new MockStorageProvider();
    const client = new GameClient(mockMapGeneratorFactory, provider);

    initSimulation(client);

    const config = provider.load<MissionConfig>(MISSION_CONFIG_KEY);
    expect(config).not.toBeNull();
    expect(config!.seed).toBe(42);
    expect(provider.load(MISSION_LOG_KEY)).toEqual([]);
  });

  it("never touches global localStorage when a provider is injected", () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", {
      setItem,
      getItem: vi.fn().mockReturnValue(null),
      removeItem: vi.fn(),
    });

    const provider = new MockStorageProvider();
    const client = new GameClient(mockMapGeneratorFactory, provider);
    initSimulation(client, 500);
    client.clearMissionData();

    expect(setItem).not.toHaveBeenCalled();
  });

  it("round-trips persisted mission state and clears it", () => {
    const provider = new MockStorageProvider();
    const client = new GameClient(mockMapGeneratorFactory, provider);

    initSimulation(client, 1234);

    const persisted = client.loadPersistedMissionState();
    expect(persisted).not.toBeNull();
    expect(persisted!.config.seed).toBe(42);
    expect(persisted!.targetTick).toBe(1234);
    expect(persisted!.commandLog).toEqual([]);

    client.clearMissionData();
    expect(client.loadPersistedMissionState()).toBeNull();
    expect(provider.load(MISSION_TICK_KEY)).toBeNull();
  });

  it("GameClient no longer lives in src/engine", async () => {
    // The engine directory must stay worker-side.
    const fs = await import("fs");
    expect(fs.existsSync("src/engine/GameClient.ts")).toBe(false);
    expect(fs.existsSync("src/client/GameClient.ts")).toBe(true);
  });
});
