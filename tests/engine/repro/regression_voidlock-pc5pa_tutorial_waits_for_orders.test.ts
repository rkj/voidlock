/**
 * voidlock-pc5pa: after the tutorial fight the soldier walked on to the
 * objective alone, so the Move lesson was over before the player could act.
 *
 * From the moment the tutorial alien is seen, the soldier no longer explores by
 * itself: it fights, then stands until the player gives an order. It then never
 * finds the exit, so the exit is made known at the same moment, or the player
 * cannot order Extract: the menu offers it only once the exit is discovered.
 */
import { describe, it, expect } from "vitest";
import type { CoreEngine } from "@src/engine/CoreEngine";
import { CommandType, UnitState } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";
import { asLootId } from "@src/shared/types/ids";
import { isCellDiscovered } from "@src/shared/VisibilityUtils";
import {
  PROLOGUE_SOLDIER,
  startPrologue,
} from "@tests/helpers/PrologueFactory";

const ID = PROLOGUE_SOLDIER;
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

const soldierOf = (engine: CoreEngine) => engine.getState().units[0];
/** What the command menu asks before it offers Extract. */
const exitIsKnown = (engine: CoreEngine) => {
  const state = engine.getState();
  const exit = state.map.extraction!;
  return isCellDiscovered(state, exit.x, exit.y);
};
const cellOf = (engine: CoreEngine) => {
  const { pos } = soldierOf(engine);
  return { x: Math.floor(pos.x), y: Math.floor(pos.y) };
};

function until(engine: CoreEngine, done: () => boolean, seconds: number): void {
  const end = engine.getState().t + seconds * 1000;
  while (!done() && engine.getState().t < end) engine.update(16);
  expect(done()).toBe(true);
}

function run(engine: CoreEngine, seconds: number): void {
  const end = engine.getState().t + seconds * 1000;
  while (engine.getState().t < end) engine.update(16);
}

/**
 * The fight, with no order but the two of the engagement lesson: the alien
 * cannot die without them (voidlock-rfg9e). Neither one moves the soldier.
 */
function afterTheFight(seed: number): CoreEngine {
  const engine = startPrologue(seed);
  until(engine, () => !!soldierOf(engine).waitsForOrders, 30);
  for (const mode of ["IGNORE", "ENGAGE"] as const) {
    engine.applyCommand({
      type: CommandType.SET_ENGAGEMENT,
      unitIds: [ID],
      mode,
    });
  }
  until(engine, () => engine.getState().stats.aliensKilled > 0, 30);
  run(engine, 1);
  return engine;
}

function moveToObjective(engine: CoreEngine): void {
  const target = engine.getState().objectives[0].targetCell!;
  engine.applyCommand({
    type: CommandType.MOVE_TO,
    unitIds: [ID],
    target: cellCenter(target),
  });
  until(
    engine,
    () => cellOf(engine).x === target.x && cellOf(engine).y === target.y,
    30,
  );
}

describe("voidlock-pc5pa: the tutorial soldier waits for orders after contact", () => {
  it.each(SEEDS)(
    "seed %i: stands Idle after the fight, away from the objective",
    (seed) => {
      const engine = afterTheFight(seed);
      const stood = { ...soldierOf(engine).pos };
      expect(soldierOf(engine).state).toBe(UnitState.Idle);
      expect(soldierOf(engine).activeCommand).toBeUndefined();
      expect(cellOf(engine)).not.toEqual(
        engine.getState().objectives[0].targetCell,
      );

      run(engine, 60 - engine.getState().t / 1000);

      expect(engine.getState().status).toBe("Playing");
      expect(soldierOf(engine).state).toBe(UnitState.Idle);
      expect(soldierOf(engine).pos).toEqual(stood);
    },
  );

  it.each(SEEDS)("seed %i: Move, Pickup and Extract win", (seed) => {
    const engine = afterTheFight(seed);
    // Read now: the objective has no cell once the disk is picked up
    const disk = engine.getState().objectives[0].targetCell!;
    moveToObjective(engine);
    // The Move order over, the soldier stays where it was sent
    run(engine, 10);
    expect(soldierOf(engine).state).toBe(UnitState.Idle);
    expect(cellOf(engine)).toEqual(disk);

    engine.applyCommand({
      type: CommandType.PICKUP,
      unitIds: [ID],
      lootId: asLootId("obj-main"),
    });
    until(engine, () => soldierOf(engine).carriedObjectiveId === "obj-main", 30);
    // With the disk in hand and the exit known, it still waits to be told
    run(engine, 10);
    expect(soldierOf(engine).state).toBe(UnitState.Idle);
    expect(cellOf(engine)).toEqual(disk);
    expect(exitIsKnown(engine)).toBe(true);
    engine.applyCommand({ type: CommandType.EXTRACT, unitIds: [ID] });
    until(engine, () => engine.getState().status === "Won", 60);
  });

  it("knows the exit from the moment it sees the alien, not before", () => {
    const engine = startPrologue(1);
    expect(exitIsKnown(engine)).toBe(false);
    until(engine, () => !!soldierOf(engine).waitsForOrders, 30);
    expect(exitIsKnown(engine)).toBe(true);
  });

  it("explores again when the player orders it", () => {
    const engine = afterTheFight(1);
    const stood = { ...soldierOf(engine).pos };

    engine.applyCommand({ type: CommandType.EXPLORE, unitIds: [ID] });
    run(engine, 5);

    expect(soldierOf(engine).pos).not.toEqual(stood);
  });
});
