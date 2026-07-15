import { describe, it, expect, beforeEach, vi } from "vitest";
import { MapRenderer } from "../../src/map-viewer/MapRenderer";
import type { MapDefinition as MapDef } from "../../src/shared/types";
import { CellType } from "../../src/shared/types";

const mockContext = {
  clearRect: vi.fn(),
  fillRect: vi.fn(),
  strokeRect: vi.fn(),
  beginPath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  stroke: vi.fn(),
  arc: vi.fn(),
  fill: vi.fn(),
  fillText: vi.fn(),
};

const mockCanvas = {
  getContext: vi.fn(() => mockContext),
  width: 0,
  height: 0,
} as unknown as HTMLCanvasElement;

const mockTheme = {
  getColor: vi.fn(() => "#fff"),
} as unknown as import("../../src/renderer/ThemeManager").ThemeManager;

function makeMap(walls: { p1: { x: number; y: number }; p2: { x: number; y: number } }[]): MapDef {
  return {
    width: 2,
    height: 2,
    cells: [
      { x: 0, y: 0, type: CellType.Floor },
      { x: 1, y: 0, type: CellType.Floor },
      { x: 0, y: 1, type: CellType.Floor },
      { x: 1, y: 1, type: CellType.Floor },
    ],
    walls,
    doors: [],
    spawnPoints: [],
    objectives: [],
  };
}

describe("regression voidlock-nxn2j: same-size map reload must not render stale walls", () => {
  let renderer: MapRenderer;

  beforeEach(() => {
    vi.clearAllMocks();
    renderer = new MapRenderer(mockCanvas, mockTheme);
  });

  it("rebuilds the wall graph when a different same-size map object is rendered", () => {
    // First map: internal wall between (0,0) and (1,0).
    renderer.render(makeMap([{ p1: { x: 1, y: 0 }, p2: { x: 1, y: 1 } }]));
    const wallLinesFirst = mockContext.lineTo.mock.calls.length;

    vi.clearAllMocks();

    // Second map: same dimensions and cell count, no internal wall.
    // Before the fix, the graph cache key was `${w}x${h}-${cellCount}`, so
    // the old graph (with the wall) was reused and stale walls rendered.
    renderer.render(makeMap([]));
    const wallLinesSecond = mockContext.lineTo.mock.calls.length;

    expect(wallLinesSecond).toBeLessThan(wallLinesFirst);
  });
});
