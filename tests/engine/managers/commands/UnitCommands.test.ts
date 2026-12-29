import { describe, it, expect, vi, beforeEach } from "vitest";
import { UnitCommandRegistry } from "@src/engine/managers/commands/UnitCommandRegistry";
import { MoveToHandler } from "@src/engine/managers/commands/handlers/MoveToHandler";
import { EscortUnitHandler } from "@src/engine/managers/commands/handlers/EscortUnitHandler";
import { OverwatchPointHandler } from "@src/engine/managers/commands/handlers/OverwatchPointHandler";
import { ExploreHandler } from "@src/engine/managers/commands/handlers/ExploreHandler";
import { SetEngagementHandler } from "@src/engine/managers/commands/handlers/SetEngagementHandler";
import { StopHandler } from "@src/engine/managers/commands/handlers/StopHandler";
import { ResumeAiHandler } from "@src/engine/managers/commands/handlers/ResumeAiHandler";
import { PickupHandler } from "@src/engine/managers/commands/handlers/PickupHandler";
import { ExtractHandler } from "@src/engine/managers/commands/handlers/ExtractHandler";
import { UseItemHandler } from "@src/engine/managers/commands/handlers/UseItemHandler";
import {
  CommandType,
  UnitState,
  Unit,
  GameState,
  EngagementPolicy,
} from "@src/shared/types";
import { createMockGameState } from "@tests/helpers/MockFactory";
import type { Pathfinder } from "@src/engine/Pathfinder";

import { asUnitId } from "@src/shared/types/ids";
describe("Unit Command Handlers & Registry", () => {
  let registry: UnitCommandRegistry;
  let mockPathfinder: Pathfinder;
  let state: GameState;
  let testUnit: Unit;

  beforeEach(() => {
    registry = new UnitCommandRegistry();
    mockPathfinder = {
      findPath: vi.fn(),
    } as unknown as Pathfinder;

    // Register all unit handlers
    registry.register(new MoveToHandler(mockPathfinder));
    registry.register(new EscortUnitHandler());
    registry.register(new OverwatchPointHandler());
    registry.register(new ExploreHandler());
    registry.register(new SetEngagementHandler());
    registry.register(new StopHandler());
    registry.register(new ResumeAiHandler());
    registry.register(new PickupHandler());
    registry.register(new ExtractHandler());
    registry.register(new UseItemHandler());

    state = createMockGameState({});
    testUnit = {
      id: "u1",
      hp: 100,
      maxHp: 100,
      pos: { x: 1.5, y: 1.5 },
      state: UnitState.Idle,
      aiEnabled: true,
      commandQueue: [],
      stats: { speed: 4 },
      visualJitter: { x: 0, y: 0 },
    } as unknown as Unit;
  });

  describe("MoveToHandler", () => {
    it("should initiate movement when a path is found", () => {
      vi.spyOn(mockPathfinder, "findPath").mockReturnValue([{ x: 2, y: 2 }]);
      const cmd = {
        type: CommandType.MOVE_TO,
        unitIds: ["u1"],
        target: { x: 2, y: 2 },
      };

      // @ts-ignore
      const result = registry.execute({ unit: testUnit, cmd, state, isManual: true });
      expect(result.state).toBe(UnitState.Moving);
      expect(result.path).toEqual([{ x: 2, y: 2 }]);
    });

    it("should set unit to Idle if target is same cell and path is empty", () => {
      vi.spyOn(mockPathfinder, "findPath").mockReturnValue([]);
      const cmd = {
        type: CommandType.MOVE_TO,
        unitIds: ["u1"],
        target: { x: 1, y: 1 },
      };

      // @ts-ignore
      const result = registry.execute({ unit: testUnit, cmd, state, isManual: true });
      expect(result.state).toBe(UnitState.Idle);
      expect(result.path).toBeUndefined();
    });
  });

  describe("EscortUnitHandler", () => {
    it("should disable AI and set active command", () => {
      const cmd = {
        type: CommandType.ESCORT_UNIT,
        unitIds: ["u1"],
        targetUnitId: "u2",
      };

      // @ts-ignore
      const result = registry.execute({ unit: testUnit, cmd, state, isManual: true });
      expect(result.aiEnabled).toBe(false);
      expect(result.activeCommand).toBe(cmd);
    });
  });

  describe("OverwatchPointHandler", () => {
    it("moves toward the Overwatch target with autonomous movement disabled", () => {
      vi.spyOn(mockPathfinder, "findPath").mockReturnValue([{ x: 4, y: 4 }]);
      const cmd = {
        type: CommandType.OVERWATCH_POINT,
        unitIds: ["u1"],
        target: { x: 4, y: 4 },
      };

      // @ts-ignore
      const result = registry.execute({ unit: testUnit, cmd, state, isManual: true });
      expect(result.aiProfile).toBe(testUnit.aiProfile);
      expect(result.activeCommand?.type).toBe(CommandType.OVERWATCH_POINT);
      expect(result.aiEnabled).toBe(false);
      expect(result.state).toBe(UnitState.Moving);
    });
  });

  describe("ExploreHandler", () => {
    it("should enable AI and clear path target", () => {
      testUnit.aiEnabled = false;
      testUnit.state = UnitState.Moving;
      testUnit.path = [{ x: 3, y: 3 }];
      const cmd = {
        type: CommandType.EXPLORE,
        unitIds: ["u1"],
      };

      // @ts-ignore
      const result = registry.execute({ unit: testUnit, cmd, state, isManual: true });
      expect(result.aiEnabled).toBe(true);
      expect(result.state).toBe(UnitState.Idle);
      expect(result.path).toBeUndefined();
    });
  });

  describe("SetEngagementHandler", () => {
    it("should update engagement policy to Manual policy", () => {
      const cmd = {
        type: CommandType.SET_ENGAGEMENT,
        unitIds: ["u1"],
        mode: "Defensive" as EngagementPolicy,
      };

      // @ts-ignore
      const result = registry.execute({ unit: testUnit, cmd, state, isManual: true });
      expect(result.engagementPolicy).toBe("Defensive");
      expect(result.engagementPolicySource).toBe("Manual");
    });
  });

  describe("StopHandler", () => {
    it("should clear command queue, path, active command, and disable AI", () => {
      testUnit.commandQueue = [{ type: CommandType.EXPLORE, unitIds: [asUnitId("u1")] }];
      testUnit.path = [{ x: 2, y: 2 }];
      testUnit.activeCommand = { type: CommandType.MOVE_TO, target: { x: 2, y: 2 } } as any;
      testUnit.state = UnitState.Channeling;
      testUnit.channeling = { action: "UseItem", remaining: 5, totalDuration: 10 };

      const cmd = {
        type: CommandType.STOP,
        unitIds: ["u1"],
      };

      // @ts-ignore
      const result = registry.execute({ unit: testUnit, cmd, state, isManual: true });
      expect(result.commandQueue).toEqual([]);
      expect(result.path).toBeUndefined();
      expect(result.aiEnabled).toBe(false);
      expect(result.channeling).toBeUndefined();
      expect(result.state).toBe(UnitState.Idle);
    });
  });

  describe("ResumeAiHandler", () => {
    it("should enable AI", () => {
      testUnit.aiEnabled = false;
      const cmd = {
        type: CommandType.RESUME_AI,
        unitIds: ["u1"],
      };

      // @ts-ignore
      const result = registry.execute({ unit: testUnit, cmd, state, isManual: true });
      expect(result.aiEnabled).toBe(true);
    });
  });

  describe("PickupHandler", () => {
    it("should move towards loot location if loot is present in state", () => {
      vi.spyOn(mockPathfinder, "findPath").mockReturnValue([{ x: 3, y: 3 }]);
      state.loot = [{ id: "loot1", pos: { x: 3.5, y: 3.5 }, type: "scrap" } as any];

      const cmd = {
        type: CommandType.PICKUP,
        unitIds: ["u1"],
        lootId: "loot1",
      };

      // @ts-ignore
      const result = registry.execute({ unit: testUnit, cmd, state, isManual: true });
      expect(result.state).toBe(UnitState.Moving);
      expect(result.activeCommand).toBe(cmd);
    });
  });

  describe("ExtractHandler", () => {
    it("should move towards extraction point if extraction is defined in map", () => {
      vi.spyOn(mockPathfinder, "findPath").mockReturnValue([{ x: 5, y: 5 }]);
      state.map.extraction = { x: 5, y: 5 };

      const cmd = {
        type: CommandType.EXTRACT,
        unitIds: ["u1"],
      };

      // @ts-ignore
      const result = registry.execute({ unit: testUnit, cmd, state, isManual: true });
      expect(result.state).toBe(UnitState.Moving);
      expect(result.activeCommand).toBe(cmd);
    });
  });

  describe("UseItemHandler", () => {
    it("should initiate channeling for medkit self-heal", () => {
      state.squadInventory = { medkit: 1 };
      const cmd = {
        type: CommandType.USE_ITEM,
        unitIds: ["u1"],
        itemId: "medkit",
      };

      // @ts-ignore
      const result = registry.execute({ unit: testUnit, cmd, state, isManual: true });
      expect(result.state).toBe(UnitState.Channeling);
      expect(result.channeling?.action).toBe("UseItem");
    });
  });
});
