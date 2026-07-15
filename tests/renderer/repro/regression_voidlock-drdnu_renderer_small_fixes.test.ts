/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi } from "vitest";
import { InputManager, InputManagerConfig } from "@src/renderer/InputManager";
import { InputOrchestrator, InputOrchestratorConfig } from "@src/renderer/app/InputOrchestrator";
import { ThemeManager } from "@src/renderer/ThemeManager";
import { UnitState } from "@src/shared/types";
import type { GameState, Unit } from "@src/shared/types";

function makeInputManagerConfig(
  overrides: Partial<InputManagerConfig> = {},
): InputManagerConfig {
  const config = {
    screenManager: {
      getCurrentScreen: () => "mission",
      getScreenElement: () => null,
    },
    menuController: { menuState: "ACTION_SELECT", selection: {} },
    inputDispatcher: { pushContext: vi.fn(), popContext: vi.fn() },
    togglePause: vi.fn(),
    handleMenuInput: vi.fn(),
    abortMission: vi.fn(),
    onUnitDeselect: vi.fn(),
    handleCanvasClick: vi.fn(),
    onToggleDebug: vi.fn(),
    onToggleLos: vi.fn(),
    currentGameState: () => null,
    isDebriefing: () => false,
    getSelectedUnitId: () => null,
    onDeployUnit: vi.fn(),
    onUndeployUnit: vi.fn(),
    getCellCoordinates: () => ({ x: 0, y: 0 }),
    getWorldCoordinates: () => ({ x: 0, y: 0 }),
    cycleUnits: vi.fn(),
    panMap: vi.fn(),
    panMapBy: vi.fn(),
    zoomMap: vi.fn(),
    ...overrides,
  };
  return config as unknown as InputManagerConfig;
}

function makeUnit(id: string, overrides: Partial<Unit> = {}): Unit {
  const unit = {
    id,
    pos: { x: 1.5, y: 1.5 },
    hp: 100,
    maxHp: 100,
    innateMaxHp: 100,
    state: UnitState.Idle,
    stats: {
      damage: 10,
      fireRate: 500,
      accuracy: 1000,
      soldierAim: 90,
      equipmentAccuracyBonus: 0,
      attackRange: 5,
      speed: 20,
    },
    archetypeId: "assault",
    kills: 0,
    damageDealt: 0,
    objectivesCompleted: 0,
    positionHistory: [],
    commandQueue: [],
    ...overrides,
  };
  return unit as unknown as Unit;
}

describe("regression voidlock-drdnu: renderer small fixes", () => {
  describe("Q key in ACTION_SELECT with no selected unit", () => {
    it("calls abortMission instead of falling through to GlobalShortcuts", () => {
      const abortMission = vi.fn();
      const manager = new InputManager(
        makeInputManagerConfig({ abortMission }),
      );

      const handled = manager.handleKeyDown(
        new KeyboardEvent("keydown", { key: "q" }),
      );

      // Before the fix this returned false, so the InputDispatcher fell
      // through to GlobalShortcuts.goBack and left the mission unconfirmed.
      expect(handled).toBe(true);
      expect(abortMission).toHaveBeenCalledTimes(1);
    });

    it("still deselects the unit when one is selected", () => {
      const abortMission = vi.fn();
      const onUnitDeselect = vi.fn();
      const manager = new InputManager(
        makeInputManagerConfig({
          abortMission,
          onUnitDeselect,
          getSelectedUnitId: () => "s1",
        }),
      );

      const handled = manager.handleKeyDown(
        new KeyboardEvent("keydown", { key: "q" }),
      );

      expect(handled).toBe(true);
      expect(onUnitDeselect).toHaveBeenCalledTimes(1);
      expect(abortMission).not.toHaveBeenCalled();
    });
  });

  describe("cycleUnits", () => {
    function makeOrchestrator(units: Unit[], selectedId: string | null) {
      const setSelectedUnitId = vi.fn();
      const state = { units } as unknown as GameState;
      const config = {
        gameClient: {},
        menuController: {},
        hudManager: {},
        missionRunner: {
          getCurrentGameState: () => state,
          getSelectedUnitId: () => selectedId,
          setSelectedUnitId,
        },
        getRenderer: () => null,
        isTutorialPassive: () => false,
      };
      const orchestrator = new InputOrchestrator(
        config as unknown as InputOrchestratorConfig,
      );
      return { orchestrator, setSelectedUnitId };
    }

    it("skips Dead, Extracted, and undeployed units", () => {
      const units = [
        makeUnit("s1"),
        makeUnit("dead", { state: UnitState.Dead }),
        makeUnit("extracted", { state: UnitState.Extracted }),
        makeUnit("undeployed", { isDeployed: false }),
        makeUnit("s2"),
      ];
      const { orchestrator, setSelectedUnitId } = makeOrchestrator(units, "s1");

      orchestrator.cycleUnits();

      expect(setSelectedUnitId).toHaveBeenCalledWith("s2");
    });

    it("wraps around within the selectable units only", () => {
      const units = [
        makeUnit("s1"),
        makeUnit("dead", { state: UnitState.Dead }),
        makeUnit("s2"),
      ];
      const { orchestrator, setSelectedUnitId } = makeOrchestrator(units, "s2");

      orchestrator.cycleUnits();

      expect(setSelectedUnitId).toHaveBeenCalledWith("s1");
    });

    it("does nothing when no unit is selectable", () => {
      const units = [
        makeUnit("dead", { state: UnitState.Dead }),
        makeUnit("extracted", { state: UnitState.Extracted }),
      ];
      const { orchestrator, setSelectedUnitId } = makeOrchestrator(units, null);

      orchestrator.cycleUnits();

      expect(setSelectedUnitId).not.toHaveBeenCalled();
    });
  });

  describe("ThemeManager.getColorWithAlpha", () => {
    function themeWithColor(color: string): ThemeManager {
      const theme = new ThemeManager();
      vi.spyOn(theme, "getColor").mockReturnValue(color);
      return theme;
    }

    it("handles 6-digit hex", () => {
      const theme = themeWithColor("#33ff77");
      expect(theme.getColorWithAlpha("--x", 0.27)).toBe(
        "rgba(51, 255, 119, 0.27)",
      );
    });

    it("handles 3-digit hex (the case naive '+\"44\"' concat broke on)", () => {
      const theme = themeWithColor("#3f7");
      expect(theme.getColorWithAlpha("--x", 0.5)).toBe(
        "rgba(51, 255, 119, 0.5)",
      );
    });

    it("handles rgb() values from getComputedStyle", () => {
      const theme = themeWithColor("rgb(10, 20, 30)");
      expect(theme.getColorWithAlpha("--x", 0.5)).toBe("rgba(10, 20, 30, 0.5)");
    });

    it("handles rgba() values by replacing the alpha", () => {
      const theme = themeWithColor("rgba(10, 20, 30, 0.9)");
      expect(theme.getColorWithAlpha("--x", 0.5)).toBe("rgba(10, 20, 30, 0.5)");
    });

    it("returns unknown formats unchanged rather than emitting invalid CSS", () => {
      const theme = themeWithColor("hsl(120, 50%, 50%)");
      expect(theme.getColorWithAlpha("--x", 0.5)).toBe("hsl(120, 50%, 50%)");
    });

    it("clamps alpha into [0, 1]", () => {
      const theme = themeWithColor("#000000");
      expect(theme.getColorWithAlpha("--x", 5)).toBe("rgba(0, 0, 0, 1)");
      expect(theme.getColorWithAlpha("--x", -1)).toBe("rgba(0, 0, 0, 0)");
    });
  });
});
