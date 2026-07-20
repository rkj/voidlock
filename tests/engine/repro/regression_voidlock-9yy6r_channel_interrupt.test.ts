import { describe, it, expect, vi } from "vitest";
import { CombatManager } from "@src/engine/managers/CombatManager";
import { StatsManager } from "@src/engine/managers/StatsManager";
import type { LineOfSight } from "@src/engine/LineOfSight";
import { PRNG } from "@src/shared/PRNG";
import { CommandType, UnitState, EnemyType } from "@src/shared/types";
import { asWorldPos } from "@src/shared/types/geometry";
import { asEnemyId } from "@src/shared/types/ids";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockUnit, createMockEnemy, createMockGameState } from "@tests/helpers/MockFactory";

// voidlock-9yy6r: a channeling unit (pickup/collect/extract) was completely
// defenseless — it kept channeling while adjacent enemies chewed it from
// full HP to death ("extract camping"). Two-part fix:
//  1. taking a hit interrupts non-combat channeling, and
//  2. the AI refuses to START a non-explicit channel with a live enemy in
//     threat range, so it fights instead of re-channeling into the grinder.
describe("Regression voidlock-9yy6r: channeling under attack", () => {
  describe("damage interrupts channeling (CombatManager)", () => {
    const los = { hasLineOfFire: vi.fn().mockReturnValue(true) } as unknown as LineOfSight;
    const combat = new CombatManager(los, new StatsManager());

    function landHit(channelAction: "Pickup" | "Collect" | "Extract" | "UseItem") {
      const unit = createMockUnit({
        state: UnitState.Channeling,
        channeling: { action: channelAction, remaining: 2000, totalDuration: 2000 },
        pos: { x: 1.5, y: 1.5 },
      });
      const enemy = createMockEnemy({ pos: { x: 2.5, y: 1.5 }, accuracy: 10000 });
      const state = createMockGameState({ t: 1000, units: [unit], enemies: [enemy] });
      // PRNG(1) first roll is below the capped max hit chance, so the
      // 10000-accuracy shot always lands.
      combat.handleAttack({
        attacker: enemy,
        target: unit,
        stats: {
          damage: enemy.damage,
          fireRate: enemy.fireRate,
          accuracy: enemy.accuracy,
          attackRange: enemy.attackRange,
        },
        state,
        prng: new PRNG(1),
      });
      return unit;
    }

    it.each(["Pickup", "Collect"] as const)(
      "a hit breaks an in-progress %s channel",
      (action) => {
        const unit = landHit(action);
        expect(unit.hp).toBeLessThan(100);
        expect(unit.channeling).toBeUndefined();
        expect(unit.state).toBe(UnitState.Idle);
      },
    );

    it("a hit does NOT break item use (healing under fire stays possible)", () => {
      const unit = landHit("UseItem");
      expect(unit.hp).toBeLessThan(100);
      expect(unit.channeling).toBeDefined();
      expect(unit.state).toBe(UnitState.Channeling);
    });

    it("a hit does NOT break extraction (escaping under fire stays possible)", () => {
      // voidlock-5j5ys: interrupting extraction stranded whole squads at
      // wave-camped extraction points — completing the channel is the
      // escape.
      const unit = landHit("Extract");
      expect(unit.hp).toBeLessThan(100);
      expect(unit.channeling).toBeDefined();
      expect(unit.state).toBe(UnitState.Channeling);
    });
  });

  describe("channel-start threat gate (engine)", () => {
    function makeEngineWithObjective() {
      return makeEngine({
        map: makeFloorMap(10, 10, {
          spawnPoints: [],
          extraction: undefined,
          objectives: [{ id: "disk-1", kind: "Recover", targetCell: { x: 3, y: 0 } }],
        }),
        squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
      });
    }

    it("the AI does not start a channel with a live enemy in threat range", () => {
      const engine = makeEngineWithObjective();
      const unit = () => engine.getState().units[0];

      // Park a live enemy adjacent to the objective cell. IGNORE-policy
      // isolation from the fight keeps the scenario focused on channeling.
      engine.addEnemy(
        createMockEnemy({
          id: asEnemyId("camper-1"),
          pos: { x: 3.5, y: 1.5 },
          type: EnemyType.XenoMite,
          state: UnitState.Idle,
          speed: 0,
          damage: 0,
          // Effectively unkillable so the threat persists for the whole run
          // (the unit will shoot it while the gate holds the channel).
          hp: 999999,
          maxHp: 999999,
        }),
      );

      engine.applyCommand({
        type: CommandType.MOVE_TO,
        unitIds: [unit().id],
        target: asWorldPos({ x: 3.5, y: 0.5 }),
      });
      let channeled = false;
      for (let i = 0; i < 150; i++) {
        engine.update(100);
        if (unit().state === UnitState.Channeling) channeled = true;
      }
      expect(channeled).toBe(false);
      const obj = engine.getState().objectives.find((o) => o.id === "disk-1");
      expect(obj?.state).toBe("Pending");
      expect(unit().carriedObjectiveId).toBeUndefined();
    });

    it("the AI channels once no threat is nearby", () => {
      const engine = makeEngineWithObjective();
      const unit = () => engine.getState().units[0];

      engine.applyCommand({
        type: CommandType.MOVE_TO,
        unitIds: [unit().id],
        target: asWorldPos({ x: 3.5, y: 0.5 }),
      });
      let done = false;
      for (let i = 0; i < 300 && !done; i++) {
        engine.update(100);
        const u = unit();
        const obj = engine.getState().objectives.find((o) => o.id === "disk-1");
        done = u.carriedObjectiveId === "disk-1" || obj?.state === "Completed";
      }
      expect(done).toBe(true);
    });
  });
});
