import { describe, it, expect, vi } from "vitest";
import { SoldierFactory } from "../../../src/engine/campaign/SoldierFactory";
import { ArchetypeLibrary } from "../../../src/shared/types";
import { PRNG } from "../../../src/shared/PRNG";

describe("SoldierFactory", () => {
  it("should create a soldier with default values from archetype", () => {
    const archetypeId = "assault";
    const arch = ArchetypeLibrary[archetypeId];
    const prng = new PRNG(1);
    const soldier = SoldierFactory.createSoldier(archetypeId, [], { prng });

    expect(soldier.archetypeId).toBe(archetypeId);
    expect(soldier.hp).toBe(arch.baseHp);
    expect(soldier.maxHp).toBe(arch.baseHp);
    expect(soldier.soldierAim).toBe(arch.soldierAim);
    expect(soldier.level).toBe(1);
    expect(soldier.xp).toBe(0);
    expect(soldier.status).toBe("Healthy");
    expect(soldier.equipment.rightHand).toBe(arch.rightHand);
    expect(soldier.equipment.leftHand).toBe(arch.leftHand);
    expect(soldier.equipment.body).toBe(arch.body);
    expect(soldier.equipment.feet).toBe(arch.feet);
    expect(soldier.name).toBeDefined();
    expect(soldier.id).toBeDefined();
  });

  it("should use provided name and id", () => {
    const options = {
      id: "custom_id",
      name: "Custom Name",
    };
    const soldier = SoldierFactory.createSoldier("assault", [], options);

    expect(soldier.id).toBe(options.id);
    expect(soldier.name).toBe(options.name);
  });

  it("should generate namespaced, collision-free recruit ids", () => {
    const prng = new PRNG(12345);
    const first = SoldierFactory.createSoldier("assault", [], { prng });
    expect(first.id).toBe("recruit_0");

    const second = SoldierFactory.createSoldier("assault", [first], { prng });
    expect(second.id).toBe("recruit_1");

    // Skips past ids already taken in the roster.
    const third = SoldierFactory.createSoldier(
      "assault",
      [first, { ...second, id: "recruit_2" }],
      { prng },
    );
    expect(third.id).toBe("recruit_3");
  });

  it("should avoid duplicate names from existing roster", () => {
    // This is more of a test for RosterUtils, but good to verify integration
    const existingRoster = [
      { name: "John Doe" },
      // ... more soldiers if needed, but RosterUtils handles the logic
    ] as any;
    
    const prng = new PRNG(1);
    const soldier = SoldierFactory.createSoldier("assault", existingRoster, { prng });
    expect(soldier.name).not.toBe("John Doe");
  });

  it("should throw error for invalid archetype", () => {
    expect(() => SoldierFactory.createSoldier("invalid")).toThrow("Invalid archetype ID");
  });
});
