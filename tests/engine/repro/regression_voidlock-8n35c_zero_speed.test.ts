import { describe, it, expect } from "vitest";
import { StatsManager } from "@src/engine/managers/StatsManager";
import { createMockUnit } from "@tests/helpers/MockFactory";
import { ArchetypeLibrary, ItemLibrary } from "@src/shared/types";

describe("voidlock-8n35c [A27]: no legal loadout has zero or negative speed", () => {
  const bodies = [undefined, ...Object.keys(ItemLibrary)];

  it("keeps every archetype, loadout and burden moving", () => {
    const stats = new StatsManager();
    for (const archetypeId of Object.keys(ArchetypeLibrary)) {
      for (const body of bodies) {
        for (const feet of bodies) {
          const unit = stats.recalculateStats(
            createMockUnit({
              archetypeId,
              body,
              feet,
              carriedObjectiveId: "artifact-1",
            }),
          );
          expect(unit.stats.speed).toBeGreaterThan(0);
          expect(Number.isFinite(unit.stats.fireRate)).toBe(true);
        }
      }
    }
  });
});
