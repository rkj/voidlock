import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeCorridorMap } from "@tests/helpers/MapFactory";
import { CommandType } from "@src/shared/types";
import { asLootId } from "@src/shared/types/ids";

function setup() {
  const engine = makeEngine({
    map: makeCorridorMap(8, { squadSpawn: { x: 0, y: 0 } }),
    squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    agentControlEnabled: false,
  });
  return { engine, unitId: engine.getRawState().units[0].id };
}

describe("voidlock-vo6x4: a pickup whose target is gone must not block the queue", () => {
  it("drops the order and resumes the AI when the item disappears", () => {
    const { engine, unitId } = setup();
    engine.setLoot([
      { id: "loot-1", itemId: "scrap_crate", pos: { x: 6.5, y: 0.5 } },
    ]);
    engine.applyCommand({
      type: CommandType.PICKUP,
      unitIds: [unitId],
      lootId: asLootId("loot-1"),
    });
    engine.update(320);
    engine.setLoot([]);
    engine.update(320);

    const unit = engine.getRawState().units[0];
    expect(unit.activeCommand).toBeUndefined();
    expect(unit.targetPos).toBeUndefined();
    expect(unit.commandQueue).toEqual([]);
    expect(unit.aiEnabled).toBe(true);
  });

  it("drops an order for an id that does not exist", () => {
    const { engine, unitId } = setup();
    engine.applyCommand({
      type: CommandType.PICKUP,
      unitIds: [unitId],
      lootId: asLootId("no-such-loot"),
    });
    engine.update(320);

    const unit = engine.getRawState().units[0];
    expect(unit.activeCommand).toBeUndefined();
    expect(unit.aiEnabled).toBe(true);
  });
});
