/**
 * A damaged sentry shows its health and sits in the middle of its cell
 * (voidlock-l462s), a destroyed door does not look like an open one
 * (voidlock-d3eak), and the two newest aliens have shapes (voidlock-6f5g1).
 */
import { describe, it, expect } from "vitest";
import { MapEntityLayer } from "@src/renderer/visuals/MapEntityLayer";
import { MapLayer } from "@src/renderer/visuals/MapLayer";
import { enemyOutline } from "@src/renderer/visuals/enemyIcon";
import type { Door, GameState } from "@src/shared/types";
import { EnemyType } from "@src/shared/types";
import { scene, state, CELL } from "../visuals/enemyScene";

function sentry(hp: number) {
  const { shared, context, ctx } = scene();
  // The engine places a sentry at the centre of the cell the player chose
  const turret = { id: "t1", pos: { x: 2.5, y: 1.5 }, hp, maxHp: 140 } as GameState["turrets"][number];
  new MapEntityLayer(shared).draw(ctx, state({ turrets: [turret] }));
  return context;
}

describe("voidlock-l462s: sentries", () => {
  it("are drawn in the middle of their cell", () => {
    expect(sentry(140).arc.mock.calls[0].slice(0, 2)).toEqual([2.5 * CELL, 1.5 * CELL]);
  });

  it("show a health bar once damaged", () => {
    expect(sentry(140).fillRect).not.toHaveBeenCalled();
    const [back, bar] = sentry(35).fillRect.mock.calls;
    expect(Number(bar[2]) / (Number(back[2]) - 2)).toBeCloseTo(0.25);
  });
});

function drawnDoor(over: Partial<Door>) {
  const { shared, context, ctx } = scene();
  const door: Door = {
    id: "d1",
    segment: [{ x: 2, y: 1 }, { x: 3, y: 1 }],
    orientation: "Vertical",
    state: "Open",
    hp: 0,
    maxHp: 100,
    openDuration: 1,
    ...over,
  };
  new MapLayer(shared)["renderDoor"](ctx, door);
  return context;
}

describe("voidlock-d3eak: a destroyed door", () => {
  it("leaves debris an open door does not have", () => {
    expect(drawnDoor({}).fillRect).not.toHaveBeenCalled();
    expect(drawnDoor({ state: "Destroyed" }).fillRect.mock.calls.length).toBeGreaterThan(2);
  });
});

describe("voidlock-6f5g1: the newest aliens", () => {
  it("have shapes of their own", () => {
    const shapes = Object.values(EnemyType).map((type) => JSON.stringify(enemyOutline(type)));
    for (const type of [EnemyType.Breacher, EnemyType.SignalLeech]) {
      const own = JSON.stringify(enemyOutline(type));
      expect(own).toBeDefined();
      expect(shapes.filter((s) => s === own)).toHaveLength(1);
    }
  });
});
