import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy } from "@tests/helpers/MockFactory";
import { EnemyType, UnitState } from "@src/shared/types";

describe("voidlock-g38yc: an immobile enemy plans no movement", () => {
  it("leaves a hive idle without a path", () => {
    const engine = makeEngine({
      map: makeFloorMap(10, 10, { spawnPoints: [] }),
    });
    engine.addEnemy(
      createMockEnemy({
        type: EnemyType.Hive,
        speed: 0,
        damage: 0,
        attackRange: 0,
        pos: { x: 5.5, y: 5.5 },
      }),
    );
    engine.update(1000);

    const hive = engine.getRawState().enemies[0];
    expect(hive.targetPos).toBeUndefined();
    expect(hive.state).toBe(UnitState.Idle);
  });
});
