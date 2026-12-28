/**
 * A soldier with an alien at arm's length uses whichever weapon does more
 * damage per second against it, not the blade by rule (voidlock-dhtir).
 */
import { describe, it, expect } from "vitest";
import { CombatManager } from "@src/engine/managers/CombatManager";
import { StatsManager } from "@src/engine/managers/StatsManager";
import type { LineOfSight } from "@src/engine/LineOfSight";
import { ArchetypeLibrary } from "@src/shared/types";
import { VISIBLE_BIT } from "@src/shared/VisibilityUtils";
import {
  createMockUnit,
  createMockEnemy,
  createMockGameState,
} from "@tests/helpers/MockFactory";

const los = { hasLineOfFire: () => true } as unknown as LineOfSight;
const combat = new CombatManager(los, new StatsManager());

/** The weapon taken up against an alien this many cells away. */
function weaponAgainst(
  archetypeId: string,
  rightHand: string,
  leftHand: string,
  distance: number,
) {
  const arch = ArchetypeLibrary[archetypeId];
  const unit = new StatsManager().recalculateStats(
    createMockUnit({
      archetypeId,
      pos: { x: 1.5, y: 1.5 },
      rightHand,
      leftHand,
      activeWeaponId: rightHand,
      stats: {
        damage: arch.damage,
        fireRate: arch.fireRate,
        accuracy: arch.accuracy,
        soldierAim: arch.soldierAim,
        attackRange: arch.attackRange,
        speed: arch.speed,
        equipmentAccuracyBonus: 0,
      },
    }),
  );
  const grid = new Uint8Array(100).fill(VISIBLE_BIT);
  const state = createMockGameState({
    units: [unit],
    enemies: [createMockEnemy({ pos: { x: 1.5 + distance, y: 1.5 } })],
    gridState: grid,
  });
  return combat.updateActiveWeapon(unit, state).activeWeaponId;
}

describe("voidlock-dhtir: the weapon used at arm's length", () => {
  it.each([0, 0.5, 1])("keeps the flamer at %f cells", (distance) => {
    expect(
      weaponAgainst("demolitionist", "flamer", "combat_knife", distance),
    ).toBe("flamer");
  });

  it("swings the hammer rather than firing the shotgun", () => {
    expect(weaponAgainst("heavy", "shotgun", "thunder_hammer", 0.5)).toBe(
      "thunder_hammer",
    );
  });

  it("swings the power sword rather than firing the rifle", () => {
    expect(weaponAgainst("assault", "pulse_rifle", "power_sword", 0.5)).toBe(
      "power_sword",
    );
  });

  // The knife strikes more often than the rifle fires and never misses at
  // this range, so it does more damage.
  it("draws the knife rather than firing the rifle or pistol", () => {
    for (const gun of ["pulse_rifle", "pistol", "sniper_rifle"]) {
      expect(weaponAgainst("assault", gun, "combat_knife", 0.5)).toBe(
        "combat_knife",
      );
    }
  });
});
