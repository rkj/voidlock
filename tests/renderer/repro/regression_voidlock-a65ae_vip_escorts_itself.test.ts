/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi } from "vitest";
import { MenuController } from "@src/renderer/MenuController";
import type { GameClient } from "@src/client/GameClient";
import {
  createMockGameState,
  createMockUnit,
} from "@tests/helpers/MockFactory";
import { asUnitId } from "@src/shared/types/ids";
import { markCellVisible } from "@src/shared/VisibilityUtils";

describe("regression voidlock-a65ae: the VIP could be told to escort itself", () => {
  const state = createMockGameState({
    status: "Playing",
    // The engine spawns the VIP before the marines.
    units: [
      createMockUnit({ id: asUnitId("vip"), archetypeId: "vip", pos: { x: 1.5, y: 1.5 } }),
      createMockUnit({ id: asUnitId("s1"), pos: { x: 2.5, y: 1.5 } }),
      createMockUnit({ id: asUnitId("s2"), pos: { x: 3.5, y: 1.5 } }),
    ],
  });
  markCellVisible(state, 1, 1);

  it.each([
    ["1", ["s1"]],
    ["2", ["s2"]],
    ["3", ["s1", "s2"]],
  ])("sends option %s to the soldiers it names", (option, expected) => {
    const applyCommand = vi.fn();
    const menu = new MenuController({ applyCommand } as Partial<GameClient> as GameClient);
    menu.handleMenuInput("1", state); // Orders
    menu.handleMenuInput("4", state); // Escort
    menu.getRenderableState(state); // builds the target list
    menu.handleMenuInput("1", state); // the VIP
    const listed = menu
      .getRenderableState(state)
      .options.find((o) => o.key === option);
    expect(listed?.dataAttributes?.["unit-id"]).not.toBe("vip");

    menu.handleMenuInput(option, state);

    expect(applyCommand).toHaveBeenCalledWith(
      expect.objectContaining({ unitIds: expected, targetId: "vip" }),
    );
  });
});
