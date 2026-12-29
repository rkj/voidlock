import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";
import { EnemyType, MissionType } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";

// The VIP waits, unarmed and at half health, for a soldier. Aliens killed it
// before anyone could get there (docs/spec/mission.md).

const VIP = asUnitId("vip");

/** A VIP at one end of a corridor and an alien beside it, no soldier near. */
function setup(type: EnemyType, awaitingRescue: boolean, enemyAt: number) {
  const map = makeFloorMap(12, 3, {
    spawnPoints: [],
    extraction: { x: 11, y: 0 },
  });
  // Keep a soldier on the mission in a separate room, out of the test fight.
  map.cells = map.cells.filter((cell) => cell.y === 0 || (cell.x === 11 && cell.y === 2));
  const engine = makeEngine({
    map,
    missionType: MissionType.EscortVIP,
  });
  engine.clearUnits();
  engine.clearEnemies();
  engine.addUnit(createMockUnit({ pos: { x: 11.5, y: 2.5 }, aiEnabled: false }));
  engine.addUnit(
    createMockUnit({
      id: VIP,
      archetypeId: "vip",
      pos: { x: 1.5, y: 0.5 },
      aiEnabled: false,
      awaitingRescue,
    }),
  );
  engine.addEnemy(
    createMockEnemy({
      type,
      pos: { x: enemyAt + 0.5, y: 0.5 },
      hp: 1000,
      maxHp: 1000,
      damage: 1,
      accuracy: 1000,
      attackRange: 4,
      speed: 20,
    }),
  );
  return engine;
}

const vipOf = (engine: ReturnType<typeof setup>) =>
  engine.getState().units.find((u) => u.id === VIP)!;

const run = (engine: ReturnType<typeof setup>) => {
  let targeted = false;
  for (let i = 0; i < 600; i++) {
    engine.update(16);
    const enemy = engine.getState().enemies[0];
    targeted ||=
      enemy.forcedTargetId === VIP ||
      enemy.aim?.targetId === VIP ||
      enemy.ambush?.targetId === VIP;
  }
  expect(engine.getState().status).toBe("Playing");
  return targeted;
};

describe.each(Object.values(EnemyType))(
  "voidlock-kpklq: %s and a VIP nobody has reached",
  (type) => {
    it.each([1, 4])("leaves it alone from cell %i", (cell) => {
      const engine = setup(type, true, cell);

      const targeted = run(engine);

      expect(targeted).toBe(false);
      expect(vipOf(engine).hp).toBe(100);
    });

    it("attacks it once a soldier has been there", () => {
      // Far enough for the Marksman, which moves off when crowded
      const engine = setup(type, false, 4);

      run(engine);

      expect(vipOf(engine).hp).toBeLessThan(100);
    });
  },
);
