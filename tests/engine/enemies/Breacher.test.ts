import { describe, it, expect } from "vitest";
import {
  addAlien,
  addSoldier,
  alien,
  arena,
  cellOf,
  moveSoldier,
  run,
} from "./arena";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import type { CoreEngine } from "@src/engine/CoreEngine";
import { EnemyType, EngineMode } from "@src/shared/types";
import type { Door, Enemy } from "@src/shared/types";

const door = (id: string, x: number, state: Door["state"] = "Closed"): Door => ({
  id,
  segment: [
    { x: x - 1, y: 0 },
    { x, y: 0 },
  ],
  orientation: "Vertical",
  state,
  hp: 100,
  maxHp: 100,
  openDuration: 1,
});

/** A one-cell corridor; soldiers cannot leave from the far corner by chance. */
const corridor = (doors: Door[], length = 12) =>
  makeFloorMap(length, 1, {
    spawnPoints: [],
    extraction: { x: length - 1, y: 0 },
    doors,
  });

const hunting = (x: number): Partial<Enemy> => ({
  breacher: { quarry: { x, y: 0 } },
});

const doorState = (engine: CoreEngine, id = "door") =>
  engine.getState().map.doors?.find((d) => d.id === id)?.state;

/** Runs until `done` holds, a tick at a time; returns whether it did. */
function until(engine: CoreEngine, seconds: number, done: () => boolean) {
  for (let i = 0; i < Math.round((seconds * 1000) / 16); i++) {
    if (done()) return true;
    engine.update(16);
  }
  return done();
}

const windingUp = (engine: CoreEngine) =>
  until(engine, 20, () => !!alien(engine, "b").breach);

/** A Breacher at x=1, a shut door at x=5 and a soldier far behind it. */
function siege(state: Door["state"] = "Closed", extra: Partial<Enemy> = {}) {
  const engine = arena(corridor([door("door", 5, state)]));
  addSoldier(engine, "s", 9, 0);
  addAlien(engine, EnemyType.Breacher, "b", 1, 0, { ...hunting(9), ...extra });
  return engine;
}

describe("Breacher", () => {
  it("goes after a soldier it has seen and breaks the door that shut between them", () => {
    const engine = arena(corridor([door("door", 5, "Open")]));
    addSoldier(engine, "s", 9, 0);
    addAlien(engine, EnemyType.Breacher, "b", 1, 0);

    expect(until(engine, 30, () => doorState(engine) === "Destroyed")).toBe(true);
    run(engine, 10);
    expect(cellOf(alien(engine, "b")).x).toBeGreaterThanOrEqual(5);
  });

  it("holds still for two seconds, showing the door it is breaking", () => {
    const engine = siege();
    expect(windingUp(engine)).toBe(true);

    const { breach, pos } = alien(engine, "b");
    expect(breach?.doorId).toBe("door");
    expect(breach!.completesAt - breach!.startedAt).toBe(2000);
    expect(cellOf({ pos })).toEqual({ x: 4, y: 0 });

    run(engine, 1.8);
    expect(alien(engine, "b").pos).toEqual(pos);
    expect(doorState(engine)).toBe("Closed");

    run(engine, 0.4);
    expect(doorState(engine)).toBe("Destroyed");
    expect(alien(engine, "b").breach).toBeUndefined();
  });

  it("breaks a locked door too", () => {
    const engine = siege("Locked");
    expect(until(engine, 30, () => doorState(engine) === "Destroyed")).toBe(true);
  });

  it("leaves the passage open for the rest of the mission", () => {
    const engine = siege();
    expect(until(engine, 30, () => doorState(engine) === "Destroyed")).toBe(true);
    engine.clearEnemies();
    run(engine, 5);
    expect(doorState(engine)).toBe("Destroyed");
  });

  it("opens line of sight and line of fire through the broken door", () => {
    const engine = arena(corridor([door("door", 5)]));
    addSoldier(engine, "s", 7, 0, { engagementPolicy: "ENGAGE" });
    addAlien(engine, EnemyType.Breacher, "b", 1, 0, {
      ...hunting(7),
      hp: 10_000,
      maxHp: 10_000,
    });
    expect(until(engine, 30, () => doorState(engine) === "Destroyed")).toBe(true);
    expect(alien(engine, "b").hp).toBe(10_000);
    run(engine, 3);
    expect(alien(engine, "b").hp).toBeLessThan(10_000);
  });

  it("does not shoot at a soldier beside it while winding up", () => {
    const engine = siege();
    expect(windingUp(engine)).toBe(true);
    addSoldier(engine, "near", 3, 0, { aiEnabled: false });
    run(engine, 1.5);
    expect(alien(engine, "b").breach).toBeDefined();
    expect(engine.getState().units.find((u) => u.id === "near")!.hp).toBe(10_000);
  });

  it("waits twelve seconds between breaches", () => {
    const engine = arena(corridor([door("door", 3), door("far", 6, "Locked")]));
    addSoldier(engine, "s", 9, 0);
    addAlien(engine, EnemyType.Breacher, "b", 1, 0, hunting(9));

    expect(until(engine, 30, () => doorState(engine) === "Destroyed")).toBe(true);
    const first = engine.getState().t;
    expect(windingUp(engine)).toBe(true);
    const next = alien(engine, "b").breach!;
    expect(next.doorId).toBe("far");
    expect(next.startedAt - first).toBeGreaterThanOrEqual(12_000 - 16);
  });

  it("opens an unlocked door like any alien while it is recovering", () => {
    const engine = arena(corridor([door("door", 3), door("far", 6)]));
    addSoldier(engine, "s", 9, 0);
    addAlien(engine, EnemyType.Breacher, "b", 1, 0, hunting(9));

    expect(until(engine, 30, () => cellOf(alien(engine, "b")).x >= 6)).toBe(true);
    expect(doorState(engine, "far")).not.toBe("Destroyed");
  });

  it("breaks nothing when it is not hunting anyone", () => {
    // The soldier is behind a locked door, so the Breacher never sees them
    const engine = arena(corridor([door("door", 5), door("far", 8, "Locked")]));
    addSoldier(engine, "s", 10, 0);
    addAlien(engine, EnemyType.Breacher, "b", 1, 0);
    run(engine, 30);
    expect(doorState(engine)).not.toBe("Destroyed");
    expect(doorState(engine, "far")).toBe("Locked");
  });

  it("loses interest once it reaches where it last saw them", () => {
    const engine = arena(corridor([door("door", 8, "Locked")]));
    addSoldier(engine, "s", 10, 0);
    addAlien(engine, EnemyType.Breacher, "b", 1, 0, hunting(4));
    expect(until(engine, 20, () => !alien(engine, "b").breacher?.quarry)).toBe(true);
  });

  it("gives up the windup when a soldier opens the door", () => {
    const engine = siege();
    expect(windingUp(engine)).toBe(true);
    moveSoldier(engine, "s", 5, 0);
    run(engine, 3);
    expect(alien(engine, "b").breach).toBeUndefined();
    expect(doorState(engine)).not.toBe("Destroyed");
  });

  it("leaves the door standing if it dies while winding up", () => {
    const engine = siege();
    expect(windingUp(engine)).toBe(true);
    engine.updateEnemy("b", { hp: 0 });
    run(engine, 4);
    expect(doorState(engine)).toBe("Closed");
  });

  it("is the only alien that destroys doors", () => {
    for (const type of [EnemyType.SwarmMelee, EnemyType.PraetorianGuard]) {
      const engine = arena(corridor([door("door", 5, "Open")]));
      addSoldier(engine, "s", 9, 0);
      addAlien(engine, type, "a", 1, 0);
      run(engine, 30);
      expect(doorState(engine)).not.toBe("Destroyed");
    }
  });

  it("is shown winding up to a player who can see the door", () => {
    const engine = siege();
    addAlien(engine, EnemyType.SwarmMelee, "hidden", 1, 0, {
      speed: 0,
    });
    expect(windingUp(engine)).toBe(true);

    const seen = engine.getState(true).enemies;
    expect(seen.map((e) => e.id)).toEqual(["b"]);
    expect(seen[0].breach?.doorId).toBe("door");
  });

  it("keeps the windup and the broken door through a resumed mission", () => {
    const engine = siege();
    expect(windingUp(engine)).toBe(true);
    run(engine, 1);
    const snapshot = structuredClone(engine.getState());
    run(engine, 5);

    const resumed = makeEngine({
      map: corridor([door("door", 5)]),
      seed: 7,
      agentControlEnabled: false,
      mode: EngineMode.Simulation,
      initialSnapshots: [snapshot],
      targetTick: engine.getState().t,
    });

    expect(resumed.getState().t).toBe(engine.getState().t);
    expect(doorState(resumed)).toBe("Destroyed");
    expect(alien(resumed, "b").pos).toEqual(alien(engine, "b").pos);
    expect(alien(resumed, "b").breacher).toEqual(alien(engine, "b").breacher);
  });
});
