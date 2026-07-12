// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MenuController } from "@src/renderer/MenuController";
import { TargetOverlayGenerator } from "@src/renderer/controllers/TargetOverlayGenerator";
import { GameState, CommandType } from "@src/shared/types";

describe("MenuController Caching (voidlock-ovmz9)", () => {
  let mockGameClient: any;
  let controller: MenuController;

  beforeEach(() => {
    mockGameClient = {};
    controller = new MenuController(mockGameClient);
  });

  const createBaseState = (): GameState => ({
    t: 100,
    seed: 456,
    // @ts-ignore
    missionType: 0,
    status: "Playing",
    map: {
      width: 10,
      height: 10,
      cells: [
        { x: 0, y: 0, type: 1, roomId: "r1" }, // Floor
        { x: 0, y: 1, type: 1, roomId: "r1" }, // Floor
      ],
      boundaries: [
        { x1: 0, y1: 0, x2: 0, y2: 1, type: 1 }, // Door connection
      ],
    } as any,
    units: [
      { id: "u1", pos: { x: 0, y: 0 }, hp: 10, maxHp: 10, state: "Idle", stats: { speed: 10 } },
    ] as any,
    enemies: [],
    // @ts-ignore
    visibleCells: [{ x: 0, y: 0 }, { x: 0, y: 1 }],
    // @ts-ignore
    discoveredCells: [{ x: 0, y: 0 }, { x: 0, y: 1 }],
    objectives: [],
    stats: {} as any,
    settings: {} as any,
    squadInventory: {},
    loot: [],
    mines: [],
    turrets: [],
  });

  it("should cache overlays and precompute connections only once when map doesn't change", () => {
    const state = createBaseState();
    controller.update(state);

    // 1. Enter TARGET_SELECT with MOVE_TO action
    controller.transitionTo("TARGET_SELECT", "Move");
    (controller as any).selection.pendingAction = CommandType.MOVE_TO;

    // 2. Call getRenderableState first time (populates overlays)
    const renderState1 = controller.getRenderableState(state);
    const overlays1 = (controller as any).selection.overlayOptions;
    expect(overlays1).toBeTruthy();

    // Verify cache fields are set
    expect((controller as any)._cachedOverlayKey).toBeTruthy();
    expect((controller as any)._cachedOverlayOptions).toBe(overlays1);

    // Spy on TargetOverlayGenerator.generate to verify if it gets called again
    const generateSpy = vi.spyOn(TargetOverlayGenerator, "generate");

    // 3. Call getRenderableState second time with identical state
    const renderState2 = controller.getRenderableState(state);
    const overlays2 = (controller as any).selection.overlayOptions;

    // Verify it returned the cached array and skipped calling generate
    expect(overlays2).toBe(overlays1);
    expect(generateSpy).not.toHaveBeenCalled();

    // 4. Modify state (e.g. unit hp changes)
    const modifiedState = {
      ...state,
      units: [
        { id: "u1", pos: { x: 0, y: 0 }, hp: 5, maxHp: 10, state: "Idle", stats: { speed: 10 } },
      ] as any,
    };

    // Call getRenderableState again
    controller.getRenderableState(modifiedState);

    // Verify generate was called because cache invalidated
    expect(generateSpy).toHaveBeenCalled();
    generateSpy.mockRestore();
  });
});
