import { describe, it, expect } from "vitest";
import { runMission } from "@src/harness/MissionRun";
import {
  DEFAULT_SWEEP,
  missionSpec,
  sweepCases,
} from "@src/harness/MissionSweep";
import { MissionType } from "@src/shared/types";

const [first] = sweepCases({
  ...DEFAULT_SWEEP,
  seeds: 1,
  difficulties: ["Standard"],
  stages: ["opening"],
  missions: [MissionType.ExtractArtifacts],
  players: ["tactical"],
});

const objectives = (extra: { nodeId?: string; custom?: boolean }) =>
  runMission({ ...missionSpec(first), ...extra }, 100).data.objectives;

describe("the campaign node a harness mission is for (voidlock-7m52d)", () => {
  it("runs the mission after the tutorial by its node id", () => {
    expect(objectives({ nodeId: "node-0-intro" })).toBeLessThan(
      objectives({}),
    );
  });
});
