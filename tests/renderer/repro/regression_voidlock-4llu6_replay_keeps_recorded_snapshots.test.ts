import { afterEach, expect, it, vi } from "vitest";
import { GameClient } from "@src/client/GameClient";
import { MapFactory } from "@src/engine/map/MapFactory";
import { EngineMode, MissionType } from "@src/shared/types";
import { createMockGameState } from "@tests/helpers/MockFactory";

afterEach(() => vi.unstubAllGlobals());

it("voidlock-4llu6: replay seeks with recorded snapshots after playback updates", () => {
  const worker = { onmessage: null as ((event: unknown) => void) | null, postMessage: vi.fn() };
  vi.stubGlobal("Worker", class {
    constructor() { return worker; }
  });

  const map = { width: 6, height: 6, cells: [] };
  const client = new GameClient((config) => new MapFactory(config));
  const recorded = createMockGameState({ t: 320, map });
  client.loadReplay({
    seed: 7,
    map,
    missionType: MissionType.Default,
    squadConfig: { soldiers: [], inventory: {} },
    commands: [],
    snapshots: [recorded],
  });

  const playback = createMockGameState({ t: 16, map });
  playback.settings.mode = EngineMode.Replay;
  worker.onmessage!({
    data: { type: "STATE_UPDATE", payload: { ...playback, snapshots: [playback] } },
  });
  client.seek(recorded.t);

  expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
    type: "INIT",
    payload: expect.objectContaining({ targetTick: 320, initialSnapshots: [recorded] }),
  }));
});
