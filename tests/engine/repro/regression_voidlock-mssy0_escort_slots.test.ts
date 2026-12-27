import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockUnit } from "@tests/helpers/MockFactory";
import { FormationManager } from "@src/engine/managers/FormationManager";
import { GameGrid } from "@src/engine/GameGrid";
import { CommandType } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";

// A corridor (column 1) beside a sealed room (column 2): the floor to the
// principal's right cannot be reached from where they stand.
const corridor = () =>
  makeFloorMap(3, 6, {
    walls: Array.from({ length: 6 }, (_, y) => ({
      p1: { x: 2, y },
      p2: { x: 2, y: y + 1 },
    })),
    spawnPoints: [],
    extraction: { x: 0, y: 0 },
  });

const unit = (id: string, x: number, y: number) =>
  createMockUnit({ id: asUnitId(id), pos: { x, y } });

describe("escort formation", () => {
  it("keeps every slot within reach of the principal", () => {
    const principal = unit("vip", 1.5, 3.5);
    const escorts = ["a", "b", "c", "d"].map((id) => unit(id, 1.5, 4.5));
    const slots = new FormationManager().assignEscortRoles(
      escorts,
      principal,
      new GameGrid(corridor()),
    );
    for (const slot of slots.values()) {
      expect(slot.targetCell.x).toBeLessThan(2);
    }
  });

  it("hands escorts back to the AI when the principal is gone", () => {
    const engine = makeEngine({ map: corridor(), agentControlEnabled: false });
    engine.clearUnits();
    engine.clearEnemies();
    engine.addUnit(unit("vip", 1.5, 1.5));
    engine.addUnit(unit("guard", 1.5, 4.5));
    engine.applyCommand({
      type: CommandType.ESCORT_UNIT,
      unitIds: [asUnitId("guard")],
      targetId: asUnitId("vip"),
    });
    engine.update(100);
    engine.updateUnit("vip", { hp: 0 });
    for (let i = 0; i < 5; i++) engine.update(100);

    const guard = engine.getState().units.find((u) => u.id === "guard");
    expect(guard?.activeCommand).toBeUndefined();
    expect(guard?.targetPos).toBeUndefined();
    expect(guard?.aiEnabled).not.toBe(false);
  });
});
