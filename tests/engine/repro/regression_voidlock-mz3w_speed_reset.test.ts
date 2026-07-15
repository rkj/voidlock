import { describe, it, expect, beforeEach, vi } from "vitest";
import { GameClient } from "@src/client/GameClient";
import { MapGenerationConfig, MapDefinition } from "@src/shared/types";
import { MapFactory } from "@src/engine/map/MapFactory";

// Mock Worker
const postMessageMock = vi.fn();
const terminateMock = vi.fn();

class MockWorker {
  onmessage: ((ev: MessageEvent) => void) | null = null;
  postMessage = postMessageMock;
  terminate = terminateMock;
}

vi.stubGlobal("Worker", MockWorker);

// Mock MapGeneratorFactory
const mockMapGeneratorFactory = (_config: MapGenerationConfig) => {
  return {
    generate: vi.fn().mockReturnValue({ width: 10, height: 10, cells: [] }),
    load: vi
      .fn()
      .mockImplementation(
        (data: MapDefinition) => data || { width: 10, height: 10, cells: [] },
      ),
  } as unknown as MapFactory;
};

describe("Regression mz3w: Speed Reset on Unpause", () => {
  let client: GameClient;

  beforeEach(() => {
    vi.clearAllMocks();
    client = new GameClient(mockMapGeneratorFactory);
  });

  it("should preserve speed setting after pause/unpause", () => {
    // 1. Set speed to 5.0x
    client.setTimeScale(5.0);
    expect(postMessageMock).toHaveBeenCalledWith({
      type: "SET_TARGET_TIME_SCALE",
      payload: 5.0,
    });

    // 2. Pause the game
    client.pause();
    expect(postMessageMock).toHaveBeenCalledWith({
      type: "SET_PAUSED",
      payload: true,
    });

    // 3. Unpause (Resume)
    client.resume();
    // It should restore the previous speed (5.0x)
    expect(postMessageMock).toHaveBeenCalledWith({
      type: "SET_PAUSED",
      payload: false,
    });
    expect(postMessageMock).toHaveBeenLastCalledWith({
      type: "SET_PAUSED",
      payload: false,
    });
  });

  it("should allow changing 'pending' speed while paused", () => {
    client.setTimeScale(1.0);
    client.pause();
    expect(postMessageMock).toHaveBeenCalledWith({
      type: "SET_PAUSED",
      payload: true,
    });

    // Change speed while paused
    client.setTimeScale(2.5);
    // Should send SET_TARGET_TIME_SCALE
    expect(postMessageMock).toHaveBeenCalledWith({
      type: "SET_TARGET_TIME_SCALE",
      payload: 2.5,
    });

    client.resume();
    expect(postMessageMock).toHaveBeenCalledWith({
      type: "SET_PAUSED",
      payload: false,
    });
    expect(postMessageMock).toHaveBeenLastCalledWith({
      type: "SET_PAUSED",
      payload: false,
    });
  });
});
