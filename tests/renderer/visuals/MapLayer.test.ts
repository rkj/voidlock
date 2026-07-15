// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MapLayer } from "@src/renderer/visuals/MapLayer";
import { GameState, CellType } from "@src/shared/types";
import {
  markCellDiscovered,
  markCellVisible,
} from "@src/shared/VisibilityUtils";

describe("MapLayer Offscreen Caching (voidlock-kaotq)", () => {
  let mockSharedState: any;
  let layer: MapLayer;

  beforeEach(() => {
    // Mock HTMLCanvasElement.getContext to return a mock context
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    });

    mockSharedState = {
      cellSize: 20,
      theme: {
        getColor: vi.fn().mockReturnValue("#000000"),
      },
      cells: [],
      graph: {
        getAllBoundaries: vi.fn().mockReturnValue([]),
      },
    };

    layer = new MapLayer(mockSharedState);
  });

  const createBaseState = (): GameState => {
    const state: GameState = {
      t: 100,
    seed: 456,
    // @ts-ignore
    missionType: 0,
    status: "Playing",
    map: {
      width: 10,
      height: 10,
      cells: [
        { x: 0, y: 0, type: CellType.Floor },
        { x: 0, y: 1, type: CellType.Floor },
      ],
      boundaries: [],
    } as any,
    units: [],
    enemies: [],
    gridState: new Uint8Array(10 * 10),
    objectives: [],
    stats: {} as any,
    settings: {
      debugOverlayEnabled: false,
    } as any,
    squadInventory: {},
    loot: [],
    mines: [],
    turrets: [],
    };
    markCellVisible(state, 0, 0);
    markCellDiscovered(state, 0, 1);
    return state;
  };

  it("should draw floor on offscreen canvas first time, and draw cached offscreen canvas second time", () => {
    const mainCtx = {
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    } as any;

    const state = createBaseState();

    // 1. First draw call
    layer.draw(mainCtx, state);

    // Verify offscreen canvas and context are created
    const offscreenCanvas = (layer as any).offscreenCanvas;
    const offscreenCtx = (layer as any).offscreenCtx;
    expect(offscreenCanvas).toBeTruthy();
    expect(offscreenCtx).toBeTruthy();

    // Verify static geometry was drawn on offscreenCtx
    expect(offscreenCtx.fillRect).toHaveBeenCalled();

    // Verify mainCtx.drawImage was called with the offscreen canvas
    expect(mainCtx.drawImage).toHaveBeenCalledWith(offscreenCanvas, 0, 0);

    // Clear call counts on mock offscreen context
    offscreenCtx.fillRect.mockClear();
    mainCtx.drawImage.mockClear();

    // 2. Second draw call with same state (cache hit)
    layer.draw(mainCtx, state);

    // Verify static geometry was NOT redrawn on offscreenCtx
    expect(offscreenCtx.fillRect).not.toHaveBeenCalled();

    // Verify mainCtx.drawImage was still called
    expect(mainCtx.drawImage).toHaveBeenCalledWith(offscreenCanvas, 0, 0);

    // 3. Clear/destroy checks
    layer.destroy();
    expect((layer as any).offscreenCanvas).toBeNull();
    expect((layer as any).offscreenCtx).toBeNull();
    expect((layer as any).lastCacheKey).toBeNull();
  });
});
