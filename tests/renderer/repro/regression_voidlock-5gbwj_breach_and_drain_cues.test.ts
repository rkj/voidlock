/**
 * The Breacher's windup shows on its door (voidlock-5gbwj) and the Signal
 * Leech's drain on its sentry (voidlock-fwmlj).
 */
import { describe, it, expect } from "vitest";
import { EnemyCueLayer } from "@src/renderer/visuals/EnemyCueLayer";
import type { Door, Enemy, GameState } from "@src/shared/types";
import { EnemyType } from "@src/shared/types";
import { scene, state, enemy, points, CELL } from "../visuals/enemyScene";

const door = (over: Partial<Door> = {}): Door => ({
  id: "d1",
  segment: [{ x: 2, y: 1 }, { x: 3, y: 1 }],
  orientation: "Vertical",
  state: "Closed",
  hp: 100,
  maxHp: 100,
  openDuration: 1,
  breach: { startedAt: 1000, completesAt: 3000 },
  ...over,
});

function filled(t: number, over: Partial<Door> = {}) {
  const { shared, context, ctx } = scene();
  const doors = [door(over)];
  // No enemies: the Breacher is out of sight and was not sent
  new EnemyCueLayer(shared).draw(ctx, state({ t, map: { width: 8, height: 3, cells: [], doors } }));
  return context.fillRect.mock.calls;
}

describe("voidlock-5gbwj: a door being broken", () => {
  it("fills over the windup on the door, with no alien in sight", () => {
    const early = filled(1500)[1];
    const late = filled(2500)[1];
    expect(Number(late[3])).toBeCloseTo(Number(early[3]) * 3);
    // Across the boundary between the two cells
    expect(Number(early[0]) + Number(early[2]) / 2).toBeCloseTo(3 * CELL);
  });

  it("is gone once the door is destroyed or nobody is breaking it", () => {
    expect(filled(2000, { state: "Destroyed" })).toHaveLength(0);
    expect(filled(2000, { breach: undefined })).toHaveLength(0);
  });
});

const SENTRY = {
  id: "t1",
  pos: { x: 1.5, y: 1.5 },
  hp: 105,
  maxHp: 140,
} as GameState["turrets"][number];

function drain(over: Partial<Enemy>, visible?: number[]) {
  const { shared, context, ctx } = scene();
  const leech = enemy("e1", EnemyType.SignalLeech, { x: 4.5, y: 1.5 }, over);
  new EnemyCueLayer(shared).draw(ctx, state({ t: 0, enemies: [leech], turrets: [SENTRY] }, visible));
  return points(context);
}

describe("voidlock-fwmlj: a Signal Leech draining a sentry", () => {
  it("zigzags from the middle of the sentry's cell to the Leech", () => {
    const drawn = drain({ leech: { turretId: "t1", firing: true } });
    const xs = drawn.map((p) => p.x / CELL);
    expect(Math.min(...xs)).toBeCloseTo(1.8, 1);
    expect(Math.max(...xs)).toBeCloseTo(4.2, 1);
    expect(new Set(drawn.map((p) => Math.round(p.y))).size).toBeGreaterThan(2);
  });

  it("is not drawn before it shoots, or when the Leech is out of sight", () => {
    expect(drain({ leech: { turretId: "t1" } })).toHaveLength(0);
    expect(drain({ leech: { turretId: "t1", firing: true } }, [0, 1])).toHaveLength(0);
  });
});
