/**
 * A soldier under a quarter of their health uses a medkit from the squad's
 * supplies on their own (voidlock-sjzl8).
 */
import { describe, it, expect } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import type { MapDefinition, SquadSoldierConfig } from "@src/shared/types";
import { CellType, CommandType, EnemyType } from "@src/shared/types";
import { asEnemyId, asUnitId } from "@src/shared/types/ids";
import { createMockEnemy } from "@tests/helpers/MockFactory";

const map: MapDefinition = {
  width: 5,
  height: 5,
  cells: [],
  squadSpawn: { x: 2, y: 2 },
};
for (let y = 0; y < 5; y++) {
  for (let x = 0; x < 5; x++) {
    map.cells.push({ x, y, type: CellType.Floor });
  }
}

const soldier = (id: string, hp: number): SquadSoldierConfig => ({
  archetypeId: "assault",
  id,
  hp,
  maxHp: 100,
});

function start(soldiers: SquadSoldierConfig[], medkits = 1) {
  return new CoreEngine({
    map,
    seed: 1,
    squadConfig: { soldiers, inventory: { medkit: medkits } },
    agentControlEnabled: true,
    debugOverlayEnabled: false,
  });
}

function run(engine: CoreEngine, ms: number) {
  for (let t = 0; t < ms; t += 100) engine.update(100);
  const state = engine.getState();
  return {
    hp: (id: string) => state.units.find((u) => u.id === id)!.hp,
    medkits: state.squadInventory.medkit,
  };
}

const order = (engine: CoreEngine, id: string, type: CommandType, rest = {}) =>
  engine.applyCommand({ type, unitIds: [asUnitId(id)], ...rest } as never);

describe("voidlock-sjzl8: medkit use", () => {
  it("heals a badly hurt soldier who is acting on their own", () => {
    const end = run(start([soldier("a", 20)]), 6000);

    expect(end.hp("a")).toBe(70);
    expect(end.medkits).toBe(0);
  });

  it("heals a badly hurt soldier who was told to hold", () => {
    const engine = start([soldier("a", 20)]);
    order(engine, "a", CommandType.STOP);

    expect(run(engine, 6000).hp("a")).toBe(70);
  });

  it("leaves a soldier who is above a quarter of their health", () => {
    const end = run(start([soldier("a", 25)]), 6000);

    expect(end.hp("a")).toBe(25);
    expect(end.medkits).toBe(1);
  });

  it("does not stop a soldier on a player's order to walk", () => {
    const engine = start([soldier("a", 20)]);
    order(engine, "a", CommandType.MOVE_TO, { target: { x: 4.5, y: 4.5 } });

    expect(run(engine, 100).medkits).toBe(1);
    expect(engine.getState().units[0].channeling).toBeUndefined();
  });

  it("sends only one soldier to the only medkit", () => {
    const engine = start([soldier("a", 20), soldier("b", 20)]);
    run(engine, 100);

    const healing = engine.getState().units.filter((u) => u.channeling);
    expect(healing).toHaveLength(1);
  });

  it("waits while an alien is at arm's length", () => {
    const engine = start([soldier("a", 20)]);
    const state = (engine as unknown as { state: { enemies: unknown[] } }).state;
    state.enemies.push(
      createMockEnemy({
        id: asEnemyId("mite"),
        type: EnemyType.SwarmMelee,
        pos: { x: 2.5, y: 2.5 },
        hp: 100000,
        maxHp: 100000,
        damage: 0,
      }),
    );

    expect(run(engine, 1000).medkits).toBe(1);
    expect(
      engine.getState().units[0].channeling,
    ).toBeUndefined();
  });
});
