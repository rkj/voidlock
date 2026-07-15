import { asUnitId } from "@src/shared/types/ids";
import { describe, it, expect } from 'vitest';
import { InteractionBehavior } from '@src/engine/ai/behaviors/InteractionBehavior';
import { UnitState, MissionType } from '@src/shared/types';
import { createMockUnit } from '@src/engine/tests/utils/MockFactory';

describe('InteractionBehavior Zero Floor Cells (voidlock-eci8u)', () => {
  // Mock GameGrid
  const mockGameGrid: any = {
    isWalkable: () => true,
  };
  const behavior = new InteractionBehavior(mockGameGrid);

  it('should return handled: false when totalFloorCells is 0 even if at extraction', () => {
    const unit = {
      ...createMockUnit({ id: asUnitId('u1'), pos: { x: 5, y: 5 } }),
      state: UnitState.Idle,
      aiEnabled: true,
    };

    const state: any = {
      units: [unit],
      loot: [],
      objectives: [
        { id: 'obj-1', kind: 'Default', state: 'Completed' }
      ],
      map: {
        extraction: { x: 5, y: 5 },
        width: 10,
        height: 10,
      },
      discoveredCells: [],
      missionType: MissionType.Default,
    };

    const context: any = {
      totalFloorCells: 0,
    };

    // @ts-ignore
    const result = behavior.evaluate({
      unit,
      state,
      context,
    });

    // We expect handled to be false because if totalFloorCells is 0, we can't be "fully discovered".
    expect(result.handled).toBe(false);
  });
});
