import { describe, it, expect, vi } from "vitest";
import { GameClient } from "@src/client/GameClient";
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

describe("voidlock-1daci [A09]: a replay keeps the campaign node", () => {
  it("starts the replay with the recorded campaignNodeId", () => {
    vi.stubGlobal("Worker", MockWorker);
    const client = new GameClient(factory, new MockStorageProvider());
    client.init({
      seed: 42,
      mapGeneratorType: MapGeneratorType.Procedural,
      campaignNodeId: "node-3-recover",
    });

    const data = client.getReplayData()!;
    expect(data.campaignNodeId).toBe("node-3-recover");

    const worker = (client as unknown as { worker: MockWorker }).worker;
    client.loadReplay(data);
    expect(worker.postMessage.mock.lastCall![0].payload.campaignNodeId).toBe(
      "node-3-recover",
    );
    vi.unstubAllGlobals();
  });
});
