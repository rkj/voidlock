import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeCorridorMap } from "@tests/helpers/MapFactory";
import { CommandType, UnitState, type Command } from "@src/shared/types";
import { asItemId, asLootId, type UnitId } from "@src/shared/types/ids";
import { cellCenter } from "@src/shared/types/geometry";

/** A soldier applying a medkit, and the same soldier's next order. */
function orderWhileHealing(order: (unitId: UnitId) => Command) {
  const engine = makeEngine({
    map: makeCorridorMap(8, { squadSpawn: { x: 0, y: 0 } }),
    squadConfig: {
      soldiers: [{ archetypeId: "assault" }],
      inventory: { medkit: 1, frag_grenade: 1 },
    },
    agentControlEnabled: false,
  });
  const unit = () => engine.getRawState().units[0];
  const unitId = unit().id;
  unit().hp = 10;

  engine.applyCommand({
    type: CommandType.USE_ITEM,
    unitIds: [unitId],
    itemId: asItemId("medkit"),
  });
  engine.update(160);
  expect(unit().state).toBe(UnitState.Channeling);

  engine.applyCommand(order(unitId));
  for (let tick = 0; tick < 625; tick++) engine.update(16);

  return { unit: unit(), inventory: engine.getRawState().squadInventory };
}

const orders: [string, (unitId: UnitId) => Command][] = [
  [
    "a pickup of loot that is gone",
    (unitId) => ({
      type: CommandType.PICKUP,
      unitIds: [unitId],
      lootId: asLootId("no-such-loot"),
    }),
  ],
  [
    "a grenade throw",
    (unitId) => ({
      type: CommandType.USE_ITEM,
      unitIds: [unitId],
      itemId: asItemId("frag_grenade"),
      target: cellCenter({ x: 6, y: 0 }),
    }),
  ],
  [
    "handing control to the AI",
    (unitId) => ({ type: CommandType.RESUME_AI, unitIds: [unitId] }),
  ],
];

describe("voidlock-rmyj9: an order that does not stop the channel leaves its item order", () => {
  it.each(orders)("still uses the medkit after %s", (_name, order) => {
    const { unit, inventory } = orderWhileHealing(order);

    expect(inventory.medkit).toBe(0);
    expect(unit.hp).toBeGreaterThan(10);
    expect(unit.channeling).toBeUndefined();
    expect(unit.activeCommand).toBeUndefined();
    expect(unit.commandQueue).toEqual([]);
    expect(unit.aiEnabled).toBe(true);
  });

  it("still cancels the medkit when the soldier is told to stop", () => {
    const { unit, inventory } = orderWhileHealing((unitId) => ({
      type: CommandType.STOP,
      unitIds: [unitId],
    }));

    expect(inventory.medkit).toBe(1);
    expect(unit.hp).toBe(10);
    expect(unit.channeling).toBeUndefined();
  });
});
