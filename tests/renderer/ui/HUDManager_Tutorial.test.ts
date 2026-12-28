// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { HUDManager } from "@src/renderer/ui/HUDManager";
import { GameState, MissionType, UnitState } from "@src/shared/types";

describe("HUDManager Tutorial Dimming", () => {
  let hud: HUDManager;
  let mockMenuController: any;

  const createMockState = (missionType: MissionType, t: number, threatLevel: number = 0, aliensKilled: number = 0): GameState => ({
    t,
    seed: 12345,
    missionType,
    status: "Playing",
    // @ts-ignore
    settings: {
      mode: "Simulation" as any,
      debugOverlayEnabled: false,
      debugSnapshots: false,
      losOverlayEnabled: false,
      timeScale: 1.0,
      isPaused: false,
      isSlowMotion: false,
      allowTacticalPause: true,
    },
    squadInventory: {},
    stats: {
      threatLevel,
      aliensKilled,
      elitesKilled: 0,
      casualties: 0,
      scrapGained: 0,
    },
    map: { width: 10, height: 10, cells: [] },
    units: [],
    enemies: [],
    visibleCells: [],
    discoveredCells: [],
    loot: [],
    mines: [],
    turrets: [],
    objectives: [],
  });

  beforeEach(() => {
    document.body.innerHTML = `
      <div id="screen-mission">
        <div id="top-bar">
            <div id="top-threat-container" data-bind-class="missionType|threatDimmed"></div>
            <div id="speed-control" data-bind-class="missionType|speedDimmed"></div>
        </div>
        <div id="soldier-panel" data-bind-class="missionType|soldierPanelDimmed"></div>
        <div id="mission-body">
            <div id="right-panel" data-bind-class="missionType|rightPanelDimmed"></div>
        </div>
        <div id="mobile-action-panel"></div>
      </div>
    `;

    mockMenuController = {
      getRenderableState: vi.fn(() => ({
        title: "Actions",
        options: [],
      })),
    };

    hud = new HUDManager({
      menuController: mockMenuController,
      tutorialManager: { getCurrentStepId: () => null } as any,
      onUnitClick: vi.fn(),
      onAbortMission: vi.fn(),
      onMenuInput: vi.fn(),
      onCopyWorldState: vi.fn(),
      onForceWin: vi.fn(),
      onForceLose: vi.fn(),
      onStartMission: vi.fn(),
      onDeployUnit: vi.fn()
    });
  });

  const hudAtStep = (step: string) => {
    const tutorial = (hud as unknown as { tutorialManager: { getCurrentStepId: () => string } });
    tutorial.tutorialManager.getCurrentStepId = () => step;
    hud.update(createMockState(MissionType.Prologue, 100, 0, 0), null);
  };
  const dimmed = (id: string) =>
    document.getElementById(id)?.classList.contains("tutorial-dimmed");

  it("should dim the panels while the tutorial only watches", () => {
    hudAtStep("observe");

    for (const id of ["top-threat-container", "speed-control", "soldier-panel", "right-panel"]) {
      expect(dimmed(id), id).toBe(true);
    }
  });

  it.each(["pause", "engagement_ignore", "engagement_engage", "move", "pickup", "extract"])(
    "should not dim a control the player is asked to use at the %s step",
    (step) => {
      hudAtStep("observe");
      hudAtStep(step);

      for (const id of ["speed-control", "soldier-panel", "right-panel"]) {
        expect(dimmed(id), id).toBe(false);
      }
    },
  );

  it("should undim the threat meter when contact is made", () => {
    hud.update(createMockState(MissionType.Prologue, 1000, 10, 0), null);

    expect(dimmed("top-threat-container")).toBe(false);
  });

  it("should update data-step attribute based on tutorial step", () => {
    const mockTutorial = {
        getCurrentStepId: vi.fn(() => "observe")
    };
    hud = new HUDManager({
      menuController: mockMenuController,
      tutorialManager: mockTutorial as any,
      onUnitClick: vi.fn(),
      onAbortMission: vi.fn(),
      onMenuInput: vi.fn(),
      onCopyWorldState: vi.fn(),
      onForceWin: vi.fn(),
      onForceLose: vi.fn(),
      onStartMission: vi.fn(),
      onDeployUnit: vi.fn()
    });

    const state = createMockState(MissionType.Prologue, 100);
    hud.update(state, null);

    const directive = document.getElementById("tutorial-directive");
    expect(directive?.getAttribute("data-step")).toBe("observe");

    mockTutorial.getCurrentStepId.mockReturnValue("pause");
    hud.update(state, null);
    expect(directive?.getAttribute("data-step")).toBe("pause");
  });
});
