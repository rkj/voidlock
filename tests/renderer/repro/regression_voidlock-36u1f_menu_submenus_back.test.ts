/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MenuController } from "@src/renderer/MenuController";
import { InputManager } from "@src/renderer/InputManager";
import type { InputManagerConfig } from "@src/renderer/InputManager";
import type { GameClient } from "@src/client/GameClient";
import {
  createMockGameState,
  createMockUnit,
} from "@tests/helpers/MockFactory";
import { asUnitId } from "@src/shared/types/ids";
import { DISCOVERED_BIT } from "@src/shared/VisibilityUtils";

// Extract is offered only once the exit has been found.
const gridState = new Uint8Array(100);
gridState[0] = DISCOVERED_BIT;

const gameState = createMockGameState({
  status: "Playing",
  map: { width: 10, height: 10, cells: [], extraction: { x: 0, y: 0 } },
  gridState,
  units: [createMockUnit({ id: asUnitId("s1") })],
  squadInventory: { medkit: 1, mine: 1 },
});

/** Number keys leading from the action menu into each submenu. */
const PATHS: [string, string[]][] = [
  ["orders", ["1"]],
  ["move targets", ["1", "1"]],
  ["overwatch targets", ["1", "2"]],
  ["exploration units", ["1", "3"]],
  ["hold units", ["1", "5"]],
  ["engagement modes", ["2"]],
  ["engagement units", ["2", "1"]],
  ["items", ["3"]],
  ["item recipients", ["3", "1"]],
  ["pickup targets", ["4"]],
  ["extract units", ["5"]],
];

describe("regression voidlock-36u1f: submenus ignored the advertised Back keys", () => {
  let menu: MenuController;
  let input: InputManager;
  let abortMission: () => void;

  const press = (key: string) =>
    input.handleKeyDown(new KeyboardEvent("keydown", { key }));

  beforeEach(() => {
    menu = new MenuController({ applyCommand: vi.fn() } as Partial<GameClient> as GameClient);
    abortMission = vi.fn();
    const config: Partial<InputManagerConfig> = {
      menuController: menu,
      screenManager: { getCurrentScreen: () => "mission" } as InputManagerConfig["screenManager"],
      inputDispatcher: { pushContext: vi.fn(), popContext: vi.fn() } as Partial<InputManagerConfig["inputDispatcher"]> as InputManagerConfig["inputDispatcher"],
      handleMenuInput: (key, shift) => menu.handleMenuInput(key, gameState, shift),
      isDebriefing: () => false,
      getSelectedUnitId: () => null,
      abortMission,
      currentGameState: () => gameState,
    };
    input = new InputManager(config as InputManagerConfig);
  });

  describe.each(["Escape", "q", "0"])("%s", (back) => {
    it.each(PATHS)("leaves the %s submenu one level at a time", (_name, keys) => {
      const seen: string[] = [];
      for (const key of keys) {
        seen.push(menu.menuState);
        press(key);
      }
      expect(menu.menuState).not.toBe(seen[seen.length - 1]);

      for (const previous of seen.reverse()) {
        press(back);
        expect(menu.menuState).toBe(previous);
      }
      expect(abortMission).not.toHaveBeenCalled();
    });
  });

  it("still asks to abort on Escape at the root", () => {
    press("Escape");

    expect(abortMission).toHaveBeenCalledOnce();
  });
});
