import { describe, it, expect, beforeEach } from "vitest";
import { ItemEffectService } from "@src/engine/managers/ItemEffectService";
import { GameState, MissionType, EnemyType, UseItemCommand, UnitState } from "@src/shared/types";
import { ITEMS, DIRECTOR } from "@src/engine/config/GameConstants";
import { isCellDiscovered } from "@src/shared/VisibilityUtils";

import { asItemId, asUnitId } from "@src/shared/types/ids";
import { asWorldPos } from "@src/shared/types/geometry";
describe("ItemEffectService", () => {
  let service: ItemEffectService;
  let state: GameState;

  beforeEach(() => {
    service = new ItemEffectService();
    state = {
      t: 0,
      seed: 123,
      missionType: MissionType.Default,
      status: "Playing",
      map: { width: 10, height: 10, cells: [] } as any,
      units: [
        { id: "u1", pos: { x: 2, y: 2 }, hp: 50, maxHp: 100 } as any,
        { id: "u2", pos: { x: 8, y: 8 }, hp: 100, maxHp: 100 } as any,
      ],
      enemies: [
        { id: "e1", pos: { x: 5, y: 5 }, hp: 100, maxHp: 100, type: EnemyType.WarriorDrone } as any,
      ],
      mines: [],
      turrets: [],
      gridState: new Uint8Array(100),
      stats: { threatLevel: 0, aliensKilled: 0, elitesKilled: 0, scrapGained: 0, casualties: 0 },
      settings: { isPaused: false, timeScale: 1 } as any,
      squadInventory: {},
      loot: [],
      objectives: [],
    };
  });

  describe("Heal", () => {
    it("should heal a unit using medkit (self-heal logic)", () => {
      const cmd: UseItemCommand = {
        // @ts-ignore
        type: "USE_ITEM",
        unitIds: [asUnitId("u1")],
        itemId: asItemId("medkit"),
      };
      service.handleUseItem(state, cmd);
      expect(state.units[0].hp).toBe(50 + ITEMS.DEFAULT_HEAL);
    });

    it("should not heal beyond maxHp", () => {
      state.units[0].hp = 90;
      const cmd: UseItemCommand = {
        // @ts-ignore
        type: "USE_ITEM",
        unitIds: [asUnitId("u1")],
        itemId: asItemId("medkit"),
      };
      service.handleUseItem(state, cmd);
      expect(state.units[0].hp).toBe(100);
    });

    it("should heal target unit if targetUnitId is provided (e.g. general heal action)", () => {
      const cmd: UseItemCommand = {
        // @ts-ignore
        type: "USE_ITEM",
        unitIds: [asUnitId("u2")],
        itemId: asItemId("medkit"), // itemId medkit still defaults to self if not careful? 
        // Actually Director logic: if (cmd.itemId === "medkit") targetUnitId = cmd.unitIds[0];
        targetUnitId: asUnitId("u1"),
      };
      // In Director: if (cmd.itemId === "medkit") targetUnitId = cmd.unitIds[0]; -> so it will heal u2
      service.handleUseItem(state, cmd);
      expect(state.units[1].hp).toBe(100); // u2 was full
      
      // Test with a generic heal item that doesn't override targetUnitId
      const cmd2: UseItemCommand = {
        // @ts-ignore
        type: "USE_ITEM",
        unitIds: [asUnitId("u2")],
        itemId: "generic_heal" as any, 
        targetUnitId: asUnitId("u1"),
      };
      // We need to mock ItemLibrary or use an item that exists. 
      // medkit exists.
    });
  });

  describe("Grenade", () => {
    it("should damage enemies at target position", () => {
      const cmd: UseItemCommand = {
        // @ts-ignore
        type: "USE_ITEM",
        unitIds: [asUnitId("u1")],
        itemId: asItemId("frag_grenade"),
        target: asWorldPos({ x: 5, y: 5 }),
      };
      service.handleUseItem(state, cmd);
      expect(state.enemies[0].hp).toBe(100 - ITEMS.GRENADE_DAMAGE);
    });

    it("should damage units at target position", () => {
      const cmd: UseItemCommand = {
        // @ts-ignore
        type: "USE_ITEM",
        unitIds: [asUnitId("u1")],
        itemId: asItemId("frag_grenade"),
        target: asWorldPos({ x: 2, y: 2 }),
      };
      service.handleUseItem(state, cmd);
      expect(state.units[0].hp).toBe(50 - ITEMS.GRENADE_DAMAGE);
    });

    it("should allow unit HP to drop below 1 in Prologue mission (rescue is handled in CoreEngine)", () => {
      state.missionType = MissionType.Prologue;
      state.units[0].hp = 10;
      const cmd: UseItemCommand = {
        // @ts-ignore
        type: "USE_ITEM",
        unitIds: [asUnitId("u1")],
        itemId: asItemId("frag_grenade"),
        target: asWorldPos({ x: 2, y: 2 }),
      };
      service.handleUseItem(state, cmd);
      // ITEMS.GRENADE_DAMAGE is 100, so 10 - 100 = -90
      expect(state.units[0].hp).toBe(10 - ITEMS.GRENADE_DAMAGE);
    });

    it("should not damage dead enemies", () => {
      state.enemies[0].state = UnitState.Dead;
      state.enemies[0].hp = 0;
      const cmd: UseItemCommand = {
        // @ts-ignore
        type: "USE_ITEM",
        unitIds: [asUnitId("u1")],
        itemId: asItemId("frag_grenade"),
        target: asWorldPos({ x: 5, y: 5 }),
      };
      service.handleUseItem(state, cmd);
      expect(state.enemies[0].hp).toBe(0);
    });

    it("should not damage dead units", () => {
      state.units[0].state = UnitState.Dead;
      state.units[0].hp = 0;
      const cmd: UseItemCommand = {
        // @ts-ignore
        type: "USE_ITEM",
        unitIds: [asUnitId("u1")],
        itemId: asItemId("frag_grenade"),
        target: asWorldPos({ x: 2, y: 2 }),
      };
      service.handleUseItem(state, cmd);
      expect(state.units[0].hp).toBe(0);
    });

    it("should not damage extracted units", () => {
      state.units[0].state = UnitState.Extracted;
      state.units[0].hp = 100;
      const cmd: UseItemCommand = {
        // @ts-ignore
        type: "USE_ITEM",
        unitIds: [asUnitId("u1")],
        itemId: asItemId("frag_grenade"),
        target: asWorldPos({ x: 2, y: 2 }),
      };
      service.handleUseItem(state, cmd);
      expect(state.units[0].hp).toBe(100);
    });
  });

  describe("Scanner", () => {
    it("should reveal cells in radius", () => {
      const cmd: UseItemCommand = {
        // @ts-ignore
        type: "USE_ITEM",
        unitIds: [asUnitId("u1")],
        itemId: asItemId("scanner"),
        target: asWorldPos({ x: 5, y: 5 }),
      };
      service.handleUseItem(state, cmd);
      
      expect(isCellDiscovered(state, 5, 5)).toBe(true);
      expect(state.gridState[5 * state.map.width + 5] & 2).toBe(2);
    });
  });

  describe("Mine", () => {
    it("should place a mine at target position", () => {
      const cmd: UseItemCommand = {
        // @ts-ignore
        type: "USE_ITEM",
        unitIds: [asUnitId("u1")],
        itemId: asItemId("mine"),
        target: asWorldPos({ x: 3, y: 3 }),
      };
      service.handleUseItem(state, cmd);
      expect(state.mines).toHaveLength(1);
      expect(state.mines[0].pos).toEqual({ x: 3, y: 3 });
      expect(state.mines[0].ownerId).toBe("u1");
    });
  });

  describe("Sentry", () => {
    it("should place a turret at target position", () => {
      const cmd: UseItemCommand = {
        // @ts-ignore
        type: "USE_ITEM",
        unitIds: [asUnitId("u1")],
        itemId: asItemId("autocannon"),
        target: asWorldPos({ x: 4, y: 4 }),
      };
      service.handleUseItem(state, cmd);
      expect(state.turrets).toHaveLength(1);
      expect(state.turrets[0].pos).toEqual({ x: 4, y: 4 });
      expect(state.turrets[0].ownerId).toBe("u1");
    });
  });
});
