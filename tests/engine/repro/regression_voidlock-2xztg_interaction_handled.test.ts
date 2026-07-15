import { asUnitId } from "@src/shared/types/ids";
import { describe, it, expect } from 'vitest';
import { InteractionBehavior } from '@src/engine/ai/behaviors/InteractionBehavior';
import { UnitState, MissionType, CommandType } from '@src/shared/types';
import { createMockUnit } from '@src/engine/tests/utils/MockFactory';

describe('InteractionBehavior Handled Status (voidlock-2xztg)', () => {
  const mockGameGrid: any = {
    isWalkable: () => true,
  };
  const behavior = new InteractionBehavior(mockGameGrid);

  it('should return handled: true when unit is already channeling', () => {
    const unit = {
      ...createMockUnit({ id: asUnitId('u1'), pos: { x: 5, y: 5 } }),
      state: UnitState.Channeling,
      channeling: {
        action: 'Collect' as const,
        remaining: 500,
        totalDuration: 1000,
      },
    };

    const state: any = {
      units: [unit],
      loot: [],
      objectives: [],
      map: {
        extraction: { x: 0, y: 0 },
      },
      discoveredCells: [],
      missionType: MissionType.Default,
    };

    const context: any = {
      totalFloorCells: 100,
    };

    // @ts-ignore
    const result = behavior.evaluate({
      unit,
      state,
      context,
    });

    expect(result.handled).toBe(true);
  });

  it('should return handled: false when unit is moving (not idle/attacking/channeling)', () => {
    const unit = {
      ...createMockUnit({ id: asUnitId('u1'), pos: { x: 5, y: 5 } }),
      state: UnitState.Moving,
    };

    const state: any = {
      units: [unit],
      loot: [],
      objectives: [],
      map: {
        extraction: { x: 0, y: 0 },
      },
      discoveredCells: [],
      missionType: MissionType.Default,
    };

    const context: any = {
      totalFloorCells: 100,
    };

    // @ts-ignore
    const result = behavior.evaluate({
      unit,
      state,
      context,
    });

    expect(result.handled).toBe(false);
  });
});
