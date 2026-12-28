/**
 * A soldier shoots back: an alien they cannot reach does not make them put the
 * rifle away (voidlock-2k1cv), and one that shoots them from an unseen cell is
 * a target (voidlock-rnohd).
 */
import { describe, it, expect } from "vitest";
import { CombatManager } from "@src/engine/managers/CombatManager";
import { StatsManager } from "@src/engine/managers/StatsManager";
import type { LineOfSight } from "@src/engine/LineOfSight";
import { PRNG } from "@src/shared/PRNG";
import { EnemyType } from "@src/shared/types";
import { VISIBLE_BIT } from "@src/shared/VisibilityUtils";
import { asEnemyId } from "@src/shared/types/ids";
import {
  createMockUnit,
  createMockEnemy,
  createMockGameState,
} from "@tests/helpers/MockFactory";

/** Everything can be shot but what stands at `walled`. */
function combat(walled?: { x: number; y: number }) {
  const los = {
    hasLineOfFire: (_from: unknown, to: { x: number; y: number }) =>
      !(walled && to.x === walled.x && to.y === walled.y),
  } as unknown as LineOfSight;
  return new CombatManager(los, new StatsManager());
}

// Knife out, as after a fight at arm's length.
const soldier = () =>
  createMockUnit({
    archetypeId: "assault",
    pos: { x: 1.5, y: 1.5 },
    rightHand: "pulse_rifle",
    leftHand: "combat_knife",
    activeWeaponId: "combat_knife",
    aiEnabled: false,
  });

const spitter = (over: object = {}) =>
  createMockEnemy({
    id: asEnemyId("spitter"),
    type: EnemyType.SpitterAcid,
    pos: { x: 4.5, y: 1.5 },
    attackRange: 6,
    ...over,
  });

/** A 10x10 grid with these cells of row 1 in sight. */
const seen = (...xs: number[]) => {
  const grid = new Uint8Array(100);
  for (const x of xs) grid[10 + x] = VISIBLE_BIT;
  return grid;
};

describe("voidlock-2k1cv: an alien behind a wall", () => {
  it("does not make the soldier draw the knife and ignore the shooter", () => {
    const behindWall = createMockEnemy({ id: asEnemyId("mite"), pos: { x: 0.6, y: 1.5 } });
    const state = createMockGameState({
      units: [soldier()],
      enemies: [behindWall, spitter()],
      gridState: seen(0, 1, 2, 3, 4),
    });

    const result = combat({ x: 0.6, y: 1.5 }).update(state.units[0], state, new PRNG(1));

    expect(result.unit.activeWeaponId).toBe("pulse_rifle");
    expect(result.isAttacking).toBe(true);
    expect(result.unit.forcedTargetId).toBe("spitter");
  });
});

describe("voidlock-rnohd: an unseen shooter", () => {
  const run = (shooter: ReturnType<typeof spitter>) => {
    const state = createMockGameState({
      t: 5000,
      units: [soldier()],
      enemies: [shooter],
      gridState: seen(1),
    });
    return combat().update(state.units[0], state, new PRNG(1));
  };

  it("is shot at once it has shot the soldier", () => {
    const result = run(spitter({ lastAttackTime: 4800, lastAttackTarget: { x: 1.5, y: 1.5 } }));

    expect(result.isAttacking).toBe(true);
    expect(result.unit.forcedTargetId).toBe("spitter");
  });

  it.each([
    ["that has not fired", {}],
    ["that shot someone else", { lastAttackTime: 4800, lastAttackTarget: { x: 2.5, y: 1.5 } }],
    ["whose shot is long past", { lastAttackTime: 100, lastAttackTarget: { x: 1.5, y: 1.5 } }],
  ])("is not aimed at when it is one %s", (_name, over) => {
    expect(run(spitter(over)).isAttacking).toBe(false);
  });
});
