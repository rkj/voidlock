import { describe, it, expect } from "vitest";
import { EnemyType } from "@src/shared/types";
import {
  addAlien,
  addSoldier,
  alien,
  arena,
  cellOf,
  floor,
  run,
  soldier,
} from "./arena";

const TENDER = EnemyType.BroodTender;
const DRONE = EnemyType.WarriorDrone;

/** A soldier shut away behind a wall, so the aliens have only each other. */
function nest(seed = 7) {
  const engine = arena(
    {
      ...floor(20, 5),
      walls: Array.from({ length: 5 }, (_, y) => ({
        p1: { x: 15, y },
        p2: { x: 15, y: y + 1 },
      })),
    },
    seed,
  );
  addSoldier(engine, "u1", 17, 2);
  return engine;
}

/** A Drone that stays put, missing `wound` of its 100 health. */
function patient(
  engine: ReturnType<typeof arena>,
  id: string,
  x: number,
  y: number,
  wound: number,
) {
  addAlien(engine, DRONE, id, x, y, { hp: 100 - wound, speed: 0 });
}

describe("Brood Tender", () => {
  it("channels for two seconds, visibly, to restore 30", () => {
    const engine = nest();
    addAlien(engine, TENDER, "t1", 3, 2);
    patient(engine, "d1", 4, 2, 50);
    run(engine, 0.2);
    const channel = engine.getState(false).enemies[0].healChannel;
    expect(channel?.targetId).toBe("d1");
    expect(channel!.completesAt - channel!.startedAt).toBe(2000);

    run(engine, 1.6);
    expect(alien(engine, "d1").hp).toBe(50);
    run(engine, 0.4);
    expect(alien(engine, "d1").hp).toBe(80);
    expect(alien(engine, "t1").healChannel).toBeUndefined();
  });

  it("then waits eight seconds before healing again", () => {
    const engine = nest();
    addAlien(engine, TENDER, "t1", 3, 2);
    patient(engine, "d1", 4, 2, 90);
    run(engine, 2.2);
    expect(alien(engine, "d1").hp).toBe(40);
    run(engine, 7.6);
    expect(alien(engine, "t1").healChannel).toBeUndefined();
    run(engine, 2.6);
    expect(alien(engine, "d1").hp).toBe(70);
  });

  it("is interrupted by damage", () => {
    const engine = nest();
    addAlien(engine, TENDER, "t1", 3, 2);
    patient(engine, "d1", 4, 2, 50);
    run(engine, 1.5);
    const first = alien(engine, "t1").healChannel;
    engine.updateEnemy("t1", { hp: 60 });
    run(engine, 1);
    // The first heal would have landed by now; a new one is under way
    expect(alien(engine, "d1").hp).toBe(50);
    expect(alien(engine, "t1").healChannel?.startedAt).toBeGreaterThan(
      first!.startedAt,
    );
  });

  it("never completes while it keeps being hit", () => {
    const engine = nest();
    addAlien(engine, TENDER, "t1", 3, 2);
    patient(engine, "d1", 4, 2, 50);
    for (let hp = 70; hp > 10; hp -= 10) {
      run(engine, 1.5);
      engine.updateEnemy("t1", { hp });
    }
    expect(alien(engine, "d1").hp).toBe(50);
  });

  it("walks to within two cells first", () => {
    const engine = nest();
    addAlien(engine, TENDER, "t1", 2, 2);
    patient(engine, "d1", 7, 2, 50);
    run(engine, 0.2);
    expect(alien(engine, "t1").healChannel).toBeUndefined();
    run(engine, 7);
    expect(cellOf(alien(engine, "t1")).x).toBeGreaterThanOrEqual(5);
    expect(alien(engine, "d1").hp).toBe(80);
  });

  it("chooses the most wounded", () => {
    const engine = nest();
    addAlien(engine, TENDER, "t1", 3, 2);
    patient(engine, "d1", 4, 2, 40);
    patient(engine, "d2", 2, 2, 70);
    run(engine, 0.2);
    expect(alien(engine, "t1").healChannel?.targetId).toBe("d2");
  });

  it("settles a tie with the engine PRNG", () => {
    const chosen = (seed: number) => {
      const engine = nest(seed);
      addAlien(engine, TENDER, "t1", 3, 2);
      patient(engine, "d1", 4, 2, 50);
      patient(engine, "d2", 2, 2, 50);
      run(engine, 0.2);
      return alien(engine, "t1").healChannel?.targetId;
    };
    const seeds = Array.from({ length: 12 }, (_, i) => (i + 1) * 104_729);
    expect(seeds.map(chosen)).toEqual(seeds.map(chosen));
    expect(new Set(seeds.map(chosen))).toEqual(new Set(["d1", "d2"]));
  });

  it("leaves scratches, Hives, Tenders and itself alone", () => {
    const engine = nest();
    addAlien(engine, TENDER, "t1", 3, 2, { hp: 20 });
    patient(engine, "d1", 4, 2, 29);
    addAlien(engine, EnemyType.Hive, "h1", 2, 2, { hp: 100, maxHp: 500 });
    addAlien(engine, TENDER, "t2", 3, 3, { hp: 20 });
    run(engine, 3);
    expect(alien(engine, "t1").healChannel).toBeUndefined();
    expect(alien(engine, "t2").healChannel).toBeUndefined();
    expect(alien(engine, "h1").hp).toBe(100);
  });

  it("cannot bring back the dead", () => {
    const engine = nest();
    addAlien(engine, TENDER, "t1", 3, 2);
    patient(engine, "d1", 4, 2, 50);
    run(engine, 1);
    engine.updateEnemy("d1", { hp: 0 });
    run(engine, 2);
    expect(engine.getState().enemies.map((e) => e.id)).toEqual(["t1"]);
  });

  it("follows the nearest fighter when nobody needs it", () => {
    const engine = nest();
    addAlien(engine, TENDER, "t1", 2, 2);
    patient(engine, "d1", 10, 2, 0);
    run(engine, 12);
    expect(cellOf(alien(engine, "t1")).x).toBeGreaterThanOrEqual(8);
  });

  it("uses its weak attack on a soldier within reach", () => {
    const engine = arena(floor(12, 3));
    addSoldier(engine, "u1", 1, 1);
    addAlien(engine, TENDER, "t1", 3, 1);
    run(engine, 6);
    expect(soldier(engine, "u1").hp).toBeLessThan(10_000);
    expect((10_000 - soldier(engine, "u1").hp) % 10).toBe(0);
  });
});
