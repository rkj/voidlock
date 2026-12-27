import { describe, it, expect, vi } from "vitest";
import { GameClient } from "@src/client/GameClient";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import type {
  MapGenerationConfig,
  MapDefinition,
  GameState,
} from "@src/shared/types";
import { MapGeneratorType, EngineMode } from "@src/shared/types";
import { MapFactory } from "@src/engine/map/MapFactory";

class MockWorker {
  onmessage: ((e: unknown) => void) | null = null;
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

/** A client that has received a snapshot from its first mission. */
function clientWithSnapshot() {
  vi.stubGlobal("Worker", MockWorker);
  const client = new GameClient(factory, new MockStorageProvider());
  client.init({ seed: 1, mapGeneratorType: MapGeneratorType.Procedural });
  const worker = (client as unknown as { worker: MockWorker }).worker;
  worker.onmessage!({
    data: {
      type: "STATE_UPDATE",
      payload: {
        t: 1600,
        settings: { mode: EngineMode.Simulation },
        snapshots: [{ t: 1600 } as GameState],
      },
    },
  });
  expect(client.getReplayData()!.snapshots).toHaveLength(1);
  return client;
}

describe("voidlock-0suhd [A10]: snapshots belong to one mission", () => {
  it("drops them when a new mission starts", () => {
    const client = clientWithSnapshot();
    client.init({ seed: 2, mapGeneratorType: MapGeneratorType.Procedural });
    expect(client.getReplayData()!.snapshots).toEqual([]);
    vi.unstubAllGlobals();
  });

  it("drops them when loading a replay that has none", () => {
    const client = clientWithSnapshot();
    const { snapshots: _, ...data } = client.getReplayData()!;
    client.loadReplay(data);
    expect(client.getReplayData()!.snapshots).toEqual([]);
    vi.unstubAllGlobals();
  });
});
