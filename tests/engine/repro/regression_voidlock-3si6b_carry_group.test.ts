import { describe, it, expect } from "vitest";
import { MissionType, UnitState } from "@src/shared/types";
import type { ArchetypeId, Unit } from "@src/shared/types";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { ItemDistributionService } from "@src/engine/managers/ItemDistributionService";
import { AI } from "@src/engine/config/GameConstants";
import { MathUtils } from "@src/shared/utils/MathUtils";

const SQUAD: ArchetypeId[] = ["assault", "medic", "scout", "heavy"];

// Search & Recover adds three artifacts of its own; four soldiers leave one
// with free hands, which should be the Heavy.
function run(seed: number) {
  const engine = makeEngine({
    seed,
    map: makeFloorMap(16, 8, {
      spawnPoints: [],
      extraction: { x: 0, y: 0 },
      squadSpawns: [{ x: 1, y: 1 }],
    }),
    missionType: MissionType.ExtractArtifacts,
    squadConfig: {
      soldiers: SQUAD.map((archetypeId) => ({ archetypeId })),
      inventory: {},
    },
  });
  engine.clearEnemies();

  const onMap = (u: Unit) => u.state !== UnitState.Extracted;
  const carriers = new Set<string>();
  /** Furthest a carrier was from anyone, once every artifact was in hand. */
  let widest = 0;
  /** Furthest anyone still on the map was from extraction at the first exit. */
  let leftBehind: number | undefined;
  let allHeld = false;

  for (let t = 0; t < 4000 && engine.getState().status === "Playing"; t++) {
    engine.update(100);
    const state = engine.getState();
    const units = state.units.filter(onMap);
    const holders = units.filter((u) => u.carriedObjectiveId);
    for (const u of holders) carriers.add(u.archetypeId);
    allHeld ||= holders.length === state.objectives.length;

    if (leftBehind === undefined && units.length < SQUAD.length) {
      const exit = state.map.extraction ?? { x: 0, y: 0 };
      leftBehind = Math.max(
        0,
        ...units.map((u) =>
          MathUtils.getDistance(u.pos, { x: exit.x + 0.5, y: exit.y + 0.5 }),
        ),
      );
    }
    if (!allHeld) continue;
    for (const carrier of holders) {
      const others = units.filter((u) => u.id !== carrier.id);
      if (others.length === 0) continue;
      widest = Math.max(
        widest,
        Math.min(
          ...others.map((u) => MathUtils.getDistance(u.pos, carrier.pos)),
        ),
      );
    }
  }
  return { status: engine.getState().status, carriers, widest, leftBehind };
}

describe("voidlock-3si6b: a Search & Recover squad takes artifacts out together", () => {
  it.each([123, 1])(
    "leaves as a group, the Heavy empty-handed (seed %i)",
    (seed) => {
      const { status, carriers, widest, leftBehind } = run(seed);
      expect(status).toBe("Won");
      expect([...carriers].sort()).toEqual(["assault", "medic", "scout"]);
      expect(widest).toBeLessThanOrEqual(AI.ESCORT_RADIUS);
      expect(leftBehind).toBeLessThanOrEqual(AI.ESCORT_RADIUS);
    },
    60000,
  );

  it("does not give the Heavy an artifact while a lighter soldier is free", () => {
    const engine = makeEngine({
      map: makeFloorMap(16, 8, {
        spawnPoints: [],
        extraction: { x: 0, y: 0 },
        squadSpawns: [{ x: 1, y: 1 }],
        objectives: [
          {
            id: "artifact-0",
            kind: "Recover",
            targetCell: { x: 10, y: 1 },
            carryRequired: true,
          },
        ],
      }),
      missionType: MissionType.ExtractArtifacts,
      squadConfig: {
        soldiers: [{ archetypeId: "heavy" }, { archetypeId: "assault" }],
        inventory: {},
      },
      agentControlEnabled: false,
    });
    engine.revealCells(["10,1"]);
    engine.update(16);
    const state = engine.getRawState();
    const [heavy, assault] = state.units;
    heavy.pos = { x: 9.5, y: 1.5 };
    assault.pos = { x: 1.5, y: 1.5 };
    const give = () =>
      new ItemDistributionService()
        .updateItemAssignments(state, new Map())
        .get("artifact-0");

    expect(give()).toBe(assault.id);
    assault.hp = 0;
    expect(give()).toBe(heavy.id);
  });
});
