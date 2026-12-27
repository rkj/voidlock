import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy } from "@tests/helpers/MockFactory";
import { CommandType, UnitState } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";

describe("voidlock-9vj1d [A29]: a blocked step that is not a door is replanned", () => {
  it("replans a manual move whose next cell is no longer adjacent", () => {
    const engine = makeEngine({
      map: makeFloorMap(10, 10, { spawnPoints: [], squadSpawn: { x: 0, y: 0 } }),
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
      agentControlEnabled: false,
    });
    const unitId = engine.getRawState().units[0].id;
    engine.applyCommand({
      type: CommandType.MOVE_TO,
      unitIds: [unitId],
      target: cellCenter({ x: 8, y: 0 }),
    });
    engine.update(160);
    // Displace the unit while it keeps the old path
    engine.updateUnit(unitId, { pos: { x: 0.5, y: 5.5 } });
    engine.update(30000);

    const unit = engine.getRawState().units[0];
    expect(Math.floor(unit.pos.x)).toBe(8);
    expect(Math.floor(unit.pos.y)).toBe(0);
    expect(unit.state).toBe(UnitState.Idle);
  });

  it("does not leave an enemy waiting at a step it can never take", () => {
    const engine = makeEngine({
      map: makeFloorMap(10, 10, { spawnPoints: [] }),
    });
    const enemy = createMockEnemy({
      pos: { x: 0.5, y: 0.5 },
      path: [{ x: 5, y: 5 }],
      targetPos: { x: 5.5, y: 5.5 },
      state: UnitState.Moving,
    });
    engine.addEnemy(enemy);
    engine.update(5000);

    const after = engine.getRawState().enemies[0];
    expect(after.state).not.toBe(UnitState.WaitingForDoor);
    expect(after.pos).not.toEqual({ x: 0.5, y: 0.5 });
  });
});
