import { describe, it, expect, beforeEach } from 'vitest';
import { CoreEngine } from '@src/engine/CoreEngine';
import { EngineMode, UnitState, MissionType, AIProfile } from '@src/shared/types';
import { createMockUnit } from '@src/engine/tests/utils/MockFactory';

import { asUnitId } from "@src/shared/types/ids";
describe('Channeling Scaling Regression (voidlock-1nra9)', () => {
  let engine: CoreEngine;
  const TICK_RATE = 16;

  beforeEach(() => {
    const squadConfig = {
        soldiers: [
            { archetypeId: 'assault', id: 'u1' }
        ],
        inventory: {}
    };
    const map = {
      width: 10,
      height: 10,
      cells: [],
    };
    
    engine = new CoreEngine({
      map,
      seed: 12345,
      squadConfig,
      mode: EngineMode.Simulation,
      missionType: MissionType.Default,
      initialTimeScale: 1.0,
      startPaused: false,
    });

    // Directly inject channeling unit into internal state for test
    const unit = {
        ...createMockUnit({ id: asUnitId('u1'), pos: { x: 5, y: 5 } }),
        state: UnitState.Channeling,
        aiProfile: AIProfile.RUSH,
        channeling: {
          action: 'Collect' as const,
          remaining: 1000, // 1 second
          totalDuration: 1000,
          targetId: 'loot-1',
        },
    };
    
    const loot = [
        { id: 'loot-1', pos: { x: 5, y: 5 }, itemId: 'scrap_crate', type: 'credits' as const, value: 100 }
    ];

    engine.setUnits([unit]);
    engine.setLoot(loot);
  });

  function updateEngine(steps: number) {
    const timeScale = engine.getState().settings.timeScale;
    const scaledDt = TICK_RATE * timeScale;
    for (let i = 0; i < steps; i++) {
      engine.update(scaledDt);
    }
  }

  it('progresses channeling at normal speed at timeScale 1.0', () => {
    updateEngine(10);
    
    const unit = engine.getState().units[0];
    // Expected: 1000 - 160 = 840
    expect(unit.channeling?.remaining).toBeCloseTo(840);
  });

  it('progresses channeling at half speed at timeScale 0.5', () => {
    engine.setTargetTimeScale(0.5);
    
    // Total 10 updates -> 5 simulation steps.
    updateEngine(10);
    
    const unit = engine.getState().units[0];
    // Expected: 1000 - 80 = 920
    expect(unit.channeling?.remaining).toBeCloseTo(920);
  });

  it('progresses channeling at double speed at timeScale 2.0', () => {
    engine.setTargetTimeScale(2.0);
    
    // Total 10 updates -> 20 simulation steps.
    updateEngine(10);
    
    const unit = engine.getState().units[0];
    // Expected: 1000 - 320 = 680
    expect(unit.channeling?.remaining).toBeCloseTo(680);
  });
});
