/**
 * voidlock-2vv9u: the tutorial enemy stood in open sight of the start and died
 * on the first tick, so the player saw no fight and no reason for any step.
 *
 * The prologue must play as docs/spec/tutorial.md section 2 describes: the
 * soldier moves, a door opens, the fight starts, Ignore holds fire, Engage
 * ends it, and the mission can then be won.
 */
import { describe, it, expect } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory } from "@src/engine/map/MapFactory";
import { SoldierFactory } from "@src/engine/campaign/SoldierFactory";
import { MapSchemaValidator } from "@src/shared/validation/MapSchemaValidator";
import {
  CommandType,
  EnemyType,
  EngineMode,
  MapGeneratorType,
  MissionType,
  UnitState,
} from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";
import { asLootId, asUnitId } from "@src/shared/types/ids";
import { WeaponLibrary } from "@src/content/libraries";
import prologueMap from "@src/content/maps/prologue.json";

const ID = asUnitId("soldier_0");
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

/** The prologue with the settings the client sends. */
function start(seed: number): CoreEngine {
  const data = MapSchemaValidator.validate(prologueMap).data!;
  const map = new MapFactory({
    seed,
    width: data.width,
    height: data.height,
    type: MapGeneratorType.Static,
    spawnPointCount: 1,
    bonusLootCount: 0,
  }).load(data);
  const soldier = SoldierFactory.createSoldier("assault", [], {
    id: ID,
    name: "Rook",
  });
  return new CoreEngine({
    map,
    seed,
    squadConfig: {
      soldiers: [
        {
          id: soldier.id,
          name: soldier.name,
          archetypeId: soldier.archetypeId,
          hp: soldier.hp,
          maxHp: soldier.maxHp,
          soldierAim: soldier.soldierAim,
          ...soldier.equipment,
        },
      ],
      inventory: { medkit: 1, frag_grenade: 2 },
    },
    missionType: MissionType.Prologue,
    agentControlEnabled: true,
    debugOverlayEnabled: false,
    missionDepth: 0,
    campaignNodeId: "node-0-0",
    skipDeployment: true,
    mode: EngineMode.Simulation,
  });
}

const soldierOf = (engine: CoreEngine) => engine.getState().units[0];
const alienOf = (engine: CoreEngine) =>
  engine.getState().enemies.find((e) => e.type === EnemyType.Tutorial);
const killed = (engine: CoreEngine) => engine.getState().stats.aliensKilled;

/** Runs until `done`, and returns the time it took place. */
function until(
  engine: CoreEngine,
  done: () => boolean,
  seconds: number,
): number {
  const end = engine.getState().t + seconds * 1000;
  while (!done() && engine.getState().t < end) engine.update(16);
  expect(done()).toBe(true);
  return engine.getState().t;
}

function run(engine: CoreEngine, seconds: number): void {
  const end = engine.getState().t + seconds * 1000;
  while (engine.getState().t < end) engine.update(16);
}

const hurt = (engine: CoreEngine) => {
  const alien = alienOf(engine);
  return !!alien && alien.hp < alien.maxHp;
};

const sharesCell = (engine: CoreEngine) => {
  const alien = alienOf(engine);
  const soldier = soldierOf(engine);
  return (
    !!alien &&
    Math.floor(alien.pos.x) === Math.floor(soldier.pos.x) &&
    Math.floor(alien.pos.y) === Math.floor(soldier.pos.y)
  );
};

/** Ignore and Engage, then the rest of the tutorial's commands. */
function ignoreEngageAndFinish(engine: CoreEngine): void {
  engine.applyCommand({
    type: CommandType.SET_ENGAGEMENT,
    unitIds: [ID],
    mode: "IGNORE",
  });
  const hp = alienOf(engine)!.hp;
  run(engine, 5);
  expect(alienOf(engine)?.hp).toBe(hp);

  engine.applyCommand({
    type: CommandType.SET_ENGAGEMENT,
    unitIds: [ID],
    mode: "ENGAGE",
  });
  until(engine, () => killed(engine) > 0, 30);

  const target = engine.getState().objectives[0].targetCell!;
  engine.applyCommand({
    type: CommandType.MOVE_TO,
    unitIds: [ID],
    target: cellCenter(target),
  });
  until(
    engine,
    () =>
      Math.floor(soldierOf(engine).pos.x) === target.x &&
      Math.floor(soldierOf(engine).pos.y) === target.y,
    30,
  );
  engine.applyCommand({
    type: CommandType.PICKUP,
    unitIds: [ID],
    lootId: asLootId("obj-main"),
  });
  until(engine, () => soldierOf(engine).carriedObjectiveId === "obj-main", 30);
  engine.applyCommand({ type: CommandType.EXTRACT, unitIds: [ID] });
  until(engine, () => engine.getState().status === "Won", 60);
  expect(engine.getState().stats.prologueRescues ?? 0).toBe(0);
}

describe("voidlock-2vv9u: the tutorial fight can be seen and taught", () => {
  it("takes at least four rifle hits to kill and keeps its weak attack", () => {
    const alien = alienOf(start(1))!;
    expect(alien.maxHp).toBeGreaterThan(3 * WeaponLibrary.pulse_rifle.damage);
    expect(alien.damage).toBe(5);
    expect(alien.accuracy).toBe(30);
  });

  it.each(SEEDS)(
    "seed %i: move, door, fight, Ignore, Engage and extraction",
    (seed) => {
      const engine = start(seed);
      const from = { ...soldierOf(engine).pos };
      const post = { ...alienOf(engine)!.pos };
      const doorOpen = () =>
        (engine.getState().map.doors ?? []).some((d) => d.state === "Open");
      const seen = () => engine.getState(true).enemies.length > 0;

      const moved = until(
        engine,
        () => {
          const { pos } = soldierOf(engine);
          return Math.hypot(pos.x - from.x, pos.y - from.y) >= 2;
        },
        30,
      );
      // Nothing has happened yet: no door, no alien in sight, none gone astray
      expect(doorOpen()).toBe(false);
      expect(seen()).toBe(false);
      expect(alienOf(engine)!.pos).toEqual(post);

      const opened = until(engine, doorOpen, 30);
      expect(hurt(engine)).toBe(false);
      const damaged = until(engine, () => hurt(engine), 30);

      expect(opened).toBeGreaterThan(moved);
      expect(damaged).toBeGreaterThan(opened);
      expect(killed(engine)).toBe(0);
      // The fight starts before the soldier gets to the objective
      expect(soldierOf(engine).state).not.toBe(UnitState.Channeling);
      expect(soldierOf(engine).pos.y).toBeGreaterThan(3);

      ignoreEngageAndFinish(engine);
    },
  );

  it.each(SEEDS)(
    "seed %i: Ignore holds even with the alien in the soldier's cell",
    (seed) => {
      const engine = start(seed);
      until(engine, () => sharesCell(engine), 30);
      expect(killed(engine)).toBe(0);

      ignoreEngageAndFinish(engine);
    },
  );

  it.each(SEEDS)(
    "seed %i: a held Ignore ends in the scripted rescue, not a dead alien",
    (seed) => {
      const engine = start(seed);
      until(engine, () => hurt(engine), 30);
      engine.applyCommand({
        type: CommandType.SET_ENGAGEMENT,
        unitIds: [ID],
        mode: "IGNORE",
      });
      const hp = alienOf(engine)!.hp;

      until(
        engine,
        () => (engine.getState().stats.prologueRescues ?? 0) > 0,
        300,
      );

      expect(alienOf(engine)?.hp).toBe(hp);
      expect(soldierOf(engine).hp).toBeGreaterThan(0);
      expect(engine.getState().status).toBe("Playing");
      engine.applyCommand({
        type: CommandType.SET_ENGAGEMENT,
        unitIds: [ID],
        mode: "ENGAGE",
      });
      until(engine, () => killed(engine) > 0, 30);
    },
  );

  it.each(SEEDS)(
    "seed %i: a player who never acts sees the alien die and lives",
    (seed) => {
      const engine = start(seed);
      const died = until(engine, () => killed(engine) > 0, 60);
      // Long enough to watch: rifle and knife take seconds to get through
      expect(died).toBeGreaterThan(5000);
      run(engine, 60);
      expect(engine.getState().status).toBe("Playing");
      expect(soldierOf(engine).hp).toBeGreaterThan(0);
      expect(engine.getState().stats.prologueRescues ?? 0).toBe(0);
    },
  );
});
