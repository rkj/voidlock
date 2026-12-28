/**
 * voidlock-aw38p: an objective assigned to a soldier who is escorting the artifact carrier was
 * never acted on: the escort keeps to the carrier, and the carrier, who leads
 * the way, left the hive to the soldier it was assigned to. Everyone stood.
 */
import { describe, it, expect } from "vitest";
import { MissionType } from "@src/shared/types";
import { asEnemyId } from "@src/shared/types/ids";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy } from "@tests/helpers/MockFactory";
import { ItemDistributionService } from "@src/engine/managers/ItemDistributionService";

function setup() {
  const engine = makeEngine({
    map: makeFloorMap(16, 3, {
      spawnPoints: [],
      extraction: { x: 0, y: 0 },
      squadSpawns: [{ x: 1, y: 1 }],
      objectives: [
        {
          id: "artifact-0",
          kind: "Recover",
          targetCell: { x: 2, y: 1 },
          carryRequired: true,
        },
        { id: "hive", kind: "Kill", targetEnemyId: "hive-1" },
      ],
    }),
    missionType: MissionType.ExtractArtifacts,
    squadConfig: {
      soldiers: [{ archetypeId: "scout" }, { archetypeId: "assault" }],
      inventory: {},
    },
  });
  engine.clearEnemies();
  engine.addEnemy(
    createMockEnemy({ id: asEnemyId("hive-1"), pos: { x: 14.5, y: 1.5 }, hp: 1000 }),
  );
  const state = engine.getRawState();
  const [carrier, escort] = state.units;
  carrier.carriedObjectiveId = "artifact-0";
  // The escort stands between the carrier and the hive, nearer to it
  escort.pos = { ...escort.pos, x: carrier.pos.x + 1 };
  // The mission adds artifacts of its own; leave the carried one and the hive
  state.objectives = state.objectives.filter(
    (o) => o.id === "artifact-0" || o.id === "hive",
  );
  state.objectives.forEach((o) => (o.visible = true));
  return { engine, carrier, escort };
}

describe("a carrier leads the squad to an objective that is left", () => {
  it("assigns it to the carrier, not to an escort", () => {
    const { engine, carrier } = setup();
    const assigned = new ItemDistributionService()
      .updateItemAssignments(engine.getRawState(), new Map())
      .get("hive");

    expect(assigned).toBe(carrier.id);
  });

  it("walks there", () => {
    const { engine } = setup();
    const start = engine.getRawState().units[0].pos.x;
    for (let tick = 0; tick < 200; tick++) engine.update(16);

    const [carrier, escort] = engine.getRawState().units;
    expect(carrier.pos.x).toBeGreaterThan(start + 1);
    expect(Math.abs(carrier.pos.x - escort.pos.x)).toBeLessThan(5);
  });
});
