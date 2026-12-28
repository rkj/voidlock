/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { TutorialManager } from "@src/renderer/controllers/TutorialManager";
import type { TutorialManagerConfig } from "@src/renderer/controllers/TutorialManager";
import { MenuController } from "@src/renderer/MenuController";
import { AdvisorOverlay } from "@src/renderer/ui/AdvisorOverlay";
import { InputDispatcher } from "@src/renderer/InputDispatcher";
import type { GameClient } from "@src/client/GameClient";
import type { ThemeManager } from "@src/renderer/ThemeManager";
import {
  createMockGameState,
  createMockUnit,
  createMockEnemy,
} from "@tests/helpers/MockFactory";
import { asUnitId } from "@src/shared/types/ids";
import { MissionType, CommandType } from "@src/shared/types";
import type { GameState } from "@src/shared/types";

describe("regression voidlock-ls3tm: tutorial gates", () => {
  describe("cancelling", () => {
    it.each(["0", "q"])("%s leaves target selection after the gate closed", (back) => {
      const menu = new MenuController({ applyCommand: vi.fn() } as Partial<GameClient> as GameClient);
      let gateOpen = true;
      menu.setTutorialManager({
        isActionAllowed: () => gateOpen,
      } as Partial<TutorialManager> as TutorialManager);
      const state = createMockGameState({ status: "Playing" });
      menu.handleMenuInput("1", state); // Orders
      menu.handleMenuInput("1", state); // Move, waiting for a target
      gateOpen = false;

      menu.handleMenuInput(back, state);

      expect(menu.menuState).toBe("ORDERS_SELECT");
    });
  });

  describe("required actions", () => {
    let manager: TutorialManager;
    let state: GameState;
    let tick: () => void;

    beforeEach(() => {
      localStorage.clear();
      document.body.innerHTML = `<div id="tutorial-directive"><span id="tutorial-directive-text"></span></div>`;
      let listener: (s: GameState) => void = () => {};
      manager = new TutorialManager({
        gameClient: {
          addStateUpdateListener: (l: (s: GameState) => void) => (listener = l),
          removeStateUpdateListener: vi.fn(),
        } as Partial<GameClient> as GameClient,
        campaignManager: { getState: () => null } as Partial<TutorialManagerConfig["campaignManager"]> as TutorialManagerConfig["campaignManager"],
        menuController: { menuState: "ACTION_SELECT", reset: vi.fn(), selection: { pendingAction: null, pendingItemId: null, pendingTargetId: null, pendingMode: null } },
        onMessage: (_msg, onDismiss) => onDismiss?.(),
        getRenderer: () => null,
      });
      state = createMockGameState({
        status: "Playing",
        missionType: MissionType.Prologue,
        units: [createMockUnit({ id: asUnitId("s1"), pos: { x: 1.5, y: 1.5 }, engagementPolicy: "ENGAGE" })],
        enemies: [createMockEnemy()],
      });
      state.settings.isPaused = false;
      tick = () => listener(state);
      manager.enable();
    });

    /** Plays the passive opening up to the pause step. */
    const reachPauseStep = () => {
      tick();
      state.units[0].pos = { x: 5.5, y: 1.5 };
      tick();
      expect(manager.getCurrentStepId()).toBe("doors");
      state.map.doors = [{ id: "d1", state: "Open" }] as GameState["map"]["doors"];
      tick();
      expect(manager.getCurrentStepId()).toBe("combat");
      state.enemies[0].hp -= 1;
      tick();
    };

    it("skips the pause step when the game is already paused", () => {
      state.settings.isPaused = true;
      reachPauseStep();
      expect(manager.getCurrentStepId()).toBe("engagement_ignore");
    });

    it("skips the pause step when the rules forbid pausing", () => {
      state.settings.allowTacticalPause = false;

      reachPauseStep();

      expect(manager.getCurrentStepId()).toBe("engagement_ignore");
    });

    it("does not skip the engagement orders because a kill already happened", () => {
      reachPauseStep();
      state.settings.isPaused = true;
      tick();
      state.stats.aliensKilled = 1;
      tick();
      tick();
      expect(manager.getCurrentStepId()).toBe("engagement_ignore");

      state.units[0].engagementPolicy = "IGNORE";
      tick();
      tick();
      expect(manager.getCurrentStepId()).toBe("resume");
      state.settings.isPaused = false;
      tick();
      state.t += 2000;
      tick();
      expect(manager.getCurrentStepId()).toBe("engagement_engage");

      state.units[0].engagementPolicy = "ENGAGE";
      tick();
      expect(manager.getCurrentStepId()).toBe("move");
    });
  });

  describe("failure", () => {
    let overlay: AdvisorOverlay;
    let dispatcher: InputDispatcher;
    const restart = vi.fn();

    beforeEach(() => {
      document.body.innerHTML = "";
      restart.mockClear();
      dispatcher = new InputDispatcher();
      overlay = new AdvisorOverlay(
        { getIsPaused: () => false, freezeForDialog: vi.fn(), unfreezeAfterDialog: vi.fn() } as Partial<GameClient> as GameClient,
        { getAssetUrl: () => "" } as Partial<ThemeManager> as ThemeManager,
        dispatcher,
      );
      overlay.showMessage({
        id: "tutorial_failed",
        text: "failed",
        blocking: true,
        actions: [{ label: "Restart Tutorial", onClick: restart }],
      });
    });

    const button = () =>
      [...document.querySelectorAll<HTMLButtonElement>(".advisor-btn")].find(
        (b) => b.textContent === "Restart Tutorial",
      );

    it("offers the restart and runs it", () => {
      button()?.click();

      expect(restart).toHaveBeenCalledOnce();
      expect(document.querySelector(".advisor-modal-backdrop")).toBeNull();
    });

    it("runs it from the keyboard", () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));

      expect(restart).toHaveBeenCalledOnce();
    });
  });
});
