// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { MenuController } from "@src/renderer/MenuController";
import { UnitState } from "@src/shared/types";

describe("greyed-out menu options", () => {
  it("ignores the key of a greyed-out Extract (voidlock-t0hhh)", () => {
    const client = { applyCommand: vi.fn() };
    const menu = new MenuController(client as any);
    const state: any = {
      map: { width: 4, height: 4, extraction: { x: 3, y: 3 } },
      gridState: new Uint8Array(16),
      units: [{ id: "u1", state: UnitState.Idle, pos: { x: 0.5, y: 0.5 } }],
      enemies: [],
      objectives: [],
      squadInventory: {},
    };

    menu.handleMenuInput("5", state);
    expect(menu.menuState).toBe("ACTION_SELECT");
    expect(menu.selection.pendingAction).toBeFalsy();
  });
});
