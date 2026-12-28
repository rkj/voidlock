/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { TutorialManager } from "@src/renderer/controllers/TutorialManager";
import { Command, CommandType, GameState, MissionType, EnemyType } from "@src/shared/types";
import { markCellVisible } from "@src/shared/VisibilityUtils";

describe("TutorialManager", () => {
  let gameClient: any;
  let onMessage: any;
  let uiOrchestrator: any;
  let manager: TutorialManager;
  let selectedUnitId: string | null = null;

  beforeEach(() => {
    gameClient = {
      addStateUpdateListener: vi.fn(),
      removeStateUpdateListener: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      freezeForDialog: vi.fn(),
      unfreezeAfterDialog: vi.fn(),
    };
    onMessage = vi.fn().mockImplementation((msg, cb) => {
      if (cb) cb();
    });
    uiOrchestrator = {
      setMissionHUDVisible: vi.fn(),
    };
    const campaignManager = {
      getState: vi.fn().mockReturnValue({ history: [] }),
    };
    const menuController = {
      menuState: "ACTION_SELECT",
      reset: vi.fn(),
      pendingAction: null,
    };
    const renderer = {
      getPixelCoordinates: vi.fn().mockReturnValue({ x: 100, y: 100 }),
      cellSize: 20,
    };
    selectedUnitId = null;
    manager = new TutorialManager({
      gameClient: gameClient,
      campaignManager: campaignManager as any,
      menuController: menuController as any,
      onMessage: onMessage,
      // @ts-ignore
      getSelectedUnitId: () => selectedUnitId,
      uiOrchestrator: uiOrchestrator,
      getRenderer: () => renderer as any
    });
    
    // Clear localStorage to avoid state leakage between tests
    localStorage.clear();
  });

  const createBaseState = (): GameState => {
    const state: GameState = {
    t: 0,
    seed: 123,
    missionType: MissionType.Prologue,
    status: "Playing",
    map: { width: 10, height: 10, cells: [] } as any,
    units: [{ id: "u1", pos: { x: 1, y: 1 }, hp: 10, maxHp: 10, engagementPolicy: "ENGAGE" } as any],
    enemies: [],
    gridState: new Uint8Array(10 * 10),
    objectives: [
      { id: "obj-main", kind: "Recover", state: "Pending", visible: false, targetCell: { x: 5, y: 5 } } as any
    ],
    stats: { threatLevel: 0, aliensKilled: 0, elitesKilled: 0, scrapGained: 0, casualties: 0, prologueRescues: 0 },
    settings: { isPaused: false } as any,
    squadInventory: {},
    loot: [],
    mines: [],
    turrets: [],
    };
    markCellVisible(state, 1, 1);
    return state;
  };

  it("should NOT hide HUD at the start of the prologue", () => {
    manager.enable();
    const state = createBaseState();
    state.t = 16;
    // Trigger update
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];
    listener(state);
    
    expect(uiOrchestrator.setMissionHUDVisible).not.toHaveBeenCalled();
  });

  it("should show start message on observe step", () => {
    manager.enable();
    const state = createBaseState();
    state.t = 16;
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];
    listener(state); // Enters 'observe'
    
    // expect(gameClient.pause).toHaveBeenCalled(); // Responsibility moved to AdvisorOverlay
    expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ id: "start" }), expect.any(Function));
  });

  it("should highlight elements", () => {
    const div = document.createElement("div");
    div.id = "test-el";
    document.body.appendChild(div);

    manager.highlightElement("#test-el");
    expect(div.classList.contains("tutorial-highlight")).toBe(true);

    manager.clearHighlight();
    expect(div.classList.contains("tutorial-highlight")).toBe(false);
  });

  it("should highlight cells", () => {
    const mockRenderer = {
      getPixelCoordinates: vi.fn().mockReturnValue({ x: 100, y: 100 }),
      cellSize: 40,
      getCellCoordinates: vi.fn(),
    };
    
    const campaignManager = {
      getState: vi.fn().mockReturnValue({ history: [] }),
    };
    
    document.querySelectorAll(".tutorial-cell-highlight").forEach(el => el.remove());
    
    const menuController = {
      menuState: "ACTION_SELECT",
      reset: vi.fn(),
      pendingAction: null,
    };
    
    manager = new TutorialManager({
      gameClient: gameClient,
      campaignManager: campaignManager as any,
      menuController: menuController as any,
      onMessage: onMessage,
      // @ts-ignore
      getSelectedUnitId: () => selectedUnitId,
      uiOrchestrator: uiOrchestrator,
      getRenderer: () => mockRenderer as any
    });

    manager.highlightCell(5, 5);
    const highlightEl = document.querySelector(".tutorial-cell-highlight") as HTMLElement;
    expect(highlightEl).toBeTruthy();
    expect(highlightEl.style.display).toBe("block");
    expect(highlightEl.style.left).toBe("100px");
    expect(highlightEl.style.top).toBe("100px");

    manager.clearHighlight();
    expect(highlightEl.style.display).toBe("none");
  });

  /** Plays the prologue up to the named step, as docs/spec/tutorial.md orders it. */
  const playTo = (step: string) => {
    const state = createBaseState();
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];
    const moves: Record<string, () => void> = {
      observe: () => (state.units[0].pos = { x: 3, y: 1 }),
      doors: () => (state.map.doors = [{ id: "door-1", segment: [{ x: 2, y: 3 }], state: "Open" } as any]),
      combat: () => (state.enemies = [{ id: "e1", pos: { x: 5, y: 5 }, hp: 5, maxHp: 10, type: EnemyType.Tutorial } as any]),
      pause: () => (state.settings.isPaused = true),
      engagement_ignore: () => (state.units[0].engagementPolicy = "IGNORE"),
      resume: () => {
        state.settings.isPaused = false;
        listener(state);
        state.t += 2000;
      },
      engagement_engage: () => {
        state.units[0].engagementPolicy = "ENGAGE";
        state.stats.aliensKilled = 1;
      },
      move: () => {
        manager.noteOrder({ type: CommandType.MOVE_TO, unitIds: ["u1"], target: { x: 5, y: 5 } } as Command);
        state.units[0].pos = { x: 5, y: 5 };
      },
      pickup: () => (state.units[0].carriedObjectiveId = "obj-main"),
    };
    listener(state);
    for (let i = 0; i < 20 && manager.getCurrentStepId() !== step; i++) {
      moves[manager.getCurrentStepId()!]();
      listener(state);
    }
    expect(manager.getCurrentStepId()).toBe(step);
  };
  const shown = (id: string) =>
    expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ id }), expect.any(Function));

  it("should report the contact at the first damage, then ask for a pause", () => {
    manager.enable();
    playTo("combat");
    expect(onMessage).not.toHaveBeenCalledWith(expect.objectContaining({ id: "enemy_sighted" }), expect.any(Function));

    manager.disable();
    localStorage.clear();
    manager.reset();
    gameClient.addStateUpdateListener.mockClear();
    manager.enable();
    playTo("pause");
    shown("enemy_sighted");
  });

  it("should show objectives message when entering move step", () => {
    manager.enable();
    playTo("move");
    shown("objective_sighted");
  });

  it("should show extraction message when entering extract step", () => {
    manager.enable();
    playTo("extract");
    shown("objective_completed");
  });

  it("should advance with the latest updated state on timeout (voidlock-onoud)", () => {
    vi.useFakeTimers();
    manager.enable();
    
    const state = createBaseState();
    state.t = 16;
    
    // We register the listener
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];
    listener(state); // Enters 'observe'

    state.units[0].pos = { x: 3, y: 1 };
    listener(state); // Enters 'doors', which has timeoutMs

    // While waiting for the timeout, the game state updates (e.g. units move, tick increases)
    const updatedState = { ...state, t: 500 };
    listener(updatedState); // updates lastState inside TutorialManager

    vi.advanceTimersByTime(20000);

    // Advanced to 'combat' with the updated state (lastState)
    expect(manager.getCurrentStepId()).toBe("combat");
    vi.useRealTimers();
  });
});
