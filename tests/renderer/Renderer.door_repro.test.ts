import { describe, it, expect, beforeEach, vi } from "vitest";
import { Renderer } from "@src/renderer/Renderer";
import { GameState, MapDefinition, CellType, Door } from "@src/shared/types";
import { createMockGameState } from "@tests/helpers/MockFactory";
import { markCellVisible } from "@src/shared/VisibilityUtils";
import { createMockCanvas } from "@tests/helpers/CanvasStub";

// Mock HTMLCanvasElement and CanvasRenderingContext2D
const mock = createMockCanvas(640, 480);
mock.canvas.width = 0;
mock.canvas.height = 0;
const mockCanvas = mock.canvas as unknown as HTMLCanvasElement;
const mockContext = mock.context as unknown as CanvasRenderingContext2D;

// Mock Image
class MockImage {
  onload: any = null;
  src: string = "";
  complete: boolean = true;
}
vi.stubGlobal("Image", MockImage);

describe("Renderer Door Drawing", () => {
  let renderer: Renderer;

  beforeEach(() => {
    vi.clearAllMocks();
    const mockThemeManager = {
      getAssetUrl: vi.fn().mockReturnValue("mock-asset-url"),
      getColor: vi.fn().mockReturnValue("#ffffff"),
    };
    const mockAssetManager = {
      iconImages: {},
      unitSprites: {},
      enemySprites: {},
    };
    renderer = new Renderer({
      canvas: mockCanvas,
      themeManager: mockThemeManager as any,
      assetManager: mockAssetManager as any
    });
    renderer.setCellSize(100);
  });

  it("should draw a closed door exactly once", () => {
    const door: Door = {
      id: "d1",
      state: "Closed",
      orientation: "Vertical",
      segment: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      hp: 100,
      maxHp: 100,
      openDuration: 1,
    };

    const map: MapDefinition = {
      width: 2,
      height: 1,
      cells: [
        { x: 0, y: 0, type: CellType.Floor },
        { x: 1, y: 0, type: CellType.Floor },
      ],
      doors: [door],
    };

    const state: GameState = createMockGameState({
      t: 0,
      map,
      units: [],
      enemies: [],
      gridState: new Uint8Array(2 * 1),
      objectives: [],
      stats: {
        threatLevel: 0,
        aliensKilled: 0,
        elitesKilled: 0,
        casualties: 0,
        scrapGained: 0,
      },
      status: "Playing",
    });
    markCellVisible(state, 0, 0);
    markCellVisible(state, 1, 0);

    renderer.render(state);

    // The new logic uses `stroke` for doors.
    // 2 for door halves (animated), 2 for struts.
    // Plus 1 for all walls.
    // Total 5.

    expect(mockContext.stroke).toHaveBeenCalledTimes(5);
  });
});
