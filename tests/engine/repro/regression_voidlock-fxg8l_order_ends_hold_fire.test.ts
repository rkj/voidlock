import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";
import {
  AIProfile,
  CommandType,
  EnemyType,
  MissionType,
} from "@src/shared/types";
import type { Command } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";
import { cellCenter } from "@src/shared/types/geometry";

// A fleeing soldier holds fire to get away. A player's order during the walk
// took the soldier from the AI, which was the only thing that would have given
// the fire back, so they went on holding it under that order.

const HURT = asUnitId("hurt");

/** A badly wounded soldier with an alien in sight and a squadmate far off. */
function fleeing() {
  const row = Array.from({ length: 14 }, (_, x) => ({ x, y: 0 }));
  const side = [1, 2, 3, 4].map((y) => ({ x: 4, y }));
  const engine = makeEngine({
    map: makeFloorMap(14, 5, {
      cells: [...row, ...side].map((c) => ({ ...c, type: "Floor" as const })),
      spawnPoints: [],
      extraction: { x: 13, y: 0 },
      objectives: [],
    }),
    missionType: MissionType.Default,
  });
  engine.clearUnits();
  engine.clearEnemies();
  const aiProfile = AIProfile.STAND_GROUND;
  engine.addUnit(
    createMockUnit({ id: HURT, pos: { x: 4.5, y: 0.5 }, hp: 10, aiProfile }),
  );
  engine.addUnit(
    createMockUnit({
      id: asUnitId("fit"),
      pos: { x: 12.5, y: 0.5 },
      aiEnabled: false,
      aiProfile,
    }),
  );
  engine.addEnemy(
    createMockEnemy({
      type: EnemyType.Hive,
      pos: { x: 4.5, y: 3.5 },
      hp: 100_000,
      maxHp: 100_000,
      damage: 0,
      attackRange: 0,
      speed: 0,
    }),
  );
  const soldier = () => engine.getState().units.find((u) => u.id === HURT)!;
  for (let i = 0; i < 100 && soldier().engagementPolicy !== "IGNORE"; i++) {
    engine.update(16);
  }
  expect(soldier().activeCommand?.label).toBe("Retreating");
  expect(soldier().engagementPolicySource).toBe("Autonomous");
  return { engine, soldier };
}

const move: Command = {
  type: CommandType.MOVE_TO,
  unitIds: [HURT],
  target: cellCenter({ x: 1, y: 0 }),
};
const extract: Command = { type: CommandType.EXTRACT, unitIds: [HURT] };

describe("voidlock-fxg8l: a player's order ends the AI's hold-fire", () => {
  it.each([
    ["move", move],
    ["extract", extract],
  ])("under a %s order", (_, command) => {
    const { engine, soldier } = fleeing();

    engine.applyCommand(command);

    expect(soldier().engagementPolicy).toBe("ENGAGE");
    const alien = () => engine.getState().enemies[0].hp;
    const before = alien();
    for (let i = 0; i < 100; i++) engine.update(16);
    expect(alien()).toBeLessThan(before);
  });

  it("keeps a hold-fire the player chose", () => {
    const { engine, soldier } = fleeing();

    engine.applyCommand({
      type: CommandType.SET_ENGAGEMENT,
      unitIds: [HURT],
      mode: "IGNORE",
    });
    engine.applyCommand(move);

    expect(soldier().engagementPolicy).toBe("IGNORE");
  });
});
