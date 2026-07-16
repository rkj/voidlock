import { asEnemyId, asUnitId } from "@src/shared/types/ids";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { Renderer } from "@src/renderer/Renderer";
import {
  GameState,
  MapDefinition,
  CellType,
  UnitState,
  EnemyType,
} from "@src/shared/types";
import {
  createMockUnit,
  createMockEnemy,
  createMockGameState,
} from "@tests/helpers/MockFactory";
import { markCellVisible } from "@src/shared/VisibilityUtils";
import { createMockCanvas } from "@tests/helpers/CanvasStub";

// Mock HTMLCanvasElement and Context
const mock = createMockCanvas(100, 100);
mock.canvas.width = 0;
mock.canvas.height = 0;
const mockContext = mock.context as unknown as CanvasRenderingContext2D;
const mockCanvas = mock.canvas as unknown as HTMLCanvasElement;

// Mock Image
vi.stubGlobal(
  "Image",
  class {
    src = "";
    onload = null;
  },
);

describe("Renderer LOS", () => {
  let renderer: Renderer;
  let state: GameState;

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

    const map: MapDefinition = {
      width: 10,
      height: 10,
      cells: [], // Empty map
      extraction: { x: 9, y: 9 },
    };
    // Fill with floors
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        map.cells.push({ x, y, type: CellType.Floor });
      }
    }

    state = createMockGameState({
      t: 0,
      map,
      units: [
        createMockUnit({
          id: asUnitId("u1"),
          pos: { x: 5, y: 5 },
          hp: 100,
          maxHp: 100,
          state: UnitState.Idle,
          stats: {
            speed: 1,
            attackRange: 5,
            damage: 10,
            fireRate: 100,
            accuracy: 95,
            soldierAim: 90,
            equipmentAccuracyBonus: 0,
          },
          commandQueue: [],
          archetypeId: "assault",
        }),
      ],
      enemies: [
        createMockEnemy({
          id: asEnemyId("e1"),
          pos: { x: 6, y: 6 },
          hp: 50,
          maxHp: 50,
          speed: 1,
          attackRange: 1,
          damage: 10,
          fireRate: 100,
          type: EnemyType.Melee,
          difficulty: 1,
        }),
      ],
      objectives: [],
      // @ts-ignore
      settings: {
        losOverlayEnabled: true, // ENABLE OVERLAY
        mode: "Simulation" as any,
        debugOverlayEnabled: false,
        debugSnapshots: false,
        timeScale: 1.0,
        isPaused: false,
        isSlowMotion: false,
        allowTacticalPause: true,
      },
      status: "Playing",
      stats: {
        threatLevel: 0,
        aliensKilled: 0,
        elitesKilled: 0,
        casualties: 0,
        scrapGained: 0,
      },
    });
    markCellVisible(state, 6, 6);
  });

  it("should create radial gradient for units when losOverlayEnabled is true", () => {
    renderer.render(state);

    // Check if createRadialGradient was called
    // u1 at 5,5 * 32 = 160, 160. Radius 5 * 32 = 160.
    expect(mockContext.createRadialGradient).toHaveBeenCalledWith(
      160,
      160,
      0,
      160,
      160,
      640,
    );

    // Check if fillStyle was set to the gradient
    // We can't easily check the value of fillStyle if it's an object, but we can check if it was assigned
    // Indirectly, by checking if fill() was called after setting gradient
    expect(mockContext.fill).toHaveBeenCalled();
  });

  it("should create radial gradient for visible enemies", () => {
    renderer.render(state);

    // e1 at 6,6 * 32 = 192, 192. Radius 10 * 32 = 320.
    expect(mockContext.createRadialGradient).toHaveBeenCalledWith(
      192,
      192,
      0,
      192,
      192,
      640,
    );
  });
});
