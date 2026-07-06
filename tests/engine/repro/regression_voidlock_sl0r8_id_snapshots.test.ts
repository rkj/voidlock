import { describe, it, expect, beforeEach } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { ItemEffectService } from "@src/engine/managers/ItemEffectService";
import {
  MapDefinition,
  CellType,
  SquadConfig,
  CommandType,
} from "@src/shared/types";

describe("Regression voidlock-sl0r8: Snapshot-safe Entity ID sequencer", () => {
  let engine: CoreEngine;
  const map: MapDefinition = {
    width: 5,
    height: 5,
    cells: Array(25)
      .fill(null)
      .map((_, i) => ({
        x: i % 5,
        y: Math.floor(i / 5),
        type: CellType.Floor,
      })),
    spawnPoints: [],
    extraction: { x: 4, y: 4 },
    objectives: [],
  };

  beforeEach(() => {
    const squadConfig: SquadConfig = {
      soldiers: [{ archetypeId: "assault" }],
      inventory: { mine: 5 },
    };
    engine = new CoreEngine({
      map,
      seed: 123,
      squadConfig,
      skipDeployment: true,
    });
  });

  it("should restore entityIdCounter correctly from snapshots", () => {
    const state = (engine as any).state;
    expect(state.entityIdCounter).toBe(0);

    // Spawn 2 loot items on active state
    (engine as any).lootManager.spawnLoot(state, "scrap", { x: 1, y: 1 });
    (engine as any).lootManager.spawnLoot(state, "scrap", { x: 2, y: 2 });

    expect(state.loot.length).toBe(2);
    expect(state.loot[0].id).toBe("loot-0");
    expect(state.loot[1].id).toBe("loot-1");
    expect(state.entityIdCounter).toBe(2);

    // Take snapshot (getState returns a serializable snapshot representation)
    const snapshot = engine.getState();

    // Spawn another loot item in the active state
    (engine as any).lootManager.spawnLoot(state, "scrap", { x: 3, y: 3 });
    expect(state.loot.length).toBe(3);
    expect(state.loot[2].id).toBe("loot-2");
    expect(state.entityIdCounter).toBe(3);

    // Hydrate from snapshot
    (engine as any).hydrateFromSnapshot(snapshot);
    const restoredState = (engine as any).state;
    expect(restoredState.loot.length).toBe(2);
    expect(restoredState.entityIdCounter).toBe(2);

    // Spawn a loot item on restored state and ensure no ID collision
    (engine as any).lootManager.spawnLoot(restoredState, "scrap", { x: 3, y: 3 });
    expect(restoredState.loot.length).toBe(3);
    expect(restoredState.loot[2].id).toBe("loot-2"); // Not loot-3 or loot-0
  });

  it("should assign unique IDs to multiple mines placed in the same tick", () => {
    const state = (engine as any).state;
    state.mines = [];
    state.entityIdCounter = 0;

    const itemEffectService = new ItemEffectService();

    // Apply multiple mine usages directly
    itemEffectService.handleUseItem(state, {
      type: CommandType.USE_ITEM,
      unitIds: [],
      itemId: "mine",
      target: { x: 2, y: 2 },
    } as any);

    itemEffectService.handleUseItem(state, {
      type: CommandType.USE_ITEM,
      unitIds: [],
      itemId: "mine",
      target: { x: 3, y: 3 },
    } as any);

    expect(state.mines.length).toBe(2);
    expect(state.mines[0].id).not.toBe(state.mines[1].id);
    expect(state.mines[0].id).toContain("mine-0-");
    expect(state.mines[1].id).toContain("mine-0-");
  });
});
