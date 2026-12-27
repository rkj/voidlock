import { asEnemyId } from "@src/shared/types/ids";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { makeEngine } from "@tests/helpers/EngineFactory";
import {
  MapDefinition,
  SquadConfig,
  CommandType,
  UnitState,
  CellType,
  EnemyType,
  BoundaryType,
} from "@src/shared/types";
import { markCellDiscovered } from "@src/shared/VisibilityUtils";
import { asWorldPos } from "@src/shared/types/geometry";

describe("AI Invalidation Triggers (ADR 0056)", () => {
  let engine: CoreEngine;
  let map: MapDefinition;

  const squadConfig: SquadConfig = {
    soldiers: [{ archetypeId: "assault" }],
    inventory: {},
  };

  beforeEach(() => {
    map = {
      width: 20,
      height: 20,
      cells: [],
      spawnPoints: [{ id: "sp1", pos: { x: 0.5, y: 0.5 }, radius: 1 }],
      squadSpawns: [{ x: 0.5, y: 0.5 }],
      objectives: [],
      walls: [],
    };

    // Fill cells with floor
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 20; x++) {
        map.cells.push({ x, y, type: CellType.Floor });
      }
    }

    // Add multiple walls to block LOS and ensure undiscovered areas remain
    for (let y = 0; y < 20; y++) {
        if (y === 10) continue; 
        map.walls?.push({ p1: { x: 5, y: y }, p2: { x: 5, y: y + 1 } });
    }
    for (let y = 0; y < 20; y++) {
        if (y === 5) continue; 
        map.walls?.push({ p1: { x: 10, y: y }, p2: { x: 10, y: y + 1 } });
    }

    engine = makeEngine({ map: map, squadConfig: squadConfig });
  });

  it("should invalidate Exploration plan when a new enemy enters LOS", () => {
    // 1. Force an exploration plan
    let unit = engine.getState().units[0];
    for (let i = 0; i < 40 && (!unit.activePlan || unit.activePlan.behavior !== "Exploring"); i++) {
      engine.update(16);
      unit = engine.getState().units[0];
    }
    
    expect(unit.activePlan).toBeDefined();
    expect(unit.activePlan?.behavior).toBe("Exploring");
    const oldGoal = unit.activePlan!.goal;

    // 2. Spawn an enemy in LOS
    // voidlock-mlv6o: the assault archetype's effective attackRange is 10
    // (pulse rifle), so RUSH only issues a move when the threat is > stopDist
    // (10 * 0.8 = 8) away. Spawn the enemy at the far end of the unit's wall
    // region (x < 5) so dist > 9 and the re-evaluated combat plan is a real
    // "Rushing" move rather than a decline. Stationary so distance is stable.
    const unitPos = unit.pos;
    engine.addEnemy({
      id: asEnemyId("enemy1"),
      type: EnemyType.XenoMite,
      pos: { x: 2.5, y: unitPos.y < 10 ? 19.5 : 0.5 },
      hp: 50,
      maxHp: 50,
      state: UnitState.Idle,
      damage: 10,
      fireRate: 1000,
      accuracy: 50,
      attackRange: 1,
      speed: 0,
      difficulty: 1,
    });

    // 3. Update engine and check if plan is invalidated and replaced
    engine.update(16);
    
    const updatedUnit = engine.getState().units[0];
    // Should have re-evaluated to Combat (priority 2 or 0)
    expect(updatedUnit.activePlan?.priority).toBeLessThan(4);
    expect(updatedUnit.activePlan?.goal).not.toEqual(oldGoal);
  });

  it("should invalidate Combat plan when all visible enemies die", () => {
    // 1. Spawn enemy to trigger Combat plan
    // voidlock-mlv6o: at dist < stopDist (assault attackRange 10 * 0.8 = 8) the
    // RUSH profile declines to move and never forms a combat plan. Place the
    // enemy far down the unit's wall region (dist ~15 from spawn, out of the
    // 10-tile firing range) and keep it stationary so "Rushing" fires.
    engine.addEnemy({
        id: asEnemyId("enemy1"),
        type: EnemyType.XenoMite,
        pos: { x: 2.5, y: 15.5 },
        hp: 50,
        maxHp: 50,
        state: UnitState.Idle,
        damage: 10,
        fireRate: 1000,
        accuracy: 50,
        attackRange: 1,
        speed: 0,
        difficulty: 1,
      });

    // 2. Run until unit has a combat plan
    let unit = engine.getState().units[0];
    for (let i = 0; i < 40 && (!unit.activePlan || unit.activePlan.priority > 2); i++) {
      engine.update(16);
      unit = engine.getState().units[0];
    }
    
    expect(unit.activePlan).toBeDefined();
    expect(unit.activePlan?.priority).toBeLessThanOrEqual(2);

    // 3. Kill the enemy
    engine.clearEnemies();

    // 4. Update and check if plan is invalidated and replaced
    engine.update(16);
    
    const updatedUnit = engine.getState().units[0];
    // Should have re-evaluated to Exploration (priority 4)
    expect(updatedUnit.activePlan?.priority).toBe(4);
  });

  it("should invalidate plan when HP drops below 25%", () => {
     // 1. Spawn an enemy to provide a threat
     // voidlock-mlv6o: same geometry as above — the enemy must be > stopDist 8
     // (here ~15, out of firing range) for RUSH to establish a combat plan;
     // stationary so the distance stays stable until the HP-drop step.
     engine.addEnemy({
        id: asEnemyId("enemy1"),
        type: EnemyType.XenoMite,
        pos: { x: 2.5, y: 15.5 },
        hp: 50,
        maxHp: 50,
        state: UnitState.Idle,
        damage: 10,
        fireRate: 1000,
        accuracy: 50,
        attackRange: 1,
        speed: 0,
        difficulty: 1,
      });

     // 2. Run until unit has a combat plan
     let unit = engine.getState().units[0];
     for (let i = 0; i < 40 && (!unit.activePlan || unit.activePlan.priority > 2); i++) {
       engine.update(16);
       unit = engine.getState().units[0];
     }
     expect(unit.activePlan?.priority).toBeLessThanOrEqual(2);

     // 3. Reduce HP to < 25% and put enemy ON TOP of unit to force retreat
     const internalState = engine.getRawState();
     internalState.units[0].hp = 10;
     internalState.units[0].maxHp = 100;
     internalState.enemies[0].pos = { ...internalState.units[0].pos };

     // 4. Update and check re-evaluation
     engine.update(16);
     
     const updatedUnit = engine.getState().units[0];
     // Should have re-evaluated to Safety (priority 0)
     expect(updatedUnit.activePlan?.priority).toBe(0); 
  });

  it("should invalidate plan when path becomes blocked by a door", () => {
    // 1. Add a door to the map (using CELL coordinates for boundary)
    const doorId = "door1";
    const door: any = {
      id: doorId,
      pos: { x: 5, y: 10 },
      state: "Open",
      type: "Normal",
      segment: [{ x: 4, y: 10 }, { x: 5, y: 10 }],
      openDuration: 1,
    };
    
    const mapWithDoor = { 
        ...map, 
        walls: map.walls?.filter(w => !(w.p1.x === 5 && w.p1.y === 10 && w.p2.x === 5 && w.p2.y === 11)),
        doors: [door],
        boundaries: [
            { x1: 4, y1: 10, x2: 5, y2: 10, type: BoundaryType.Door, doorId: "door1" }
        ]
    };
    engine = makeEngine({ map: mapWithDoor, squadConfig: squadConfig });

    // 2. Force an exploration plan
    let unit = engine.getState().units[0];
    for (let i = 0; i < 40 && (!unit.activePlan || unit.activePlan.priority !== 4); i++) {
        engine.update(16);
        unit = engine.getState().units[0];
    }
    expect(unit.activePlan?.priority).toBe(4);

    const oldPlan = unit.activePlan;

    // 3. Teleport unit near the door and set state to Moving through it
    const internalState = engine.getRawState();
    internalState.units[0].pos = { x: 4.9, y: 10.5 };
    internalState.units[0].state = UnitState.Moving;
    internalState.units[0].targetPos = { x: 5.5, y: 10.5 };
    internalState.units[0].path = [{ x: 5, y: 10 }];

    // 4. Lock the door
    const d = engine.doors.get(doorId);
    if (d) d.state = "Locked";

    // 5. Update and check if plan is invalidated
    engine.update(16);
    
    const updatedUnit = engine.getState().units[0];
    // The unit stops at the door and drops the plan. A soldier beside a locked
    // door unlocks it, so a new plan may already exist (voidlock-e9ucu).
    expect(updatedUnit.pos.x).toBeCloseTo(4.9);
    expect(updatedUnit.activePlan).not.toEqual(oldPlan);
  });

  it("should invalidate plan when a new area is revealed", () => {
    // 1. Force an exploration plan
    let unit = engine.getState().units[0];
    for (let i = 0; i < 40 && (!unit.activePlan || unit.activePlan.priority !== 4); i++) {
      engine.update(16);
      unit = engine.getState().units[0];
    }
    expect(unit.activePlan?.priority).toBe(4);

    // 2. Reveal a new area manually in engine state
    const internalState = engine.getRawState();
    // Cell (15, 15) is behind two walls, so it's undiscovered.
    markCellDiscovered(internalState, 15, 15);

    // 3. Update and check if plan is invalidated and refreshed
    engine.update(16);
    
    const updatedUnit = engine.getState().units[0];
    expect(updatedUnit.activePlan).toBeDefined();
  });

  it("should invalidate plan when objective state changes", () => {
    // 1. Add an objective
    const mapWithObj = {
        ...map,
        objectives: [
            { id: "obj1", kind: "Recover" as const, targetCell: { x: 15, y: 15 } }
        ]
    };
    engine = makeEngine({ map: mapWithObj, squadConfig: squadConfig });

    // 2. Run until unit has an objective plan
    engine.updateObjective(engine.getRawState().objectives[0].id, { visible: true });
    
    let unit = engine.getState().units[0];
    for (let i = 0; i < 40 && (!unit.activePlan || unit.activePlan.priority !== 3); i++) {
      engine.update(16);
      unit = engine.getState().units[0];
    }
    expect(unit.activePlan?.priority).toBe(3);

    // 3. Change objective state in engine state
    engine.updateObjective(engine.getRawState().objectives[0].id, { state: "Completed" });

    // 4. Update and check if plan is invalidated
    engine.update(16);
    
    const updatedUnit = engine.getState().units[0];
    // Objective is now completed, so it should have re-evaluated to Exploration
    expect(updatedUnit.activePlan?.priority).toBe(4);
  });

  it("should invalidate plan when unit reaches its goal", () => {
    // 1. Force an exploration plan
    let unit = engine.getState().units[0];
    for (let i = 0; i < 40 && (!unit.activePlan || unit.activePlan.priority !== 4); i++) {
      engine.update(16);
      unit = engine.getState().units[0];
    }
    expect(unit.activePlan).toBeDefined();
    expect(unit.activePlan?.priority).toBe(4);
    const goal = unit.activePlan!.goal;

    // 2. Teleport unit to goal and reset targetPos to simulate arrival
    const internalState = engine.getRawState();
    internalState.units[0].pos = { ...goal };
    internalState.units[0].state = UnitState.Idle;
    internalState.units[0].targetPos = undefined;
    internalState.units[0].path = undefined;

    // 3. Update and check if plan is invalidated and refreshed
    engine.update(16);
    
    const updatedUnit = engine.getState().units[0];
    expect(updatedUnit.activePlan).toBeDefined();
    // Re-evaluating should pick a NEW target
    expect(updatedUnit.activePlan?.goal).not.toEqual(goal);
  });

  it("should clear activePlan when a manual command is issued", () => {
    // 1. Force an exploration plan
    let unit = engine.getState().units[0];
    for (let i = 0; i < 40 && (!unit.activePlan || unit.activePlan.priority !== 4); i++) {
      engine.update(16);
      unit = engine.getState().units[0];
    }
    expect(unit.activePlan).toBeDefined();

    // 2. Issue a manual move command
    engine.applyCommand({
        type: CommandType.MOVE_TO,
        unitIds: [unit.id],
        target: asWorldPos({ x: 1, y: 1 })
    });

    // 3. Check if activePlan was cleared immediately
    const updatedUnit = engine.getState().units[0];
    expect(updatedUnit.activePlan).toBeUndefined();
    expect(updatedUnit.aiEnabled).toBe(false);
  });
});
