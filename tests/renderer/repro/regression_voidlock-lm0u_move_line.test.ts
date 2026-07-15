import { asUnitId } from "@src/shared/types/ids";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { Renderer } from "@src/renderer/Renderer";
import { GameState, MapDefinition, UnitState } from "@src/shared/types";
import {
  createMockUnit,
  createMockGameState,
} from "@src/engine/tests/utils/MockFactory";
import { markCellVisible } from "@src/shared/VisibilityUtils";

// Mock Image
class MockImage {
  onload: any = null;
  src: string = "";
  complete: boolean = true;
}
vi.stubGlobal("Image", MockImage);

// Mock CanvasRenderingContext2D
const mockContext = {
  clearRect: vi.fn(),
  fillRect: vi.fn(),
  strokeRect: vi.fn(),
  beginPath: vi.fn(),
  arc: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  closePath: vi.fn(),
  fill: vi.fn(),
  stroke: vi.fn(),
  setLineDash: vi.fn(),
  fillText: vi.fn(),
  drawImage: vi.fn(),
  createRadialGradient: vi.fn(() => ({
    addColorStop: vi.fn(),
  })),
  textAlign: "",
  textBaseline: "",
  strokeStyle: "",
  lineWidth: 0,
  globalAlpha: 1.0,
} as unknown as CanvasRenderingContext2D;

// Mock HTMLCanvasElement
const mockCanvas = {
  getContext: vi.fn(() => mockContext),
  width: 640,
  height: 480,
  getBoundingClientRect: vi.fn(() => ({
    left: 0,
    top: 0,
    width: 640,
    height: 480,
  })),
} as unknown as HTMLCanvasElement;

describe("Renderer Move Line", () => {
  let renderer: Renderer;
  const mockMap: MapDefinition = {
    width: 10,
    height: 10,
    cells: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    const mockThemeManager = {
      getAssetUrl: vi.fn().mockReturnValue("mock-asset-url"),
      getColor: vi.fn().mockReturnValue("#ffffff"),
      getCurrentThemeId: vi.fn().mockReturnValue("default"),
    };
    const mockAssetManager = {
      iconImages: {},
      unitSprites: {},
      enemySprites: {},
      getUnitSprite: vi.fn(),
      getEnemySprite: vi.fn(),
      getMiscSprite: vi.fn(),
      getIcon: vi.fn(),
    };
    renderer = new Renderer({
      canvas: mockCanvas,
      themeManager: mockThemeManager as any,
      assetManager: mockAssetManager as any
    });
    renderer.setCellSize(32);
  });

  it("should render full path for moving units", () => {
    const gameState: GameState = createMockGameState({
      t: 0,
      map: mockMap,
      units: [
        createMockUnit({
          id: asUnitId("s1"),
          pos: { x: 0.5, y: 0.5 },
          state: UnitState.Moving,
          targetPos: { x: 1.5, y: 0.5 },
          path: [
            { x: 1, y: 0 },
            { x: 2, y: 0 },
            { x: 2, y: 1 },
          ],
          hp: 100,
          maxHp: 100,
          stats: {
            damage: 10,
            fireRate: 500,
            attackRange: 1,
            speed: 2,
            accuracy: 95,
            soldierAim: 90,
            equipmentAccuracyBonus: 0,
          },
          commandQueue: [],
          archetypeId: "assault",
        }),
      ],
      enemies: [],
      gridState: new Uint8Array(10 * 10),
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
    for (const [x, y] of [[0, 0], [1, 0], [2, 0], [2, 1]]) {
      markCellVisible(gameState, x, y);
    }

    renderer.render(gameState);

    // Current implementation only draws to targetPos (1.5, 0.5) -> (48, 16)
    // We expect it to also draw to subsequent waypoints in path:
    // (2.5, 0.5) and (2.5, 1.5)

    // Check lineTo calls.
    // Initial call: moveTo(unitPos), lineTo(targetPos)
    // Subsequent calls (expected): lineTo(path[1]), lineTo(path[2])...

    // In current implementation, we only expect one lineTo for the movement line.
    // (Actually there might be other lineTo calls for health bars etc, but they use different coordinates)

    const lineToCalls = (mockContext.lineTo as any).mock.calls;

    // (1.5, 0.5) * 32 = (48, 16)
    expect(lineToCalls).toContainEqual([48, 16]);

    // These are expected with the NEW implementation
    // path[1] = {x: 2, y: 0} -> targetPos (2.5, 0.5) -> (80, 16)
    // path[2] = {x: 2, y: 1} -> targetPos (2.5, 1.5) -> (80, 48)
    expect(lineToCalls).toContainEqual([80, 16]);
    expect(lineToCalls).toContainEqual([80, 48]);
  });
});
