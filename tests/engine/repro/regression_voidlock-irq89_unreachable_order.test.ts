import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeCorridorMap } from "@tests/helpers/MapFactory";
import { CommandType } from "@src/shared/types";
import { asLootId } from "@src/shared/types/ids";
import { cellCenter } from "@src/shared/types/geometry";

// A wall between cells 1 and 2 makes the far half of the corridor unreachable
function setup() {
  const engine = makeEngine({
    map: makeCorridorMap(4, {
      squadSpawn: { x: 0, y: 0 },
      walls: [{ p1: { x: 2, y: 0 }, p2: { x: 2, y: 1 } }],
    }),
    squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    agentControlEnabled: false,
  });
  return { engine, unitId: engine.getRawState().units[0].id };
}

describe("voidlock-irq89 [A28]: unreachable pickup and extract orders", () => {
  it.each([CommandType.PICKUP, CommandType.EXTRACT] as const)(
    "lets the queued order run after an unreachable %s",
    (type) => {
      const { engine, unitId } = setup();
      engine.setLoot([
        { id: "loot-1", itemId: "scrap_crate", pos: { x: 3.5, y: 0.5 } },
      ]);
      engine.applyCommand(
        type === CommandType.PICKUP
          ? { type, unitIds: [unitId], lootId: asLootId("loot-1") }
          : { type, unitIds: [unitId] },
      );
      engine.applyCommand({
        type: CommandType.MOVE_TO,
        unitIds: [unitId],
        target: cellCenter({ x: 1, y: 0 }),
        queue: true,
      });
      engine.update(4000);

      const unit = engine.getRawState().units[0];
      expect(Math.floor(unit.pos.x)).toBe(1);
      expect(unit.commandQueue).toEqual([]);
    },
  );
});
