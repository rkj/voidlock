import { describe, it, expect, vi, afterEach } from "vitest";
import { GameClient, MISSION_CONFIG_KEY } from "@src/client/GameClient";
import type { MissionConfig } from "@src/client/GameClient";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { MapFactory } from "@src/engine/map/MapFactory";
import { PRNG, PRNG_VERSION } from "@src/shared/PRNG";
import { MapGeneratorType } from "@src/shared/types";

// voidlock-jxdf8: one LCG step from seeds n and n+1 gave numbers 0.0004 apart,
// so neighbouring seeds opened the same way. The seed is now scrambled, and a
// mission saved before keeps the stream it was played with.
describe("voidlock-jxdf8: neighbouring seeds are unrelated", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("spreads the first draws of consecutive seeds", () => {
    const first = Array.from({ length: 200 }, (_, seed) =>
      new PRNG(seed).next(),
    );
    const steps = first.slice(1).map((n, i) => Math.abs(n - first[i]));
    expect(steps.reduce((a, b) => a + b) / steps.length).toBeGreaterThan(0.25);
    // All ten tenths are hit
    expect(new Set(first.map((n) => Math.floor(n * 10))).size).toBe(10);
  });

  it("tells clock-sized seeds apart", () => {
    const seed = 1_798_000_000_000;
    expect(new PRNG(seed).next()).not.toBe(new PRNG(seed + 2 ** 32).next());
  });

  it("keeps the first stream for version 1", () => {
    expect(new PRNG(7, 1).next()).toBe(
      ((7 * 1664525 + 1013904223) % 4294967296) / 4294967296,
    );
  });

  const setup = () => {
    class MockWorker {
      postMessage = vi.fn();
      terminate = vi.fn();
    }
    vi.stubGlobal("Worker", MockWorker);
    const storage = new MockStorageProvider();
    const client = new GameClient((config) => new MapFactory(config), storage);
    return { client, storage };
  };
  const start = { seed: 5, mapGeneratorType: MapGeneratorType.DenseShip };

  it("records the version of a new mission", () => {
    const { client } = setup();
    client.init(start);

    const saved = client.loadPersistedMissionState();
    expect(saved?.config.prngVersion).toBe(PRNG_VERSION);
    expect(client.getReplayData()?.prngVersion).toBe(PRNG_VERSION);
  });

  it("resumes a save without a version on the first stream", () => {
    const { client, storage } = setup();
    client.init(start);
    const config = storage.load<MissionConfig>(MISSION_CONFIG_KEY)!;
    delete config.prngVersion;
    storage.save(MISSION_CONFIG_KEY, config);

    expect(client.loadPersistedMissionState()?.config.prngVersion).toBe(1);
  });

  it("plays a replay without a version on the first stream", () => {
    const { client } = setup();
    client.init(start);
    const replay = client.getReplayData()!;
    delete replay.prngVersion;

    client.loadReplay(replay);
    expect(client.getReplayData()?.prngVersion).toBe(1);
  });

  it("builds the map of an old save as before", () => {
    const config = {
      seed: 5,
      width: 10,
      height: 10,
      type: MapGeneratorType.DenseShip,
      bonusLootCount: 2,
    };
    const old = MapFactory.generate({ ...config, prngVersion: 1 });
    expect(MapFactory.generate({ ...config, prngVersion: 1 })).toEqual(old);
    expect(MapFactory.generate(config)).not.toEqual(old);
  });
});
