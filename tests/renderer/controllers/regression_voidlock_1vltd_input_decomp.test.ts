// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { DeploymentDragController } from "@src/renderer/controllers/DeploymentDragController";
import { TouchGestureRecognizer } from "@src/renderer/controllers/TouchGestureRecognizer";
import { GameState } from "@src/shared/types";

describe("InputManager Decomposition (voidlock-1vltd)", () => {
  let mockConfig: any;
  let dragController: DeploymentDragController;
  let touchRecognizer: TouchGestureRecognizer;

  beforeEach(() => {
    document.body.innerHTML = '<canvas id="game-canvas"></canvas>';
    mockConfig = {
      onDeployUnit: vi.fn(),
      onUndeployUnit: vi.fn(),
      getCellCoordinates: vi.fn().mockReturnValue({ x: 1, y: 1 }),
      getWorldCoordinates: vi.fn().mockReturnValue({ x: 1.5, y: 1.5 }),
      currentGameState: vi.fn(),
      isDebriefing: vi.fn().mockReturnValue(false),
      handleCanvasClick: vi.fn(),
      panMapBy: vi.fn(),
      zoomMap: vi.fn(),
    };

    dragController = new DeploymentDragController(mockConfig);
    touchRecognizer = new TouchGestureRecognizer(mockConfig, dragController);
  });

  // @ts-ignore
  const createDeploymentState = (): GameState => ({
    t: 100,
    seed: 123,
    status: "Deployment",
    map: {
      width: 10,
      height: 10,
      cells: [],
      squadSpawns: [{ x: 1, y: 1 }],
    } as any,
    units: [
      { id: "u1", pos: { x: 1.5, y: 1.5 }, hp: 10, isDeployed: true, archetypeId: "assault" },
    ] as any,
    enemies: [],
    visibleCells: [],
    discoveredCells: [],
    objectives: [],
    stats: {} as any,
    settings: {} as any,
    squadInventory: {},
    loot: [],
    mines: [],
    turrets: [],
  });

  it("should successfully find unit for dragging and update ghost positioning", () => {
    const state = createDeploymentState();
    mockConfig.currentGameState.mockReturnValue(state);

    const bestUnit = dragController.findDragTarget(state, { x: 1, y: 1 }, { x: 1.5, y: 1.5 });
    expect(bestUnit).toBeTruthy();
    expect(bestUnit.id).toBe("u1");

    // Start dragging
    dragController.startDrag("u1", 100, 100);
    expect(dragController.draggingId).toBe("u1");
    expect(dragController.draggingActive).toBe(false);

    // Update drag position
    dragController.updateDrag(150, 150);
    expect(dragController.draggingActive).toBe(true);

    const ghost = document.querySelector(".deployment-drag-ghost") as HTMLElement;
    expect(ghost).toBeTruthy();
    expect(ghost.style.left).toBe("130px");
    expect(ghost.style.top).toBe("130px");

    // End drag (valid spawn point)
    dragController.endDrag(150, 150);
    expect(mockConfig.onDeployUnit).toHaveBeenCalledWith("u1", 1.5, 1.5);
    expect(dragController.draggingId).toBeNull();
    expect(document.querySelector(".deployment-drag-ghost")).toBeNull();
  });

  it("should recognize panning and touch start gestures", () => {
    const state = createDeploymentState();
    mockConfig.currentGameState.mockReturnValue(state);

    const touchEvent = {
      target: document.getElementById("game-canvas"),
      touches: [
        { clientX: 100, clientY: 100 }
      ],
      changedTouches: [
        { clientX: 100, clientY: 100 }
      ]
    } as any;

    // Handle touch start (no unit under touch)
    mockConfig.getCellCoordinates.mockReturnValue({ x: 5, y: 5 });
    mockConfig.getWorldCoordinates.mockReturnValue({ x: 5.5, y: 5.5 });
    touchRecognizer.handleTouchStart(touchEvent);

    expect(dragController.draggingId).toBeNull();

    // Touch move (panning)
    const moveEvent = {
      touches: [
        { clientX: 120, clientY: 130 }
      ]
    } as any;
    touchRecognizer.handleTouchMove(moveEvent);

    expect(mockConfig.panMapBy).toHaveBeenCalledWith(-20, -30);
  });
});
