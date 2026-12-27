import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { CommandType, asItemId } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";

describe("voidlock-shared-inventory-8s4ae: the engine owns its inventory", () => {
  it("does not spend from the config it was given", () => {
    const inventory = { frag_grenade: 2 };
    const engine = makeEngine({
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory },
    });

    engine.applyCommand({
      type: CommandType.USE_ITEM,
      unitIds: [],
      itemId: asItemId("frag_grenade"),
      target: cellCenter({ x: 5, y: 5 }),
    });

    expect(engine.getRawState().squadInventory.frag_grenade).toBe(1);
    expect(inventory.frag_grenade).toBe(2);
  });
});
