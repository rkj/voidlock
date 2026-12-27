import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { MissionType } from "@src/shared/types";
import { parseCase, runCase } from "@src/harness/SimulationAudit";

// A soldier carries one artifact and cannot come back after extracting, so a
// mission that starts with more artifacts than deployed soldiers cannot be won.

const soldiers = (count: number, vips = 0) => [
  ...Array.from({ length: vips }, () => ({ archetypeId: "vip" })),
  ...Array.from({ length: count }, () => ({ archetypeId: "assault" })),
];

const artifactCount = (
  squad: { archetypeId: string }[],
  overrides: Parameters<typeof makeEngine>[0] = {},
) =>
  makeEngine({
    map: makeFloorMap(16, 16),
    missionType: MissionType.ExtractArtifacts,
    squadConfig: { soldiers: squad, inventory: {} },
    ...overrides,
  })
    .getState()
    .objectives.filter((o) => o.carryRequired).length;

describe("Search & Recover places no more artifacts than deployed soldiers", () => {
  it.each([
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 3],
  ])("%i soldiers get %i artifacts", (squad, expected) => {
    expect(artifactCount(soldiers(squad))).toBe(expected);
  });

  it("does not count a VIP as a carrier", () => {
    expect(artifactCount(soldiers(1, 1))).toBe(1);
  });

  it("caps a Boss node", () => {
    expect(artifactCount(soldiers(1), { nodeType: "Boss" })).toBe(1);
  });

  it("keeps one artifact when nobody is deployed", () => {
    expect(artifactCount([])).toBe(1);
  });

  it("caps the artifacts that a map defines itself", () => {
    const map = makeFloorMap(16, 16, {
      objectives: [0, 1, 2].map((i) => ({
        id: `artifact-${i}`,
        kind: "Recover" as const,
        targetCell: { x: 10, y: 3 + i },
      })),
    });
    expect(artifactCount(soldiers(2), { map })).toBe(2);
  });

  it.each([1, 2])("can be won from the start with a squad of %i", (squad) => {
    const result = runCase(
      parseCase(
        `mission=ExtractArtifacts,node=none,gen=Procedural,size=8,squad=${squad},seed=1,player=ai`,
      ),
    );
    expect(result.violations.filter((v) => v.kind === "unwinnable")).toEqual([]);
  });
});
