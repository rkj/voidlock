import { describe, it, expect } from "vitest";
import type { CoreEngine } from "@src/engine/CoreEngine";
import { CommandType, EnemyType } from "@src/shared/types";
import {
  PROLOGUE_SOLDIER,
  startPrologue,
} from "@tests/helpers/PrologueFactory";

/**
 * A player who took their time had the alien killed before the Ignore lesson
 * came up, so ordering Ignore showed nothing.
 */

const run = (engine: CoreEngine, ms: number) => {
  for (let t = 0; t < ms; t += 16) engine.update(16);
};
const alien = (engine: CoreEngine) =>
  engine.getState().enemies.find((e) => e.type === EnemyType.Tutorial);
const soldier = (engine: CoreEngine) => engine.getState().units[0];
const order = (engine: CoreEngine, mode: "ENGAGE" | "IGNORE") =>
  engine.applyCommand({
    type: CommandType.SET_ENGAGEMENT,
    unitIds: [PROLOGUE_SOLDIER],
    mode,
  });

/** Plays up to the moment the soldier sees the alien. */
function toContact(seed: number): CoreEngine {
  const engine = startPrologue(seed);
  for (let i = 0; i < 4000 && !soldier(engine).waitsForOrders; i++) {
    engine.update(16);
  }
  expect(soldier(engine).waitsForOrders).toBe(true);
  return engine;
}

describe("voidlock-rfg9e: the tutorial alien waits for the Engage lesson", () => {
  it("is alive at a slow player's Ignore order and dies after the Engage order", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const engine = toContact(seed);
      // 15 s to pause, 10 s more to order Ignore, all with the game running
      run(engine, 25000);
      expect(alien(engine)!.hp).toBeGreaterThanOrEqual(1);
      order(engine, "IGNORE");
      run(engine, 10000);
      expect(alien(engine)!.hp).toBeGreaterThanOrEqual(1);
      order(engine, "ENGAGE");
      run(engine, 15000);

      expect(alien(engine)?.hp ?? 0).toBe(0);
      expect(soldier(engine).hp).toBeGreaterThan(0);
      expect(engine.getState().stats.prologueRescues ?? 0).toBe(0);
    }
  });

  it("does not take an Engage order with no Ignore before it", () => {
    const engine = toContact(1);
    order(engine, "ENGAGE");
    run(engine, 40000);

    expect(alien(engine)!.hp).toBe(1);
  });
});
