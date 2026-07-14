
import { describe, it, expect, beforeEach } from 'vitest';
import { CoreEngine } from '../../../src/engine/CoreEngine';
import { 
  CommandType, 
  UnitState, 
  MapGeneratorType,
  MissionType,
  SquadConfig,
  EngineMode
} from '../../../src/shared/types';
import { MapFactory } from '../../../src/engine/map/MapFactory';

describe('AI Back and Forth Repro', () => {
  let engine: CoreEngine;

  beforeEach(() => {
    const seed = 123;
    const map = MapFactory.generate({
      width: 10,
      height: 10,
      type: MapGeneratorType.DenseShip,
      seed,
      spawnPointCount: 1,
      bonusLootCount: 0,
    });

    const squadConfig: SquadConfig = {
      soldiers: [
        { id: 'soldier_0', archetypeId: 'assault' }
      ],
      inventory: {}
    };

    engine = new CoreEngine({
      map: map,
      seed: seed,
      squadConfig: squadConfig,
      agentControlEnabled: true,
      debugOverlayEnabled: true,
      missionType: MissionType.Default,
      losOverlayEnabled: false,
      startingThreatLevel: 0,
      initialTimeScale: 1.0,
      startPaused: false,
      mode: // startPaused
      EngineMode.Simulation
    });
  });

  it('should extract when objectives are done even if map is not fully discovered', async () => {
    // 1. Initial fast forward
    for(let i=0; i<10; i++) engine.update(100);

    let state = engine.getState();
    const unitId = state.units[0].id;

    // 2. Enable AI exploration
    engine.applyCommand({
      type: CommandType.EXPLORE,
      unitIds: [unitId]
    });

    // 3. Complete all objectives
    engine.setEnemies([]); // Clear enemies to avoid distraction/death
    const objectives = state.objectives || [];
    for (const obj of objectives) {
      const objPos = obj.targetCell!;
      // Teleport unit near objective
      engine.updateUnit(engine.getRawState().units[0].id, { pos: { x: objPos.x + 0.5, y: objPos.y + 0.5 } });
      engine.updateUnit(engine.getRawState().units[0].id, { targetPos: undefined });
      engine.updateUnit(engine.getRawState().units[0].id, { path: undefined });
      
      // Wait for pickup
      for(let i=0; i<60; i++) engine.update(100);
    }
    
    state = engine.getState();
    expect(state.objectives!.every(o => o.state === 'Completed')).toBe(true);

    // 4. Discover extraction
    const ext = state.map.extraction!;
    // Teleport unit near extraction to discover it
    engine.updateUnit(engine.getRawState().units[0].id, { pos: { x: ext.x + 0.5, y: ext.y + 0.5 } });
    engine.update(100);
    
    // 5. Move unit AWAY from extraction so ObjectiveBehavior wants to move back to it
    engine.updateUnit(engine.getRawState().units[0].id, { pos: { x: 5.5, y: 5.5 } });
    engine.updateUnit(engine.getRawState().units[0].id, { state: UnitState.Idle });
    engine.updateUnit(engine.getRawState().units[0].id, { activeCommand: undefined });
    engine.updateUnit(engine.getRawState().units[0].id, { explorationTarget: undefined });
    engine.updateUnit(engine.getRawState().units[0].id, { targetPos: undefined });
    engine.updateUnit(engine.getRawState().units[0].id, { path: undefined });
    
    state = engine.getState();

    // 6. Observe behavior over many ticks
    let extracted = false;
    engine.updateUnit(engine.getRawState().units[0].id, { hp: 99999 });
    engine.updateUnit(engine.getRawState().units[0].id, { maxHp: 99999 });

    for(let i=0; i<1000; i++) {
      engine.setEnemies([]); // keep enemies cleared
      engine.update(100);
      const s = engine.getState();
      const u = s.units[0];
      
      if (!u || u.state === UnitState.Extracted) {
        console.log('Unit extracted at tick', i);
        extracted = true;
        break;
      }

      if (i % 100 === 0) {
        const activeLabel = u.activeCommand?.label || 'None';
        const targetStr = u.targetPos ? `target=(${u.targetPos.x.toFixed(2)},${u.targetPos.y.toFixed(2)})` : 'target=None';
        console.log(`Tick ${i}: pos=(${u.pos.x.toFixed(2)},${u.pos.y.toFixed(2)}) state=${u.state} label=${activeLabel} ${targetStr}`);
      }
    }

    expect(extracted).toBe(true);
  });
});
