/**
 * What a deployment card reads from a unit: gear health once, and the
 * soldier's own rank and experience.
 */
import { describe, expect, it } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory } from "@src/engine/map/MapFactory";
import { MapGeneratorType } from "@src/shared/types";
import { UnitUtils } from "@src/shared/utils/UnitUtils";

describe("voidlock-zgfvh: deployment card data", () => {
  const engine = new CoreEngine({
    map: MapFactory.generate({ width: 6, height: 6, type: MapGeneratorType.DenseShip, seed: 3 }),
    seed: 3,
    squadConfig: {
      soldiers: [
        { archetypeId: "assault", hp: 170, maxHp: 120, body: "light_recon", level: 2, xp: 240 },
      ],
      inventory: {},
    },
    agentControlEnabled: true,
  });
  const unit = engine.getState().units[0];

  it("counts the armour once", () => {
    expect([unit.hp, unit.maxHp]).toEqual([170, 170]);
    expect(UnitUtils.calculateEffectiveStats(unit).maxHp).toBe(170);
  });

  it("carries rank and experience", () => {
    expect([unit.level, unit.xp]).toEqual([2, 240]);
  });
});
