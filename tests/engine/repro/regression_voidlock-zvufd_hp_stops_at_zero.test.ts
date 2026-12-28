import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";
import { ItemEffectService } from "@src/engine/managers/ItemEffectService";
import { CommandType, MissionType, UnitState } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";
import { asItemId } from "@src/shared/types/ids";

// Damage past the last point of health left units and enemies on negative HP.

/** A soldier and an alien on one strip, by default both a hit from death. */
function setup(alienAt: number, soldierHp = 1, alienHp = 1) {
  const engine = makeEngine({
    map: makeFloorMap(6, 1, { spawnPoints: [], objectives: [] }),
    missionType: MissionType.Default,
  });
  engine.clearUnits();
  engine.clearEnemies();
  engine.addUnit(createMockUnit({ pos: { x: 0.5, y: 0.5 }, hp: soldierHp }));
  engine.addEnemy(
    createMockEnemy({
      pos: { x: alienAt + 0.5, y: 0.5 },
      hp: alienHp,
      damage: 80,
      accuracy: 100,
      attackRange: 6,
      speed: 0,
    }),
  );
  return engine;
}

type State = ReturnType<ReturnType<typeof setup>["getState"]>;
const hps = (state: State) => [state.units[0].hp, state.enemies[0]?.hp ?? 0];

describe("voidlock-zvufd: HP stops at zero", () => {
  it("when a shot kills a soldier", () => {
    const engine = setup(3, 1, 100_000);

    for (let i = 0; i < 300; i++) engine.update(16);

    expect(engine.getState().units[0].state).toBe(UnitState.Dead);
    expect(engine.getState().units[0].hp).toBe(0);
  });

  it("when a shot kills an alien", () => {
    const engine = setup(3, 100_000);
    const [alien] = engine.getRawState().enemies;

    for (let i = 0; i < 300; i++) engine.update(16);

    expect(engine.getState().enemies.some((e) => e.hp > 0)).toBe(false);
    expect(alien.hp).toBe(0);
  });

  it("when a mine kills", () => {
    // The alien must outlast the soldier's own shot to set the mine off
    const engine = setup(0, 1, 50);
    const state = engine.getRawState();
    state.mines.push({
      id: "mine",
      pos: { x: 0, y: 0 },
      damage: 100,
      radius: 1,
      ownerId: "s1",
    });
    const [alien] = state.enemies;

    engine.update(16);

    // The dead alien has left the list by the end of the tick
    expect(alien.hp).toBe(0);
    expect(engine.getState().units[0].hp).toBe(0);
  });

  it("when a grenade kills", () => {
    const state = setup(0).getRawState();

    new ItemEffectService().handleUseItem(state, {
      type: CommandType.USE_ITEM,
      unitIds: [state.units[0].id],
      itemId: asItemId("frag_grenade"),
      target: cellCenter({ x: 0, y: 0 }),
    });

    expect(hps(state)).toEqual([0, 0]);
  });
});
