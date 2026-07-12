// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { DeploymentPanel, CommandMenuPanel } from "@src/renderer/ui/panels/HUDPanels";
import { GameState, MissionType } from "@src/shared/types";
import { setLocale } from "@src/renderer/i18n";
import { UIBinder } from "@src/renderer/ui/UIBinder";

describe("HUD Mobile Controls Regression (voidlock-15t9y.2)", () => {
  let container: HTMLElement;
  let binder: UIBinder;
  let mockState: GameState;

  beforeEach(() => {
    setLocale("en-standard");
    container = document.createElement("div");
    binder = new UIBinder();
    mockState = {
      t: 0,
      seed: 123,
      missionType: MissionType.Default,
      status: "Deployment",
      units: [],
      enemies: [],
      visibleCells: [],
      map: { width: 10, height: 10, cells: [], generatorName: "Test" },
      objectives: [],
      // @ts-ignore
      stats: { threatLevel: 0, aliensKilled: 0, casualties: 0, totalCredits: 0, missionsPlayed: 0, missionsWon: 0 },
      // @ts-ignore
      settings: { allowTacticalPause: true, debugOverlayEnabled: false, isPaused: false, targetTimeScale: 1.0, timeScale: 1.0 },
      commandLog: [],
    };
  });

  it("DeploymentPanel should render mobile controls via MobileControlsPanel", () => {
    const panel = new DeploymentPanel({
      onDeployUnit: vi.fn(),
      onStartMission: vi.fn(),
      onAbortMission: vi.fn(),
      onUnitClick: vi.fn(),
      getCurrentState: () => mockState,
      getBinder: () => binder,
      getSelectedUnitId: () => null,
    });

    panel.update(container, mockState);

    const controls = container.querySelector(".mission-controls.mobile-only");
    expect(controls).not.toBeNull();
    expect(controls?.querySelector(".mobile-speed-slider")).not.toBeNull();
    expect(controls?.querySelector(".mobile-abort-button")).not.toBeNull();
    // Check for deployment-specific title
    expect(controls?.innerHTML).toContain("Operation Controls");
  });

  it("CommandMenuPanel should render mobile controls via MobileControlsPanel", () => {
    const mockMenuController = {
      getRenderableState: vi.fn().mockReturnValue({ title: "Test", options: [] }),
    } as any;

    const panel = new CommandMenuPanel({
      menuController: mockMenuController,
      onMenuInput: vi.fn(),
      onAbortMission: vi.fn(),
      getBinder: () => binder,
    });

    mockState.status = "Playing";
    panel.update(container, mockState);

    const controls = container.querySelector(".mission-controls.mobile-only");
    expect(controls).not.toBeNull();
    expect(controls?.querySelector(".mobile-speed-slider")).not.toBeNull();
    expect(controls?.querySelector(".mobile-abort-button")).not.toBeNull();
    // Check for playing-specific title
    expect(controls?.innerHTML).toContain("Mission Controls");
  });
});
