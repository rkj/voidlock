import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { MissionType, UnitState } from "@src/shared/types";

function setup() {
  const engine = makeEngine({
    map: makeFloorMap(24, 1, {
      spawnPoints: [],
      squadSpawn: { x: 0, y: 0 },
      extraction: { x: 1, y: 0 },
    }),
    squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    seed: 123,
    missionType: MissionType.EscortVIP,
  });
  const vip = engine.getRawState().units.find((u) => u.archetypeId === "vip");
  if (!vip) throw new Error("no VIP spawned");
  engine.updateUnit(vip.id, { pos: { x: 23.5, y: 0.5 } });
  return { engine, vipId: vip.id };
}

describe("voidlock-ncgne: a VIP cannot keep a mission running after the squad is gone", () => {
  it("loses once the last soldier is dead", () => {
    const { engine } = setup();
    const soldier = engine
      .getRawState()
      .units.find((u) => u.archetypeId !== "vip");
    if (!soldier) throw new Error("no soldier spawned");
    engine.updateUnit(soldier.id, { hp: 0 });
    engine.update(96);

    expect(engine.getRawState().status).toBe("Lost");
  });

  it.each([UnitState.Dead, UnitState.Extracted])(
    "loses when the last soldier is %s and a rescued VIP is still aboard",
    (soldierState) => {
      const { engine, vipId } = setup();
      const soldier = engine
        .getRawState()
        .units.find((u) => u.archetypeId !== "vip");
      if (!soldier) throw new Error("no soldier spawned");

      // Rescue through proximity, far from extraction.
      engine.updateUnit(soldier.id, { pos: { x: 22.5, y: 0.5 } });
      engine.update(16);
      expect(engine.getRawState().units.find((u) => u.id === vipId)?.awaitingRescue)
        .toBe(false);
      expect(engine.getRawState().status).toBe("Playing");

      if (soldierState === UnitState.Dead) {
        engine.updateUnit(soldier.id, { hp: 0 });
      } else {
        engine.updateUnit(soldier.id, { state: UnitState.Extracted });
      }
      engine.update(16);

      const state = engine.getRawState();
      expect(state.units.find((u) => u.id === soldier.id)?.state).toBe(soldierState);
      expect(state.units.find((u) => u.id === vipId)?.hp).toBeGreaterThan(0);
      expect(state.objectives[0].state).toBe("Pending");
      expect(state.status).toBe("Lost");
    },
  );

  it("sends the squad to the VIP instead of leaving without them", () => {
    const { engine, vipId } = setup();
    engine.update(120000);

    const state = engine.getRawState();
    expect(state.units.find((u) => u.id === vipId)?.state).toBe("Extracted");
    expect(state.status).toBe("Won");
  });
});
