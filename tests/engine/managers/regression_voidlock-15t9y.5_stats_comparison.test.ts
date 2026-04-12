import { describe, it, expect } from "vitest";
import { StatsManager } from "@src/engine/managers/StatsManager";
import { UnitState, AIProfile } from "@src/shared/types";

describe("StatsManager Regression voidlock-15t9y.5", () => {
  it("should return the same unit reference if stats haven't changed", () => {
    const statsManager = new StatsManager();
    const unit = {
      id: "u1",
      pos: { x: 0, y: 0 },
      hp: 100,
      maxHp: 100,
      innateMaxHp: 100,
      archetypeId: "assault",
      state: UnitState.Idle,
      aiProfile: AIProfile.RUSH,
      commandQueue: [],
      positionHistory: [],
      kills: 0,
      damageDealt: 0,
      objectivesCompleted: 0,
      stats: {
        damage: 20,
        fireRate: 900,
        accuracy: 95, // 90 soldierAim + 5 weapon accuracy (pulse rifle)
        soldierAim: 90,
        attackRange: 10,
        speed: 20,
        equipmentAccuracyBonus: 0,
      },
      rightHand: "pulse_rifle",
    } as any;

    const result = statsManager.recalculateStats(unit);
    expect(result).toBe(unit);
  });

  it("should return a new unit reference if stats have changed", () => {
    const statsManager = new StatsManager();
    const unit = {
      id: "u1",
      pos: { x: 0, y: 0 },
      hp: 100,
      maxHp: 100,
      innateMaxHp: 100,
      archetypeId: "assault",
      state: UnitState.Idle,
      aiProfile: AIProfile.RUSH,
      commandQueue: [],
      positionHistory: [],
      kills: 0,
      damageDealt: 0,
      objectivesCompleted: 0,
      stats: {
        damage: 10, // wrong damage
        fireRate: 900,
        accuracy: 95,
        soldierAim: 90,
        attackRange: 10,
        speed: 20,
        equipmentAccuracyBonus: 0,
      },
      rightHand: "pulse_rifle",
    } as any;

    const result = statsManager.recalculateStats(unit);
    expect(result).not.toBe(unit);
    expect(result.stats.damage).toBe(20);
  });
});
