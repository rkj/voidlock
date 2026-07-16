import { describe, it, expect } from "vitest";
import type { MoveCommand, OpenDoorCommand, PickupCommand } from "@src/shared/types";
import { CommandType } from "@src/shared/types";
import {
  asUnitId,
  asDoorId,
  asLootId,
  asItemId,
  asEnemyId,
} from "@src/shared/types/ids";
import { CommandBuilder } from "@src/renderer/controllers/CommandBuilder";
import { asWorldPos } from "@src/shared/types/geometry";

describe("regression voidlock-i90fj: branded entity ids", () => {
  it("mint helpers are identity at runtime", () => {
    expect(asUnitId("s1")).toBe("s1");
    expect(asEnemyId("e1")).toBe("e1");
    expect(asDoorId("door-1")).toBe("door-1");
    expect(asItemId("stimpack")).toBe("stimpack");
    expect(asLootId("loot-1")).toBe("loot-1");
  });

  it("rejects swapped id kinds at compile time", () => {
    const doorId = asDoorId("door-1");
    const unitId = asUnitId("s1");
    const lootId = asLootId("loot-1");

    const ok: OpenDoorCommand = {
      type: CommandType.OPEN_DOOR,
      unitIds: [unitId],
      doorId,
    };
    expect(ok.doorId).toBe("door-1");

    const swappedDoor: OpenDoorCommand = {
      type: CommandType.OPEN_DOOR,
      unitIds: [unitId],
      // @ts-expect-error a unit id must not be accepted as a door id
      doorId: unitId,
    };
    expect(swappedDoor).toBeDefined();

    const swappedUnits: MoveCommand = {
      type: CommandType.MOVE_TO,
      // @ts-expect-error a door id must not be accepted as a unit id
      unitIds: [doorId],
      target: asWorldPos({ x: 0, y: 0 }),
    };
    expect(swappedUnits).toBeDefined();

    const swappedLoot: PickupCommand = {
      type: CommandType.PICKUP,
      unitIds: [unitId],
      // @ts-expect-error a unit id must not be accepted as a loot id
      lootId: unitId,
    };
    expect(swappedLoot).toBeDefined();

    // Raw strings are not accepted either; they must be minted.
    const rawString: MoveCommand = {
      type: CommandType.MOVE_TO,
      // @ts-expect-error bare strings must be minted via asUnitId
      unitIds: ["s1"],
      target: asWorldPos({ x: 0, y: 0 }),
    };
    expect(rawString).toBeDefined();

    // Silence unused-variable lint for the loot id used above.
    expect(lootId).toBe("loot-1");
  });

  it("CommandBuilder mints ids at the UI boundary", () => {
    const cmd = CommandBuilder.build(
      {
        action: CommandType.PICKUP,
        itemId: null,
        targetId: "loot-7",
        mode: null,
        label: "Pick Up",
        targetLocation: null,
        isShiftHeld: false,
      },
      ["s1", "s2"],
    );

    expect(cmd).toEqual({
      type: CommandType.PICKUP,
      unitIds: ["s1", "s2"],
      lootId: "loot-7",
      label: "Pick Up",
      queue: false,
    });
  });
});
