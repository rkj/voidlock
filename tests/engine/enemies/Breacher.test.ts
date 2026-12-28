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
import type { Door } from "@src/shared/types";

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

const doorOf = (engine: CoreEngine, id = "door", pruned = false) =>
  engine.getState(pruned).map.doors!.find((d) => d.id === id)!;

const doorState = (engine: CoreEngine, id = "door") =>
  doorOf(engine, id).state;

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

const broken = (engine: CoreEngine, id = "door") =>
  until(engine, 30, () => doorState(engine, id) === "Destroyed");

/** A Breacher at x=1, a shut door at x=5 and a soldier far behind it. */
function siege(state: Door["state"] = "Closed") {
  const engine = arena(corridor([door("door", 5, state)]));
  addSoldier(engine, "s", 9, 0);
  addAlien(engine, EnemyType.Breacher, "b", 1, 0);
  return engine;
}

/** A wall across the whole of a two-row map, between the rows. */
const rows = (length: number, gap: number[], doors: Door[] = []) =>
  makeFloorMap(length, 3, {
    spawnPoints: [],
    extraction: { x: length - 1, y: 2 },
    doors,
    walls: Array.from({ length }, (_, x) => x)
      .filter((x) => !gap.includes(x))
      .map((x) => ({ p1: { x, y: 1 }, p2: { x: x + 1, y: 1 } })),
  });

describe("Breacher", () => {
  it("heads for a soldier it has never seen, breaking the shut door on the way", () => {
    const engine = siege();
    expect(broken(engine)).toBe(true);
    run(engine, 10);
    expect(cellOf(alien(engine, "b")).x).toBeGreaterThanOrEqual(5);
  });

  it("does not open the door it spawned beside", () => {
    const engine = arena(corridor([door("door", 5)]));
    addSoldier(engine, "s", 9, 0);
    addAlien(engine, EnemyType.Breacher, "b", 4, 0);

    let opened = false;
    until(engine, 5, () => {
      const d = doorOf(engine);
      opened ||= d.state === "Open" || d.targetState === "Open";
      return d.state === "Destroyed";
    });
    expect(opened).toBe(false);
    expect(doorState(engine)).toBe("Destroyed");
  });

  it("goes for the soldier nearest by the way it has to walk", () => {
    // "behind" is two cells off but only reachable round the end of the wall
    const engine = arena(rows(12, [11]));
    addSoldier(engine, "behind", 2, 2);
    addSoldier(engine, "along", 9, 0);
    addAlien(engine, EnemyType.Breacher, "b", 2, 0);
    engine.update(16);
    expect(alien(engine, "b").forcedTargetId).toBe("along");
  });

  it("picks again a second later, as other aliens do", () => {
    const engine = arena(corridor([], 30));
    addSoldier(engine, "first", 10, 0, { aiEnabled: false });
    addSoldier(engine, "second", 28, 0, { aiEnabled: false });
    addAlien(engine, EnemyType.Breacher, "b", 14, 0, { speed: 0 });
    engine.update(16);
    expect(alien(engine, "b").forcedTargetId).toBe("first");

    moveSoldier(engine, "second", 16, 0);
    run(engine, 0.5);
    expect(alien(engine, "b").forcedTargetId).toBe("first");
    run(engine, 0.7);
    expect(alien(engine, "b").forcedTargetId).toBe("second");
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
    expect(broken(siege("Locked"))).toBe(true);
  });

  it("leaves the passage open for the rest of the mission", () => {
    const engine = siege();
    expect(broken(engine)).toBe(true);
    engine.clearEnemies();
    run(engine, 5);
    expect(doorState(engine)).toBe("Destroyed");
  });

  it("opens line of sight and line of fire through the broken door", () => {
    const engine = arena(corridor([door("door", 5)]));
    addSoldier(engine, "s", 7, 0, { engagementPolicy: "ENGAGE" });
    addAlien(engine, EnemyType.Breacher, "b", 1, 0, {
      hp: 10_000,
      maxHp: 10_000,
    });
    expect(broken(engine)).toBe(true);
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
    addAlien(engine, EnemyType.Breacher, "b", 1, 0);

    expect(broken(engine)).toBe(true);
    const first = engine.getState().t;
    expect(windingUp(engine)).toBe(true);
    const next = alien(engine, "b").breach!;
    expect(next.doorId).toBe("far");
    expect(next.startedAt - first).toBeGreaterThanOrEqual(12_000 - 16);
  });

  it("opens an unlocked door like any alien while it is recovering", () => {
    const engine = arena(corridor([door("door", 3), door("far", 6)]));
    addSoldier(engine, "s", 9, 0);
    addAlien(engine, EnemyType.Breacher, "b", 1, 0);

    expect(until(engine, 30, () => cellOf(alien(engine, "b")).x >= 6)).toBe(true);
    expect(doorState(engine, "far")).not.toBe("Destroyed");
  });

  it("opens doors like other aliens when there is nobody it can get to", () => {
    const engine = arena(rows(12, [], [door("door", 5)]));
    addSoldier(engine, "s", 10, 2);
    addAlien(engine, EnemyType.Breacher, "b", 4, 0);

    expect(until(engine, 60, () => doorState(engine) === "Open")).toBe(true);
    expect(alien(engine, "b").breacher?.idle).toBe(true);
    expect(alien(engine, "b").breach).toBeUndefined();
  });

  it("gives up the windup when a soldier opens the door", () => {
    const engine = siege();
    expect(windingUp(engine)).toBe(true);
    moveSoldier(engine, "s", 5, 0);
    run(engine, 3);
    expect(alien(engine, "b").breach).toBeUndefined();
    expect(doorOf(engine).breach).toBeUndefined();
    expect(doorState(engine)).not.toBe("Destroyed");
  });

  it("leaves the door standing if it dies while winding up", () => {
    const engine = siege();
    expect(windingUp(engine)).toBe(true);
    engine.updateEnemy("b", { hp: 0 });
    run(engine, 4);
    expect(doorState(engine)).toBe("Closed");
    expect(doorOf(engine).breach).toBeUndefined();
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

  it("puts the windup on the door, for a player who sees it but not the alien", () => {
    const engine = siege();
    expect(windingUp(engine)).toBe(true);

    expect(engine.getState(true).enemies).toEqual([]);
    const { startedAt, completesAt } = alien(engine, "b").breach!;
    expect(doorOf(engine, "door", true).breach).toEqual({
      startedAt,
      completesAt,
    });

    run(engine, 2.2);
    expect(doorOf(engine, "door", true).breach).toBeUndefined();
  });

  it("keeps the windup off a door the player cannot see", () => {
    const engine = arena(corridor([door("door", 3), door("far", 6)]));
    addSoldier(engine, "s", 9, 0);
    addAlien(engine, EnemyType.Breacher, "b", 0, 0);
    expect(windingUp(engine)).toBe(true);

    expect(doorOf(engine, "door", true).breach).toBeUndefined();
    expect(doorOf(engine).breach).toBeDefined();
  });

  it("keeps the windup and the broken door through a resumed mission", () => {
    const engine = siege();
    expect(windingUp(engine)).toBe(true);
    run(engine, 1);
    const snapshot = structuredClone(engine.getState());
    expect(snapshot.map.doors![0].breach).toBeDefined();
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
    expect(doorOf(resumed).breach).toBeUndefined();
    expect(alien(resumed, "b").pos).toEqual(alien(engine, "b").pos);
    expect(alien(resumed, "b").breacher).toEqual(alien(engine, "b").breacher);
  });
});
