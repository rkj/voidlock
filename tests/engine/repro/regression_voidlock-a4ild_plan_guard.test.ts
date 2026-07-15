import { asUnitId } from "@src/shared/types/ids";
import { describe, it, expect, vi } from 'vitest';
import { UnitAI } from '@src/engine/managers/UnitAI';
import { UnitState } from '@src/shared/types';
import { createMockUnit } from '@src/engine/tests/utils/MockFactory';

describe('UnitAI Plan Commitment Guard (voidlock-a4ild)', () => {
  it('should allow a behavior to run if it matches the activePlan behavior name (ownership), even if committed', () => {
    const mockGameGrid: any = { 
        getGraph: () => ({ cells: [] }),
        isWalkable: () => true,
    };
    const mockLOS: any = {};
    const unitAI = new UnitAI(mockGameGrid, mockLOS);

    const unit = {
      ...createMockUnit({ id: asUnitId('u1'), pos: { x: 5, y: 5 } }),
      state: UnitState.Idle,
      aiEnabled: true,
      activePlan: {
        behavior: 'Exploring', // Matches ExplorationBehavior.ownsPlan implementation
        priority: 4,
        goal: { x: 0, y: 0 },
        committedUntil: 10000, // Committed for a long time
      },
    };

    const state: any = {
      t: 100,
      units: [unit],
      enemies: [],
      visibleCells: [],
      discoveredCells: [],
      settings: {},
      map: { width: 10, height: 10, cells: [] },
    };

    const context: any = {
      agentControlEnabled: true,
    };

    const behaviors = (unitAI as any).behaviors;
    const explorationBehavior = behaviors.find((b: any) => b.name === 'Exploration');
    const evaluateSpy = vi.spyOn(explorationBehavior, 'evaluate').mockReturnValue({ unit, handled: true });

    unitAI.process({
      unit,
      state,
      dt: 16,
      doors: new Map(),
      prng: null as any,
      context,
    });

    // Should be CALLED because behavior owns the plan.
    expect(evaluateSpy).toHaveBeenCalled();
  });

  it('should still skip a lower-priority behavior if a higher-priority plan is committed and not owned', () => {
    const mockGameGrid: any = { 
        getGraph: () => ({ cells: [] }),
        isWalkable: () => true,
    };
    const mockLOS: any = {};
    const unitAI = new UnitAI(mockGameGrid, mockLOS);

    const unit = {
      ...createMockUnit({ id: asUnitId('u1'), pos: { x: 5, y: 5 } }),
      state: UnitState.Idle,
      aiEnabled: true,
      activePlan: {
        behavior: 'Recovering', // Owned by ObjectiveBehavior (priority 3)
        priority: 3, 
        goal: { x: 0, y: 0 },
        committedUntil: 10000,
      },
    };

    const state: any = {
      t: 100,
      units: [unit],
      enemies: [],
      visibleCells: [],
      discoveredCells: [],
      settings: {},
      map: { width: 10, height: 10, cells: [] },
    };

    const context: any = {
      agentControlEnabled: true,
    };

    const behaviors = (unitAI as any).behaviors;
    const explorationBehavior = behaviors.find((b: any) => b.name === 'Exploration');
    const evaluateSpy = vi.spyOn(explorationBehavior, 'evaluate');

    unitAI.process({
      unit,
      state,
      dt: 16,
      doors: new Map(),
      prng: null as any,
      context,
    });

    // Should still be skipped because it's lower priority AND doesn't own the plan
    expect(evaluateSpy).not.toHaveBeenCalled();
  });
});
