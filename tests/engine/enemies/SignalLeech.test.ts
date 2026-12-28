import { describe, it, expect } from "vitest";
import { addAlien, addSoldier, alien, arena, floor, run, soldier } from "./arena";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import type { CoreEngine } from "@src/engine/CoreEngine";
import { carriesSentry } from "@src/engine/sentries";
import { CommandType, EnemyType, EngineMode } from "@src/shared/types";
import type { MapDefinition, Turret } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";
import { asItemId, asUnitId } from "@src/shared/types/ids";
import { MathUtils } from "@src/shared/utils/MathUtils";

/** A sentry that cannot hurt anything, so that only the Leech acts. */
function addSentry(engine: CoreEngine, id: string, x: number, y: number) {
  const turret: Turret = {
    id,
    pos: { x: x + 0.5, y: y + 0.5 },
    hp: 140,
    maxHp: 140,
    damage: 0,
    fireRate: 500,
    accuracy: 60,
    attackRange: 6,
    ownerId: "squad",
  };
  const state = engine.getRawState();
  state.turrets = [...state.turrets, turret];
}

/** An open floor with a soldier in the far corner, out of the Leech's sight. */
function field(map: MapDefinition = floor(30, 30), seed = 7) {
  const engine = arena(map, seed);
  addSoldier(engine, "far", 28, 28, { aiEnabled: false });
  return engine;
}

const leech = (engine: CoreEngine, x: number, y: number) =>
  addAlien(engine, EnemyType.SignalLeech, "l", x, y, {
    hp: 10_000,
    maxHp: 10_000,
  });

const sentry = (engine: CoreEngine, id = "t") =>
  engine.getState().turrets.find((t) => t.id === id);

const target = (engine: CoreEngine) => alien(engine, "l").leech?.turretId;

/** Runs a tick at a time and returns the times the sentry was shot at. */
function shotsAt(engine: CoreEngine, seconds: number, id = "t") {
  const times: number[] = [];
  for (let i = 0; i < Math.round((seconds * 1000) / 16); i++) {
    engine.update(16);
    for (const event of engine.getState().attackEvents ?? []) {
      if (event.targetId === id) times.push(event.time);
    }
  }
  return times;
}

describe("Signal Leech", () => {
  it("goes to a sentry it can see and breaks it in four hits", () => {
    const engine = field();
    addSentry(engine, "t", 11, 5);
    leech(engine, 5, 5);

    let worst = 140;
    for (let i = 0; i < 1200 && sentry(engine); i++) {
      engine.update(16);
      worst = Math.min(worst, sentry(engine)?.hp ?? worst);
    }
    expect(sentry(engine)).toBeUndefined();
    // The last of the four hits removes it
    expect(worst).toBe(35);
    expect(MathUtils.getDistance(alien(engine, "l").pos, { x: 11.5, y: 5.5 }))
      .toBeLessThanOrEqual(2.5);
  });

  it("takes 35 off a sentry with each hit and shows which it is on", () => {
    const engine = field();
    addSentry(engine, "t", 7, 5);
    leech(engine, 5, 5);

    for (let i = 0; i < 600 && sentry(engine)!.hp === 140; i++) engine.update(16);
    expect(sentry(engine)!.hp).toBe(105);
    expect(sentry(engine)!.maxHp).toBe(140);
    expect(target(engine)).toBe("t");
  });

  it("prefers a sentry to a soldier it can also see", () => {
    const engine = arena(floor(30, 30));
    addSoldier(engine, "s", 5, 8, { aiEnabled: false });
    addSentry(engine, "t", 11, 5);
    leech(engine, 5, 5);

    expect(shotsAt(engine, 6).length).toBeGreaterThan(0);
    expect(target(engine) ?? "destroyed").not.toBe("s");
  });

  it("shoots the soldier who walks into its cell instead of the sentry", () => {
    const engine = field();
    addSentry(engine, "t", 7, 5);
    leech(engine, 5, 5);
    expect(shotsAt(engine, 0.5).length).toBeGreaterThan(0);

    addSoldier(engine, "near", 5, 5, { aiEnabled: false });
    const hp = sentry(engine)!.hp;
    run(engine, 3);
    expect(sentry(engine)!.hp).toBe(hp);
    expect(soldier(engine, "near").hp).toBeLessThan(10_000);
  });

  it("ignores a sentry more than seven tiles away", () => {
    const engine = field();
    addSentry(engine, "t", 13, 5);
    addAlien(engine, EnemyType.SignalLeech, "l", 5, 5, { speed: 0 });
    run(engine, 5);
    expect(target(engine)).toBeUndefined();
    expect(sentry(engine)!.hp).toBe(140);
  });

  it("ignores a sentry it cannot see", () => {
    const map = makeFloorMap(30, 30, {
      spawnPoints: [],
      walls: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((y) => ({
        p1: { x: 7, y },
        p2: { x: 7, y: y + 1 },
      })),
    });
    const engine = field(map);
    addSentry(engine, "t", 9, 5);
    addAlien(engine, EnemyType.SignalLeech, "l", 5, 5, { speed: 0 });
    run(engine, 3);
    expect(target(engine)).toBeUndefined();
  });

  it("skirmishes with the nearest soldier from two tiles off", () => {
    const engine = arena(floor(30, 30));
    addSoldier(engine, "s", 11, 5, { aiEnabled: false });
    leech(engine, 5, 5);
    run(engine, 12);

    const gap = MathUtils.getDistance(
      alien(engine, "l").pos,
      soldier(engine, "s").pos,
    );
    expect(gap).toBeGreaterThan(1.2);
    expect(gap).toBeLessThanOrEqual(2.5);
    expect(soldier(engine, "s").hp).toBeLessThan(10_000);
  });

  it("gives up after three seconds of getting no closer, for six", () => {
    const engine = field();
    addSentry(engine, "t", 10, 5);
    addAlien(engine, EnemyType.SignalLeech, "l", 5, 5, { speed: 0 });
    run(engine, 2.5);
    expect(target(engine)).toBe("t");
    run(engine, 1);
    expect(target(engine)).toBeUndefined();
    run(engine, 5);
    expect(target(engine)).toBeUndefined();
    run(engine, 1.5);
    expect(target(engine)).toBe("t");
  });

  it("gives up on a sentry it has not seen for three seconds", () => {
    const engine = field();
    addSentry(engine, "t", 11, 5);
    leech(engine, 5, 5);
    run(engine, 0.2);
    expect(target(engine)).toBe("t");

    engine.getRawState().turrets[0].pos = { x: 25.5, y: 2.5 };
    // Farther than it can see a sentry from
    run(engine, 3.5);
    expect(target(engine)).toBeUndefined();
  });

  it("is the only alien that attacks sentries", () => {
    for (const type of [
      EnemyType.SwarmMelee,
      EnemyType.SpitterAcid,
      EnemyType.Breacher,
    ]) {
      const engine = field();
      addSentry(engine, "t", 6, 5);
      addAlien(engine, type, "a", 5, 5);
      run(engine, 8);
      expect(sentry(engine)!.hp).toBe(140);
    }
  });

  it("removes a destroyed sentry without handing it back", () => {
    const engine = field();
    addSoldier(engine, "hands", 7, 5);
    engine.getRawState().squadInventory = { sentry_mk1: 1 };
    engine.applyCommand({
      type: CommandType.USE_ITEM,
      unitIds: [asUnitId("hands")],
      itemId: asItemId("sentry_mk1"),
      target: cellCenter({ x: 7, y: 5 }),
    });
    run(engine, 5);
    engine.setUnits(
      engine.getRawState().units.filter((u) => u.id !== "hands"),
    );
    const placed = engine.getState().turrets[0];
    expect(placed.hp).toBe(140);
    expect(placed.maxHp).toBe(140);

    // Silenced, so that it cannot shoot its attacker first
    engine.getRawState().turrets[0].damage = 0;
    leech(engine, 5, 5);
    run(engine, 8);
    expect(engine.getState().turrets).toEqual([]);
    expect(engine.getState().squadInventory.sentry_mk1).toBe(0);
  });

  it("picks between equally near sentries with the engine PRNG", () => {
    const picked = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const engine = field(floor(30, 30), seed * 521);
      addSentry(engine, "left", 5, 10);
      addSentry(engine, "right", 15, 10);
      addAlien(engine, EnemyType.SignalLeech, "l", 10, 10);
      engine.update(16);
      picked.add(target(engine)!);
    }
    expect([...picked].sort()).toEqual(["left", "right"]);
  });

  it("keeps its sentry and the damage done through a resumed mission", () => {
    const engine = field();
    addSentry(engine, "t", 9, 5);
    leech(engine, 5, 5);
    for (let i = 0; i < 600 && sentry(engine)!.hp === 140; i++) engine.update(16);
    const snapshot = structuredClone(engine.getState());
    run(engine, 1);

    const resumed = makeEngine({
      map: floor(30, 30),
      seed: 7,
      agentControlEnabled: false,
      mode: EngineMode.Simulation,
      initialSnapshots: [snapshot],
      targetTick: engine.getState().t,
    });

    expect(resumed.getState().t).toBe(engine.getState().t);
    expect(sentry(resumed)).toEqual(sentry(engine));
    expect(alien(resumed, "l")).toEqual(alien(engine, "l"));
  });

  it("is only sent against a squad that carries a sentry", () => {
    expect(carriesSentry({ medkit: 2, sentry_mk2: 1 })).toBe(true);
    expect(carriesSentry({ autocannon: 1 })).toBe(true);
    expect(carriesSentry({ medkit: 2, mine: 1, sentry_mk1: 0 })).toBe(false);
  });
});
