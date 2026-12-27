/** A small scene for the enemy icon and cue tests: a mock context and state. */
import { vi } from "vitest";
import { createMockCanvasContext } from "@tests/helpers/CanvasStub";
import { createMockGameState, createMockUnit } from "@tests/helpers/MockFactory";
import { SharedRendererState } from "@src/renderer/visuals/SharedRendererState";
import type { AssetManager } from "@src/renderer/visuals/AssetManager";
import type { ThemeManager } from "@src/renderer/ThemeManager";
import type { Enemy, GameState, Unit, Vector2 } from "@src/shared/types";
import { EnemyType, UnitState } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";
import { markCellVisible } from "@src/shared/VisibilityUtils";

export const CELL = 32;

export function scene() {
  const theme = { getColor: vi.fn((name: string) => name), getAssetUrl: vi.fn() };
  const assets = { iconImages: {}, getEnemySprite: vi.fn(), getUnitSprite: vi.fn() };
  const shared = new SharedRendererState(
    theme as Partial<ThemeManager> as ThemeManager,
    assets as unknown as AssetManager,
  );
  shared.cellSize = CELL;
  const context = createMockCanvasContext();
  return { shared, context, ctx: context as unknown as CanvasRenderingContext2D };
}

export function enemy(id: string, type: EnemyType, pos: Vector2, over: Partial<Enemy> = {}): Enemy {
  const base = { id, type, pos, hp: 80, maxHp: 80, state: UnitState.Idle };
  return { ...base, ...over } as Partial<Enemy> as Enemy;
}

export function soldier(id: string, pos: Vector2): Unit {
  return createMockUnit({ id: asUnitId(id), pos });
}

/** An 8 by 3 ship in which the cells named are in sight (all of them by default). */
export function state(over: Partial<GameState>, visible?: number[]): GameState {
  const result = createMockGameState({
    map: { width: 8, height: 3, cells: [] },
    gridState: new Uint8Array(24),
    ...over,
  });
  for (let x = 0; x < 8; x++) {
    if (visible && !visible.includes(x)) continue;
    for (let y = 0; y < 3; y++) markCellVisible(result, x, y);
  }
  return result;
}

/** Every point the path calls went to. */
export function points(context: ReturnType<typeof createMockCanvasContext>): Vector2[] {
  return [...context.moveTo.mock.calls, ...context.lineTo.mock.calls].map(
    ([x, y]) => ({ x: Number(x), y: Number(y) }),
  );
}
