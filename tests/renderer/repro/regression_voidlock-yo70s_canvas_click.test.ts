import { describe, it, expect, vi } from "vitest";
import { InputOrchestrator } from "@src/renderer/app/InputOrchestrator";
import { asWorldPos } from "@src/shared/types";

describe("InputOrchestrator Canvas Click Translation (voidlock-yo70s)", () => {
  it("should convert client MouseEvent coordinates using renderer and call corresponding logic", () => {
    const mockRenderer = {
      getWorldCoordinates: vi.fn((cx: number, cy: number) => ({ x: cx / 10, y: cy / 10 })),
    };

    const mockGameState = {
      status: "Combat",
      map: { width: 10, height: 10, cells: [] },
      units: [],
    };

    const mockGameClient = {
      applyCommand: vi.fn(),
    };

    const mockMissionRunner = {
      getCurrentGameState: vi.fn().mockReturnValue(mockGameState),
      getSelectedUnitId: vi.fn().mockReturnValue("unit-1"),
      updateUI: vi.fn(),
    };

    const mockMenuController = {
      handleCanvasClick: vi.fn(),
      menuState: "ACTION_SELECT",
    };

    const orchestrator = new InputOrchestrator({
      gameClient: mockGameClient as any,
      menuController: mockMenuController as any,
      hudManager: {} as any,
      missionRunner: mockMissionRunner as any,
      getRenderer: () => mockRenderer as any,
      isTutorialPassive: () => false,
    });

    // 1. Test MouseEvent client click input
    const mouseEvent = {
      clientX: 50,
      clientY: 80,
    } as any as MouseEvent;

    orchestrator.handleCanvasClick(mouseEvent);

    expect(mockRenderer.getWorldCoordinates).toHaveBeenCalledWith(50, 80);
    expect(mockMenuController.handleCanvasClick).toHaveBeenCalledWith({ x: 5, y: 8 }, mockGameState);
  });

  it("should accept Vector2 directly without using renderer client translation", () => {
    const mockRenderer = {
      getWorldCoordinates: vi.fn(),
    };

    const mockGameState = {
      status: "Combat",
      map: { width: 10, height: 10, cells: [] },
      units: [],
    };

    const mockMissionRunner = {
      getCurrentGameState: vi.fn().mockReturnValue(mockGameState),
      getSelectedUnitId: vi.fn().mockReturnValue(null),
      updateUI: vi.fn(),
    };

    const mockMenuController = {
      handleCanvasClick: vi.fn(),
      menuState: "ACTION_SELECT",
    };

    const orchestrator = new InputOrchestrator({
      gameClient: {} as any,
      menuController: mockMenuController as any,
      hudManager: {} as any,
      missionRunner: mockMissionRunner as any,
      getRenderer: () => mockRenderer as any,
      isTutorialPassive: () => false,
    });

    // 2. Test direct Vector2 target
    const worldPos = asWorldPos({ x: 4.5, y: 7.2 });
    orchestrator.handleCanvasClick(worldPos);

    expect(mockRenderer.getWorldCoordinates).not.toHaveBeenCalled();
    expect(mockMenuController.handleCanvasClick).toHaveBeenCalledWith({ x: 4, y: 7 }, mockGameState);
  });
});
