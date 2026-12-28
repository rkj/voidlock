/**
 * The engine records what killed a soldier and when, and the mission report
 * can carry both.
 */
import { asWorldPos } from "@src/shared/types/geometry";
import { asEnemyId, asItemId } from "@src/shared/types/ids";
import { describe, expect, it } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory } from "@src/engine/map/MapFactory";
import { CombatManager } from "@src/engine/managers/CombatManager";
import { StatsManager } from "@src/engine/managers/StatsManager";
import type { LineOfSight } from "@src/engine/LineOfSight";
import { PRNG } from "@src/shared/PRNG";
import { MissionReportSchema } from "@src/shared/schemas/campaign";
import { CommandType, EnemyType, MapGeneratorType, UnitState } from "@src/shared/types";
import {
  createMockEnemy,
  createMockGameState,
  createMockUnit,
} from "@tests/helpers/MockFactory";

const los = { hasLineOfFire: () => true } as unknown as LineOfSight;

describe("voidlock-1nb7r: cause of death", () => {
  it("names the alien whose shot killed, and keeps the first cause", () => {
    const unit = createMockUnit({ pos: { x: 1.5, y: 1.5 }, hp: 1 });
    const state = createMockGameState({ t: 83000, units: [unit] });
    const combat = new CombatManager(los, new StatsManager());
    const shooter = (type: EnemyType) => {
      const enemy = createMockEnemy({
        id: asEnemyId(type),
        type,
        pos: { x: 2.5, y: 1.5 },
      });
      state.enemies.push(enemy);
      return enemy;
    };
    const shoot = (type: EnemyType) =>
      combat.handleAttack({
        attacker: shooter(type),
        target: unit,
        stats: { damage: 10, fireRate: 500, accuracy: 10000, attackRange: 1 },
        state,
        prng: new PRNG(1),
      });

    shoot(EnemyType.SpitterAcid);
    shoot(EnemyType.SwarmMelee);

    expect([unit.killedBy, unit.diedAt]).toEqual([EnemyType.SpitterAcid, 83000]);
  });

  it.each(["grenade", "mine"] as const)("names a %s", (cause) => {
    const engine = new CoreEngine({
      map: MapFactory.generate({ width: 6, height: 6, type: MapGeneratorType.DenseShip, seed: 3 }),
      seed: 3,
      squadConfig: {
        soldiers: [{ archetypeId: "assault" }, { archetypeId: "medic", hp: 1, maxHp: 80 }],
        inventory: { frag_grenade: 1 },
      },
      agentControlEnabled: false,
    });
    engine.applyCommand({ type: CommandType.START_MISSION });
    engine.update(160);
    const [thrower, victim] = engine.getRawState().units;
    victim.pos = { ...thrower.pos };

    if (cause === "grenade") {
      engine.applyCommand({
        type: CommandType.USE_ITEM,
        unitIds: [thrower.id],
        itemId: asItemId("frag_grenade"),
        target: asWorldPos({ x: Math.floor(victim.pos.x), y: Math.floor(victim.pos.y) }),
      });
    } else {
      const state = engine.getRawState();
      state.mines.push({ id: "m1", pos: { ...victim.pos }, damage: 500, radius: 1, ownerId: thrower.id });
      state.enemies.push(createMockEnemy({ pos: { ...victim.pos }, hp: 1000, maxHp: 1000, damage: 0 }));
    }
    while (engine.getRawState().t < 8000 && engine.getRawState().units[1].state !== UnitState.Dead) {
      engine.update(16);
    }

    const dead = engine.getRawState().units[1];
    expect([dead.state, dead.killedBy]).toEqual([UnitState.Dead, cause]);
    expect(dead.diedAt).toBeGreaterThan(0);
    expect(engine.getState().units[1].killedBy).toBe(cause);
  });

  it("travels in the report, and reports saved without it still load", () => {
    const result = { soldierId: "s", xpBefore: 0, xpGained: 0, kills: 0, promoted: false, status: "Dead" };
    const report = (soldier: object) => ({
      nodeId: "n", seed: 1, result: "Lost", aliensKilled: 0, scrapGained: 0,
      intelGained: 0, timeSpent: 0, soldierResults: [soldier],
    });

    const named = MissionReportSchema.parse(report({ ...result, killedBy: "mine", diedAt: 61000 }));
    expect(named.soldierResults[0]).toMatchObject({ killedBy: "mine", diedAt: 61000 });
    expect(MissionReportSchema.parse(report(result)).soldierResults[0].killedBy).toBeUndefined();
  });
});
