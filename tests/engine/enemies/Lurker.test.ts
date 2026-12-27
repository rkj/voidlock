import { describe, it, expect } from "vitest";
import { EnemyType } from "@src/shared/types";
import {
  addAlien,
  addSoldier,
  alien,
  arena,
  cellOf,
  corridorWithDoor,
  floor,
  moveSoldier,
  run,
  soldier,
} from "./arena";

const LURKER = EnemyType.Lurker;

/** Soldiers left of the door at 5, the Lurker to the right of it. */
function ambushAtDoor() {
  const engine = arena(corridorWithDoor(12, 5));
  addSoldier(engine, "u1", 0, 0);
  addAlien(engine, LURKER, "l1", 8, 0);
  return engine;
}

const doorState = (engine: ReturnType<typeof arena>) =>
  engine.getState().map.doors?.[0].state;

/** Open ground, with the Lurker already waiting in the corner at 15,0. */
function ambushInCorner() {
  const engine = arena(floor(16, 16));
  addSoldier(engine, "u1", 0, 15);
  addAlien(engine, LURKER, "l1", 15, 0, {
    ambush: { phase: "Waiting", cell: { x: 15, y: 0 }, since: 0 },
  });
  return engine;
}

describe("Lurker", () => {
  it("waits one cell back from a shut door without opening it", () => {
    const engine = ambushAtDoor();
    run(engine, 5);
    expect(alien(engine, "l1").ambush?.phase).toBe("Waiting");
    expect(cellOf(alien(engine, "l1"))).toEqual({ x: 6, y: 0 });
    expect(doorState(engine)).toBe("Closed");
  });

  it("does not open a door it happens to wait against", () => {
    const engine = arena(corridorWithDoor(12, 5));
    addSoldier(engine, "u1", 0, 0);
    addAlien(engine, LURKER, "l1", 5, 0, {
      ambush: { phase: "Waiting", cell: { x: 5, y: 0 }, since: 0 },
    });
    run(engine, 3);
    expect(doorState(engine)).toBe("Closed");
  });

  it("moves to another cell after eight seconds", () => {
    const engine = ambushAtDoor();
    run(engine, 5);
    const first = alien(engine, "l1").ambush;
    run(engine, 9);
    expect(alien(engine, "l1").ambush?.cell).not.toEqual(first?.cell);
  });

  it("springs on a soldier who opens the door", () => {
    const engine = ambushAtDoor();
    run(engine, 4);
    // A soldier it closes with fires back, holding fire or not
    engine.updateEnemy("l1", { hp: 10_000 });
    moveSoldier(engine, "u1", 4, 0);
    run(engine, 4);
    expect(alien(engine, "l1").ambush).toMatchObject({
      phase: "Pursuing",
      targetId: "u1",
    });
    expect(soldier(engine, "u1").hp).toBeLessThan(10_000);
  });

  it("lets a soldier in sight but farther than four cells pass", () => {
    const engine = ambushInCorner();
    moveSoldier(engine, "u1", 10, 0);
    run(engine, 3);
    expect(alien(engine, "l1").ambush?.phase).toBe("Waiting");
  });

  it("keeps after its target for two seconds even if it gets away", () => {
    const engine = ambushInCorner();
    moveSoldier(engine, "u1", 12, 0);
    run(engine, 0.2);
    moveSoldier(engine, "u1", 0, 15);
    run(engine, 1);
    expect(alien(engine, "l1").ambush?.phase).toBe("Pursuing");
  });

  it("returns to its ambush cell when the target escapes beyond seven", () => {
    const engine = ambushInCorner();
    moveSoldier(engine, "u1", 12, 0);
    run(engine, 1);
    moveSoldier(engine, "u1", 0, 15);
    run(engine, 1.5);
    expect(alien(engine, "l1").ambush).toMatchObject({
      phase: "Returning",
      cell: { x: 15, y: 0 },
    });
    run(engine, 5);
    expect(alien(engine, "l1").ambush?.phase).toBe("Waiting");
    expect(cellOf(alien(engine, "l1"))).toEqual({ x: 15, y: 0 });
  });

  it("returns after two seconds without sight of the target", () => {
    const engine = arena(corridorWithDoor(14, 5));
    addSoldier(engine, "u1", 7, 0);
    addAlien(engine, LURKER, "l1", 10, 0);
    run(engine, 0.3);
    expect(alien(engine, "l1").ambush?.phase).toBe("Pursuing");
    // Behind the shut door: still within seven cells, but out of sight
    moveSoldier(engine, "u1", 3, 0);
    run(engine, 0.5);
    expect(alien(engine, "l1").ambush?.phase).toBe("Pursuing");
    run(engine, 2);
    expect(alien(engine, "l1").ambush?.phase).not.toBe("Pursuing");
  });

  it("gives each waiting Lurker a cell of its own", () => {
    const engine = arena(floor(8, 8));
    addSoldier(engine, "u1", 0, 0, { isDeployed: false });
    addAlien(engine, LURKER, "l1", 4, 4);
    addAlien(engine, LURKER, "l2", 4, 4);
    run(engine, 0.2);
    expect(alien(engine, "l1").ambush?.cell).not.toEqual(
      alien(engine, "l2").ambush?.cell,
    );
  });

  it("behaves the same way for the same seed, from state alone", () => {
    const states = [0, 1].map(() => {
      const engine = ambushAtDoor();
      run(engine, 14);
      return alien(engine, "l1");
    });
    expect(states[0]).toEqual(states[1]);
    expect(structuredClone(states[0]).ambush).toBeDefined();
  });
});
