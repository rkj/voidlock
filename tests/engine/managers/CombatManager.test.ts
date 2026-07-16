import { describe, it, expect, vi } from "vitest";
import { CombatManager } from "../../../src/engine/managers/CombatManager";
import { StatsManager } from "../../../src/engine/managers/StatsManager";
import { LineOfSight } from "../../../src/engine/LineOfSight";
import { PRNG } from "../../../src/shared/PRNG";
import { markCellVisible } from "../../../src/shared/VisibilityUtils";
import {
  Unit,
  GameState,
  UnitState,
  Enemy,
  EnemyType,
  asUnitId,
  asEnemyId,
} from "../../../src/shared/types";
import {
  createMockUnit as makeMockUnit,
  createMockEnemy as makeMockEnemy,
} from "@tests/helpers/MockFactory";

describe("CombatManager", () => {
  const mockLos = {
    hasLineOfFire: vi.fn(),
  } as unknown as LineOfSight;

  const statsManager = new StatsManager();
  const combatManager = new CombatManager(mockLos, statsManager);
  const prng = new PRNG(123);

  const createMockUnit = (id: string, x: number, y: number): Unit =>
    makeMockUnit({
      id: asUnitId(id),
      pos: { x, y },
      stats: {
        speed: 10,
        damage: 10,
        attackRange: 5,
        accuracy: 80,
        fireRate: 500,
        soldierAim: 50,
        equipmentAccuracyBonus: 0,
      },
      archetypeId: "soldier",
    });

  const createMockEnemy = (id: string, x: number, y: number): Enemy =>
    makeMockEnemy({
      id: asEnemyId(id),
      pos: { x, y },
      type: "Worker" as unknown as EnemyType,
    });

  it("should select a target and attack", () => {
    const unit = createMockUnit("u1", 1.5, 1.5);
    const enemy = createMockEnemy("e1", 2.5, 1.5);
    const state: GameState = {
      t: 1000,
      units: [unit],
      enemies: [enemy],
      map: { width: 10, height: 10, cells: [] },
    } as unknown as GameState;
    markCellVisible(state, 1, 1);
    markCellVisible(state, 2, 1);

    vi.mocked(mockLos.hasLineOfFire).mockReturnValue(true);

    const result = combatManager.update(unit, state, prng);

    const updatedUnit = result.unit;
    expect(result.isAttacking).toBe(true);
    expect(updatedUnit.state).toBe(UnitState.Attacking);
    expect(updatedUnit.forcedTargetId).toBe("e1");
    expect(updatedUnit.lastAttackTime).toBe(1000);
  });

  it("should not attack if no LOF", () => {
    const unit = createMockUnit("u1", 1.5, 1.5);
    const enemy = createMockEnemy("e1", 2.5, 1.5);
    const state: GameState = {
      t: 1000,
      units: [unit],
      enemies: [enemy],
      map: { width: 10, height: 10, cells: [] },
    } as unknown as GameState;
    markCellVisible(state, 1, 1);
    markCellVisible(state, 2, 1);

    vi.mocked(mockLos.hasLineOfFire).mockReturnValue(false);

    const result = combatManager.update(unit, state, prng);

    const updatedUnit = result.unit;
    expect(result.isAttacking).toBe(false);
    expect(updatedUnit.state).not.toBe(UnitState.Attacking);
    expect(updatedUnit.forcedTargetId).toBeUndefined();
  });

  it("should respect weapon cooldown", () => {
    const unit = createMockUnit("u1", 1.5, 1.5);
    unit.lastAttackTime = 400;
    const enemy = createMockEnemy("e1", 2.5, 1.5);
    const state: GameState = {
      t: 1000,
      units: [unit],
      enemies: [enemy],
      map: { width: 10, height: 10, cells: [] },
    } as unknown as GameState;
    markCellVisible(state, 1, 1);
    markCellVisible(state, 2, 1);

    vi.mocked(mockLos.hasLineOfFire).mockReturnValue(true);

    // Attack at t=1000 with 500ms cooldown (ok)
    // lastAttackTime (400) + fireRate (500) = 900
    const result1 = combatManager.update(unit, state, prng);
    console.log("LAST ATTACK TIME:", result1.unit.lastAttackTime);
    expect(result1.isAttacking).toBe(true);
    expect(result1.unit.lastAttackTime).toBe(900);

    // Attack again at t=1100 (too early)
    // 1100 - 900 = 200 < 500
    const state2 = { ...state, t: 1100 };
    const result2 = combatManager.update(result1.unit, state2, prng);

    expect(result2.isAttacking).toBe(true); // Still "attacking" (state-wise) but didn't fire
    expect(result2.unit.lastAttackTime).toBe(900); // Should NOT have updated
  });
});
