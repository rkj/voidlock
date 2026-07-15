import { describe, it, expect, beforeEach } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import {
  MapDefinition,
  CellType,
  UnitState,
  SquadConfig,
  AIProfile,
} from "@src/shared/types";

import { asUnitId } from "@src/shared/types/ids";
describe("Coordinated Objectives AI", () => {
  let engine: CoreEngine;
  let mockMap: MapDefinition;
  const defaultSquad: SquadConfig = {
    soldiers: [{ archetypeId: "assault" }, { archetypeId: "assault" }],
    inventory: {},
  };

  beforeEach(() => {
    mockMap = {
      width: 5,
      height: 1,
      cells: [
        { x: 0, y: 0, type: CellType.Floor },
        { x: 1, y: 0, type: CellType.Floor },
        { x: 2, y: 0, type: CellType.Floor },
        { x: 3, y: 0, type: CellType.Floor },
        { x: 4, y: 0, type: CellType.Floor },
      ],
      spawnPoints: [{ id: "s1", pos: { x: 0, y: 0 }, radius: 1 }],
      extraction: { x: 0, y: 0 },
      objectives: [
        {
          id: "obj1",
          kind: "Recover",
          targetCell: { x: 4, y: 0 },
          visible: true,
        } as any,
      ],
      doors: [
        {
          id: "d1",
          segment: [
            { x: 1, y: 0 },
            { x: 2, y: 0 },
          ],
          orientation: "Vertical",
          state: "Closed",
          hp: 100,
          maxHp: 100,
          openDuration: 1,
        },
        {
          id: "d2",
          segment: [
            { x: 2, y: 0 },
            { x: 3, y: 0 },
          ],
          orientation: "Vertical",
          state: "Closed",
          hp: 100,
          maxHp: 100,
          openDuration: 1,
        },
      ],
    };

    // Initialize engine
    engine = new CoreEngine({
      map: mockMap,
      seed: 123,
      squadConfig: defaultSquad,
      agentControlEnabled: true,
      debugOverlayEnabled: false
    });
    engine.clearUnits();

    // Unit 1 closer to objective
    // @ts-ignore
    engine.addUnit({
      id: asUnitId("u1"),
      pos: { x: 3.5, y: 0.5 },
      hp: 100,
      maxHp: 100,
      state: UnitState.Idle,
      stats: {
        damage: 10,
        fireRate: 100,
        accuracy: 1000,
        soldierAim: 90,
        equipmentAccuracyBonus: 0,
        attackRange: 5,
        speed: 20,
      },
      aiProfile: AIProfile.STAND_GROUND,
      commandQueue: [],
      archetypeId: "assault",
      kills: 0,
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
    });

    // Unit 2 further from objective
    // @ts-ignore
    engine.addUnit({
      id: asUnitId("u2"),
      pos: { x: 0.5, y: 0.5 },
      hp: 100,
      maxHp: 100,
      state: UnitState.Idle,
      stats: {
        damage: 10,
        fireRate: 100,
        accuracy: 1000,
        soldierAim: 90,
        equipmentAccuracyBonus: 0,
        attackRange: 5,
        speed: 20,
      },
      aiProfile: AIProfile.STAND_GROUND,
      commandQueue: [],
      archetypeId: "assault",
      kills: 0,
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
    });
  });

  it("should NOT have multiple units moving to the same objective", () => {
    // Both units are Idle, one objective is visible.
    // u1 is closer (dist ~0.7), u2 is further (dist ~6.3)

    engine.update(100);

    const state1 = engine.getState();
    const u1 = state1.units.find((u) => u.id === "u1")!;
    const u2 = state1.units.find((u) => u.id === "u2")!;

    expect(u1.activeCommand?.label).toBe("Recovering");

    // u2 should NOT be recovering since u1 claimed it
    expect(u2.activeCommand?.label).not.toBe("Recovering");
  });

  it("should NOT claim the same objective in subsequent ticks if one unit is already moving to it", () => {
    // 1. Initial update. u1 claims obj1.
    engine.update(100);

    let state = engine.getState();
    let u1 = state.units.find((u) => u.id === "u1")!;
    let u2 = state.units.find((u) => u.id === "u2")!;

    expect(u1.activeCommand?.label).toBe("Recovering");
    expect(u2.activeCommand?.label).not.toBe("Recovering");

    // 2. Second update.
    // If the bug exists, u1 doesn't "claim" it in this tick's local claimedObjectives set,
    // so u2 might see it as available if it finishes its exploration target or re-evaluates.

    // Force u2 to re-evaluate by clearing its exploration target
    u2.explorationTarget = undefined;

    engine.update(100);

    state = engine.getState();
    u1 = state.units.find((u) => u.id === "u1")!;
    u2 = state.units.find((u) => u.id === "u2")!;

    expect(u1.activeCommand?.label).toBe("Recovering");
    // BUG: u2 might now be "Recovering" too
    expect(u2.activeCommand?.label).not.toBe("Recovering");
  });

  it("should NOT have multiple units channeling the same objective", () => {
    // Force both units to be at the same objective cell
    engine.clearUnits();
    // @ts-ignore
    engine.addUnit({
      id: asUnitId("u1"),
      pos: { x: 4.5, y: 0.5 },
      hp: 100,
      maxHp: 100,
      state: UnitState.Idle,
      stats: {
        damage: 10,
        fireRate: 100,
        accuracy: 1000,
        soldierAim: 90,
        equipmentAccuracyBonus: 0,
        attackRange: 5,
        speed: 20,
      },
      aiProfile: AIProfile.STAND_GROUND,
      commandQueue: [],
      archetypeId: "assault",
      kills: 0,
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
    });
    // @ts-ignore
    engine.addUnit({
      id: asUnitId("u2"),
      pos: { x: 4.5, y: 0.5 },
      hp: 100,
      maxHp: 100,
      state: UnitState.Idle,
      stats: {
        damage: 10,
        fireRate: 100,
        accuracy: 1000,
        soldierAim: 90,
        equipmentAccuracyBonus: 0,
        attackRange: 5,
        speed: 20,
      },
      aiProfile: AIProfile.STAND_GROUND,
      commandQueue: [],
      archetypeId: "assault",
      kills: 0,
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
    });

    engine.update(100);

    const state = engine.getState();
    const u1 = state.units.find((u) => u.id === "u1")!;
    const u2 = state.units.find((u) => u.id === "u2")!;

    // One should be channeling, the other should NOT
    const u1Channeling = u1.state === UnitState.Channeling;
    const u2Channeling = u2.state === UnitState.Channeling;

    expect(u1Channeling || u2Channeling).toBe(true);
    expect(u1Channeling && u2Channeling).toBe(false);
  });
});
