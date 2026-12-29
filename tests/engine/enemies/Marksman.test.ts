import { describe, it, expect } from "vitest";
import { EnemyType } from "@src/shared/types";
import {
  addAlien,
  addSoldier,
  alien,
  arena,
  cellOf,
  floor,
  moveSoldier,
  run,
  soldier,
} from "./arena";

const MARKSMAN = EnemyType.AcidMarksman;

/** A wall between columns 5 and 6 from the top down to row 8. */
const walled = () => ({
  ...floor(14, 12),
  walls: Array.from({ length: 9 }, (_, y) => ({
    p1: { x: 6, y },
    p2: { x: 6, y: y + 1 },
  })),
});

function standoff(distance = 6, seed = 7) {
  const engine = arena(floor(14, 12), seed);
  addSoldier(engine, "u1", 1, 1);
  addAlien(engine, MARKSMAN, "m1", 1 + distance, 1);
  return engine;
}

describe("Acid Marksman", () => {
  it("aims for 1.2 seconds, in the state the client gets, before shooting", () => {
    const engine = standoff();
    run(engine, 0.2);
    const seen = engine.getState(true).enemies.find((e) => e.id === "m1");
    expect(seen?.aim?.targetId).toBe("u1");
    expect(seen!.aim!.completesAt - seen!.aim!.startedAt).toBe(1200);

    run(engine, 0.9);
    expect(soldier(engine, "u1").hp).toBe(10_000);

    run(engine, 0.3);
    expect(alien(engine, "m1").aim).toBeUndefined();
    expect(alien(engine, "m1").lastAttackTarget).toBeDefined();
  });

  it("shows the aim line again before each later shot, at its own rate", () => {
    const engine = standoff();
    const aims: number[] = [];
    for (let i = 0; i < 100; i++) {
      engine.update(100);
      const aim = alien(engine, "m1").aim;
      if (aim && aims[aims.length - 1] !== aim.startedAt) {
        aims.push(aim.startedAt);
      }
    }
    expect(aims.length).toBeGreaterThanOrEqual(3);
    // 2200 ms at speed 20
    expect(aims[2] - aims[1]).toBeGreaterThanOrEqual(3300);
    expect(aims[2] - aims[1]).toBeLessThan(3500);
  });

  it("drops a blocked shot and moves to find another lane", () => {
    const engine = arena(walled());
    addSoldier(engine, "u1", 8, 1);
    addAlien(engine, MARKSMAN, "m1", 13, 1);
    run(engine, 0.5);
    expect(alien(engine, "m1").aim).toBeDefined();

    moveSoldier(engine, "u1", 2, 1);
    run(engine, 1);
    expect(alien(engine, "m1").aim).toBeUndefined();
    expect(alien(engine, "m1").lastAttackTime).toBeUndefined();
    expect(soldier(engine, "u1").hp).toBe(10_000);

    const blockedCell = cellOf(alien(engine, "m1"));
    run(engine, 5);
    expect(cellOf(alien(engine, "m1"))).not.toEqual(blockedCell);
  });

  it("moves away from a soldier who closes, without shooting", () => {
    const engine = standoff(6);
    run(engine, 0.5);
    moveSoldier(engine, "u1", 5, 1);
    run(engine, 0.2);
    expect(alien(engine, "m1").marksman?.relocatingTo).toBeDefined();
    expect(alien(engine, "m1").aim).toBeUndefined();
    run(engine, 0.8);
    expect(alien(engine, "m1").lastAttackTime).toBeUndefined();

    run(engine, 8);
    const gap = Math.hypot(
      alien(engine, "m1").pos.x - soldier(engine, "u1").pos.x,
      alien(engine, "m1").pos.y - soldier(engine, "u1").pos.y,
    );
    expect(gap).toBeGreaterThanOrEqual(4);
  });

  it("stands and fights when it has nowhere to go", () => {
    const engine = arena(floor(3, 1));
    addSoldier(engine, "u1", 0, 0);
    addAlien(engine, MARKSMAN, "m1", 2, 0);
    run(engine, 1.5);
    expect(alien(engine, "m1").lastAttackTime).toBeDefined();
  });

  it("finds another lane after two seconds without one", () => {
    const engine = arena(walled());
    addSoldier(engine, "u1", 8, 10);
    addAlien(engine, MARKSMAN, "m1", 3, 10);
    run(engine, 0.3);
    // Out of range, along the same open row
    moveSoldier(engine, "u1", 13, 11);
    const start = cellOf(alien(engine, "m1"));
    run(engine, 1.5);
    expect(cellOf(alien(engine, "m1"))).toEqual(start);
    run(engine, 2);
    expect(cellOf(alien(engine, "m1"))).not.toEqual(start);
  });

  it("picks among its targets with the engine PRNG", () => {
    const chosen = (seed: number) => {
      const engine = arena(floor(14, 12), seed);
      addSoldier(engine, "u1", 1, 1);
      addSoldier(engine, "u2", 1, 3);
      addAlien(engine, MARKSMAN, "m1", 7, 2);
      run(engine, 0.2);
      return alien(engine, "m1").aim?.targetId;
    };
    const seeds = Array.from({ length: 12 }, (_, i) => (i + 1) * 104_729);
    expect(seeds.map(chosen)).toEqual(seeds.map(chosen));
    expect(new Set(seeds.map(chosen))).toEqual(new Set(["u1", "u2"]));
  });
});
