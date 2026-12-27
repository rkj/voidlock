import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockUnit } from "@tests/helpers/MockFactory";
import { MissionType, UnitState } from "@src/shared/types";
import type { Objective } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";

// Once every living soldier carries an artifact and another is still on the
// floor, the mission is lost: the survivors leave with what they have.

const artifact = (id: string, cell?: { x: number; y: number }): Objective => ({
  id,
  kind: "Recover",
  state: "Pending",
  targetCell: cell,
  carryRequired: true,
  visible: true,
});

const disk: Objective = {
  id: "obj-1",
  kind: "Recover",
  state: "Pending",
  targetCell: { x: 9, y: 0 },
  carryRequired: false,
  visible: true,
};

function run(objectives: Objective[], seconds: number) {
  const engine = makeEngine({
    map: makeFloorMap(10, 10, { spawnPoints: [], extraction: { x: 0, y: 9 } }),
    missionType: MissionType.ExtractArtifacts,
  });
  engine.clearUnits();
  engine.clearEnemies();
  ["u1", "u2"].forEach((id, i) => {
    engine.addUnit(
      createMockUnit({
        id: asUnitId(id),
        pos: { x: 4.5, y: 4.5 + i },
        aiEnabled: true,
        carriedObjectiveId: `artifact-${i}`,
      }),
    );
  });
  const raw = engine as unknown as { state: { objectives: Objective[] } };
  raw.state.objectives = objectives;
  engine.revealCells(
    Array.from({ length: 100 }, (_, i) => `${i % 10},${Math.floor(i / 10)}`),
  );
  for (let i = 0; i < seconds * 10; i++) engine.update(100);
  return engine.getState();
}

describe("voidlock-w4sqo: survivors with full hands leave", () => {
  it("heads for extraction instead of finishing a lost mission", () => {
    const state = run(
      [
        artifact("artifact-0"),
        artifact("artifact-1"),
        artifact("artifact-2", { x: 9, y: 9 }),
        { ...disk },
      ],
      60,
    );
    expect(state.units.map((u) => u.state)).toEqual([
      UnitState.Extracted,
      UnitState.Extracted,
    ]);
    expect(state.objectives.find((o) => o.id === "obj-1")?.state).toBe(
      "Pending",
    );
  });

  it("still collects the last disk when every artifact is in hand", () => {
    const state = run(
      [artifact("artifact-0"), artifact("artifact-1"), { ...disk }],
      60,
    );
    expect(state.objectives.find((o) => o.id === "obj-1")?.state).toBe(
      "Completed",
    );
  });
});
