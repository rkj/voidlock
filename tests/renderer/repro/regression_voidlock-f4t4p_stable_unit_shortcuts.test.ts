import { expect, it, vi } from "vitest";
import type { GameClient } from "@src/client/GameClient";
import { MenuController } from "@src/renderer/MenuController";
import { asUnitId, UnitState } from "@src/shared/types";
import { createMockGameState, createMockUnit } from "@tests/helpers/MockFactory";

it("voidlock-f4t4p: losing a soldier keeps every surviving shortcut and the All Units key", () => {
  const applyCommand = vi.fn();
  const client = { applyCommand };
  const controller = new MenuController(client as unknown as GameClient);
  const state = createMockGameState({
    units: ["one", "two", "three"].map((id) => createMockUnit({ id: asUnitId(id) })),
  });
  controller.handleMenuInput("2", state);
  controller.handleMenuInput("1", state);
  const keys = () => controller.getRenderableState(state).options.map((option) => option.key);
  expect(keys()).toEqual(["1", "2", "3", "4", "0"]);

  state.units[1].state = UnitState.Dead;
  controller.update(state);
  expect(keys()).toEqual(["1", "3", "4", "0"]);
  controller.handleMenuInput("2", state);
  expect(applyCommand).not.toHaveBeenCalled();
  controller.handleMenuInput("4", state);
  expect(applyCommand).toHaveBeenCalledWith(expect.objectContaining({ unitIds: ["one", "three"] }));
});
