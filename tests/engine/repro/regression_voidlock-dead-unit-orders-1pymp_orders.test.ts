import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import type { Command, UnitId } from "@src/shared/types";
import { CommandType, UnitState } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";

describe("voidlock-dead-unit-orders-1pymp: orders to dead or extracted units", () => {
  const orders = (unitIds: UnitId[]): Command[] => [
    { type: CommandType.STOP, unitIds },
    { type: CommandType.MOVE_TO, unitIds, target: cellCenter({ x: 5, y: 5 }) },
    { type: CommandType.EXPLORE, unitIds },
    { type: CommandType.OVERWATCH_POINT, unitIds, target: cellCenter({ x: 5, y: 5 }) },
    { type: CommandType.STOP, unitIds, queue: true },
  ];

  it.each([
    [UnitState.Extracted, 100],
    [UnitState.Dead, 0],
  ])("leaves a %s unit as it was", (state, hp) => {
    const engine = makeEngine({
      squadConfig: {
        soldiers: [{ archetypeId: "assault" }, { archetypeId: "medic" }],
        inventory: {},
      },
    });
    const id = engine.getRawState().units[0].id;
    engine.updateUnit(id, {
      state,
      hp,
      activeCommand: undefined,
      commandQueue: [],
    });
    const before = { ...engine.getRawState().units[0] };

    for (const cmd of orders([id])) {
      engine.applyCommand(cmd);
      expect(engine.getRawState().units[0]).toEqual(before);
    }
  });
});
