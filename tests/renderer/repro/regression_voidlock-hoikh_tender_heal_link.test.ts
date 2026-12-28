/**
 * The Brood Tender's heal was invisible: no link while it channelled and no
 * sign when the health arrived (voidlock-hoikh).
 */
import { describe, it, expect } from "vitest";
import { EnemyCueLayer } from "@src/renderer/visuals/EnemyCueLayer";
import type { Enemy } from "@src/shared/types";
import { EnemyType } from "@src/shared/types";
import { asEnemyId } from "@src/shared/types/ids";
import { scene, state, enemy, points, CELL } from "../visuals/enemyScene";

const CHANNEL = { targetId: asEnemyId("e2"), startedAt: 1000, completesAt: 3000, hp: 80 };
const tender = (over: Partial<Enemy> = { healChannel: CHANNEL }) =>
  enemy("e1", EnemyType.BroodTender, { x: 1.5, y: 1.5 }, over);
const patient = () => enemy("e2", EnemyType.WarriorDrone, { x: 5.5, y: 1.5 });

function link(t: number, enemies: Enemy[], visible?: number[]) {
  const { shared, context, ctx } = scene();
  new EnemyCueLayer(shared).draw(ctx, state({ t, enemies }, visible));
  return points(context).map((p) => p.x / CELL);
}

/** Rings drawn on the frame after the channel ends, and on one half a second on. */
function after(over: Partial<Enemy>) {
  const { shared, context, ctx } = scene();
  const layer = new EnemyCueLayer(shared);
  const rings = () => context.arc.mock.calls.filter((call) => Number(call[0]) === 5.5 * CELL).length;

  layer.draw(ctx, state({ t: 2900, enemies: [tender(), patient()] }));
  layer.draw(ctx, state({ t: 3000, enemies: [tender(over), patient()] }));
  const landed = rings();
  context.arc.mockClear();
  layer.draw(ctx, state({ t: 4000, enemies: [tender(over), patient()] }));
  return { landed, later: rings() };
}

describe("voidlock-hoikh: the Tender's heal", () => {
  it("links the Tender to its patient, filling with the channel", () => {
    const drawn = link(2000, [tender(), patient()]);
    expect(Math.max(...drawn)).toBeCloseTo(5.5, 1);
    expect(Math.min(...drawn)).toBeCloseTo(1.5, 1);
  });

  it("fills between the two icons, so early progress is not hidden under one", () => {
    const drawn = link(1200, [tender(), patient()]);
    expect(drawn.some((x) => Math.abs(x - 1.8) < 0.01)).toBe(true);
    expect(drawn.some((x) => Math.abs(x - 2.14) < 0.01)).toBe(true);
  });

  it("draws only the part of the link that is in sight", () => {
    const drawn = link(2000, [tender(), patient()], [0, 1, 2, 5, 6]);
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.filter((x) => x > 3.01 && x < 4.99)).toEqual([]);
  });

  it("draws nothing when the patient is not known to the player", () => {
    expect(link(2000, [tender()])).toEqual([]);
  });

  it("marks the patient when the heal lands, briefly", () => {
    const { landed, later } = after({ healReadyAt: 11000 });
    expect(landed).toBeGreaterThan(0);
    expect(later).toBe(0);
  });

  it("starts the mark outside the patient's icon", () => {
    const { shared, context, ctx } = scene();
    const layer = new EnemyCueLayer(shared);
    layer.draw(ctx, state({ t: 2900, enemies: [tender(), patient()] }));
    layer.draw(ctx, state({ t: 3000, enemies: [tender({ healReadyAt: 11000 }), patient()] }));
    const radius = Number(context.arc.mock.calls.at(-1)?.[2]);
    expect(radius).toBeGreaterThan(CELL * 0.33);
  });

  it("marks nobody when the channel is broken off", () => {
    expect(after({}).landed).toBe(0);
  });
});
