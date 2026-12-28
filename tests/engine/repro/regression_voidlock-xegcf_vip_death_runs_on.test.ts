import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockUnit } from "@tests/helpers/MockFactory";
import { MissionType, UnitState } from "@src/shared/types";
import type { Unit } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";

// A VIP's death lost the mission on the spot, with soldiers still standing on
// the ship. The mission now runs until they are all dead or out
// (docs/spec/mission.md).

const VIP = asUnitId("vip");
const SOLDIER = asUnitId("soldier");

function setup(soldier: Partial<Unit> = {}) {
  const engine = makeEngine({
    map: makeFloorMap(10, 1, {
      spawnPoints: [],
      extraction: { x: 0, y: 0 },
      objectives: [{ id: "obj-escort", kind: "Escort" }],
    }),
    missionType: MissionType.EscortVIP,
  });
  engine.clearUnits();
  engine.clearEnemies();
  engine.addUnit(
    createMockUnit({
      id: VIP,
      archetypeId: "vip",
      pos: { x: 9.5, y: 0.5 },
      aiEnabled: false,
    }),
  );
  engine.addUnit(
    createMockUnit({ id: SOLDIER, pos: { x: 6.5, y: 0.5 }, ...soldier }),
  );
  engine.getRawState().units.find((u) => u.id === VIP)!.hp = 0;
  engine.update(16);
  return engine;
}

const soldierOf = (engine: ReturnType<typeof setup>) =>
  engine.getState().units.find((u) => u.id === SOLDIER)!;
const escort = (engine: ReturnType<typeof setup>) =>
  engine.getState().objectives.find((o) => o.kind === "Escort")!;

describe("voidlock-xegcf: the VIP dies with a soldier still on the ship", () => {
  it("fails the objective and keeps the mission running", () => {
    const engine = setup({ aiEnabled: false });

    for (let i = 0; i < 600; i++) engine.update(16);

    expect(escort(engine).state).toBe("Failed");
    expect(engine.getState().status).toBe("Playing");
  });

  it("is lost once the AI squad has left, and the soldier survives it", () => {
    const engine = setup();

    for (let i = 0; i < 2000; i++) engine.update(16);

    expect(soldierOf(engine).state).toBe(UnitState.Extracted);
    expect(escort(engine).state).toBe("Failed");
    expect(engine.getState().status).toBe("Lost");
  });
});
