// @vitest-environment jsdom
/**
 * A worker that fails before it reports any state is told to the caller, so
 * the player is not left on an empty mission screen (voidlock-wvm8f).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { GameClient } from "@src/client/GameClient";
import { MapGeneratorType, EngineMode } from "@src/shared/types";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";

type FakeWorker = {
  postMessage: ReturnType<typeof vi.fn>;
  terminate: ReturnType<typeof vi.fn>;
  onmessage: ((e: unknown) => void) | null;
  onerror: ((e: unknown) => void) | null;
};

const fake: FakeWorker = {
  postMessage: vi.fn(),
  terminate: vi.fn(),
  onmessage: null,
  onerror: null,
};

function start(onStartFailure: (message: string) => void) {
  const storage = new MockStorageProvider();
  const client = new GameClient(
    () => ({
      generate: vi.fn().mockReturnValue({ width: 10, height: 10, cells: [] }),
      load: vi.fn().mockReturnValue({ width: 10, height: 10, cells: [] }),
    }) as Partial<ReturnType<ConstructorParameters<typeof GameClient>[0]>> as ReturnType<
      ConstructorParameters<typeof GameClient>[0]
    >,
    storage,
  );
  client.init({ seed: 1, mapGeneratorType: MapGeneratorType.DenseShip, onStartFailure });
  return { client, storage };
}

const fail = () => fake.onerror?.({ message: "Uncaught Error: no engine" });

describe("voidlock-wvm8f: a failed worker start reaches the caller", () => {
  beforeEach(() => {
    fake.postMessage.mockClear();
    vi.stubGlobal("Worker", vi.fn().mockImplementation(() => fake));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("reports the error once and drops the saved mission", () => {
    const told = vi.fn();
    const { client } = start(told);
    expect(client.loadPersistedMissionState()).not.toBeNull();

    fail();
    fail();

    expect(told).toHaveBeenCalledTimes(1);
    expect(told).toHaveBeenCalledWith("Uncaught Error: no engine");
    expect(client.loadPersistedMissionState()).toBeNull();
  });

  it("leaves a running mission alone", () => {
    const told = vi.fn();
    const { client } = start(told);
    fake.onmessage?.({
      data: {
        type: "STATE_UPDATE",
        payload: { t: 16, settings: { mode: EngineMode.Simulation, timeScale: 1 } },
      },
    });

    fail();

    expect(told).not.toHaveBeenCalled();
    expect(client.loadPersistedMissionState()).not.toBeNull();
  });
});
