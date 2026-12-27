import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { CommandType, UnitState } from "@src/shared/types";
import { asItemId } from "@src/shared/types/ids";

describe("voidlock-zwvgv: Explore ends a timed action cleanly", () => {
  it("leaves no channeling record behind a cancelled medkit", () => {
    const engine = makeEngine({
      squadConfig: {
        soldiers: [{ archetypeId: "assault" }],
        inventory: { medkit: 1 },
      },
    });
    const id = engine.getState().units[0].id;
    engine.updateUnit(id, { hp: 10 });
    engine.applyCommand({
      type: CommandType.USE_ITEM,
      unitIds: [id],
      itemId: asItemId("medkit"),
    });
    expect(engine.getState().units[0].state).toBe(UnitState.Channeling);

    engine.applyCommand({ type: CommandType.EXPLORE, unitIds: [id] });

    expect(engine.getState().units[0].channeling).toBeUndefined();
  });
});
