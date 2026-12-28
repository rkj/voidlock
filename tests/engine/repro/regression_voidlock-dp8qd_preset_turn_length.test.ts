import { describe, it, expect, vi, afterEach } from "vitest";
import { GameClient } from "@src/client/GameClient";
import {
  missionTuning,
  rulesForDifficulty,
} from "@src/engine/campaign/DifficultyPresets";
import { MapFactory } from "@src/engine/map/MapFactory";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { GameRulesSchema } from "@src/shared/schemas/campaign";
import { MapGeneratorType, MissionType } from "@src/shared/types";
import type { MapDefinition, MapGenerationConfig } from "@src/shared/types";
import { startCampaignMission } from "@tests/helpers/CampaignMissionFactory";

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

/** The threat level after 6.5 s: ten per Director turn. */
function threatAt6500(turnDurationMs?: number): number {
  const { engine } = startCampaignMission({
    seed: 7,
    mission: MissionType.ExtractArtifacts,
    tuning: turnDurationMs ? { turnDurationMs } : undefined,
  });
  for (let t = 0; t < 6500; t += 100) engine.update(100);
  return engine.getState().stats.threatLevel;
}

describe("voidlock-dp8qd: a preset can carry the Director's turn length", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("counts turns by the mission's turn length, 10 s without one", () => {
    expect(threatAt6500()).toBeCloseTo(6.5);
    expect(threatAt6500(13000)).toBeCloseTo(5);
  });

  it("no preset sets one, and a saved campaign keeps one it has", () => {
    for (const name of ["Simulation", "Clone", "Standard", "Ironman"]) {
      expect(missionTuning(rulesForDifficulty(name))).toBeUndefined();
    }
    const rules = { ...rulesForDifficulty("Ironman"), turnDurationMs: 9000 };
    expect(missionTuning(GameRulesSchema.parse(rules))).toEqual({
      turnDurationMs: 9000,
    });
    expect(GameRulesSchema.parse({}).turnDurationMs).toBeUndefined();
  });

  it("sends it to the worker and keeps it in the save and the replay", () => {
    vi.stubGlobal("Worker", MockWorker);
    const storage = new MockStorageProvider();
    const client = new GameClient(factory, storage);
    const tuning = { turnDurationMs: 11500 };
    client.init({
      seed: 42,
      mapGeneratorType: MapGeneratorType.Procedural,
      campaignNodeId: "node-1",
      tuning,
    });
    const worker = (client as unknown as { worker: MockWorker }).worker;
    const sent = () => worker.postMessage.mock.lastCall![0].payload.tuning;

    expect(sent()).toEqual(tuning);
    expect(client.loadPersistedMissionState()?.config.tuning).toEqual(tuning);

    const data = client.getReplayData()!;
    expect(data.tuning).toEqual(tuning);
    client.loadReplay(data);
    expect(sent()).toEqual(tuning);
  });
});
