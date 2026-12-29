import { expect, it, vi } from "vitest";
import type { GameClient } from "@src/client/GameClient";
import { MenuController } from "@src/renderer/MenuController";
import { asUnitId, CommandType } from "@src/shared/types";
import { createMockGameState, createMockUnit } from "@tests/helpers/MockFactory";

it("voidlock-cfbdg: the VIP has a letter and soldier 2 still gets the medkit", () => {
  const applyCommand = vi.fn();
  const menu = new MenuController({ applyCommand } as unknown as GameClient);
  const state = createMockGameState({
    units: [
      createMockUnit({ id: asUnitId("vip"), archetypeId: "vip", tacticalNumber: 1 }),
      createMockUnit({ id: asUnitId("tyler"), tacticalNumber: 1 }),
      createMockUnit({ id: asUnitId("selby"), tacticalNumber: 2 }),
    ],
    squadInventory: { medkit: 2 },
  });

  menu.handleMenuInput("3", state);
  menu.handleMenuInput("1", state);
  const units = menu.getRenderableState(state).options;
  expect(units.find((option) => option.dataAttributes?.["unit-id"] === "vip")?.key).toBe("V");
  menu.handleMenuInput("2", state);
  expect(applyCommand).toHaveBeenLastCalledWith(expect.objectContaining({
    type: CommandType.USE_ITEM, unitIds: ["selby"],
  }));
});

it("voidlock-cfbdg: choosing a VIP from Pickup issues an escort order from a soldier", () => {
  const applyCommand = vi.fn();
  const menu = new MenuController({ applyCommand } as unknown as GameClient);
  const state = createMockGameState({
    units: [
      createMockUnit({ id: asUnitId("vip"), archetypeId: "vip", tacticalNumber: 1 }),
      createMockUnit({ id: asUnitId("selby"), tacticalNumber: 2 }),
    ],
    objectives: [{ id: "obj-escort", kind: "Escort", state: "Pending", visible: true, targetCell: { x: 5, y: 5 } }],
  });

  menu.selectUnit("vip");
  menu.handleMenuInput("4", state);
  menu.handleMenuInput("1", state);
  expect(menu.menuState).toBe("UNIT_SELECT");
  expect(menu.getRenderableState(state).options.map((option) => option.key)).toEqual(["2", "0"]);
  menu.handleMenuInput("2", state);
  expect(applyCommand).toHaveBeenLastCalledWith(expect.objectContaining({
    type: CommandType.ESCORT_UNIT, unitIds: ["selby"], targetId: "vip",
  }));
});
