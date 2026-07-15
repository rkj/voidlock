import { asUnitId } from "@src/shared/types/ids";
import { describe, it, expect } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory as MapGenerator } from "@src/engine/map/MapFactory";
import { UnitState, SquadConfig, AIProfile } from "@src/shared/types";
import { countDiscoveredCells } from "@src/shared/VisibilityUtils";

describe("Exploration Efficiency Regression (ICWK)", () => {
  const seed = 123;
  const squad: SquadConfig = {
    soldiers: [{ archetypeId: "assault" }],
    inventory: {},
  };

  it("should explore the map efficiently (closest first)", () => {
    const asciiMap = `
+-+-+-+-+
|P      |
+       +
|       |
+       +
|       |
+       +
|      E|
+-+-+-+-+
`.trim();
    const map = MapGenerator.fromAscii(asciiMap);

    map.objectives = [
      {
        id: "obj_explore",
        kind: "Recover",
        targetCell: { x: 99, y: 99 },
      },
    ];

    const engine = new CoreEngine({
      map: map,
      seed: seed,
      squadConfig: squad,
      agentControlEnabled: true,
      debugOverlayEnabled: false
    });
    engine.clearUnits();
    // @ts-ignore
    engine.addUnit({
      id: asUnitId("u1"),
      archetypeId: "assault",
      pos: { x: 0.5, y: 0.5 },
      hp: 100,
      maxHp: 100,
      state: UnitState.Idle,
      stats: {
        damage: 10,
        fireRate: 100,
        accuracy: 1000,
        soldierAim: 90,
        equipmentAccuracyBonus: 0,
        attackRange: 1,
        speed: 20,
      },
      aiProfile: AIProfile.STAND_GROUND,
      commandQueue: [],
      kills: 0,
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
    });

    const totalFloorCount = map.cells.filter((c) => c.type === "Floor").length;
    const maxTicks = 1000;
    const dt = 100;

    for (let t = 0; t < maxTicks; t++) {
      engine.update(dt);
      const state = engine.getState();
      if (countDiscoveredCells(state) >= totalFloorCount) {
        break;
      }
    }

    const discoveredCount = countDiscoveredCells(engine.getState());
    expect(discoveredCount).toBe(totalFloorCount);
  });
});
