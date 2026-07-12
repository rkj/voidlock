import { describe, it, expect, vi, beforeEach } from "vitest";
import { GlobalCommandRegistry } from "@src/engine/managers/commands/GlobalCommandRegistry";
import { DeployUnitHandler } from "@src/engine/managers/commands/handlers/global/DeployUnitHandler";
import { UndeployUnitHandler } from "@src/engine/managers/commands/handlers/global/UndeployUnitHandler";
import { ToggleDebugOverlayHandler } from "@src/engine/managers/commands/handlers/global/ToggleDebugOverlayHandler";
import { ToggleLosOverlayHandler } from "@src/engine/managers/commands/handlers/global/ToggleLosOverlayHandler";
import { DebugForceWinHandler } from "@src/engine/managers/commands/handlers/global/DebugForceWinHandler";
import { DebugForceLoseHandler } from "@src/engine/managers/commands/handlers/global/DebugForceLoseHandler";
import { StartMissionHandler } from "@src/engine/managers/commands/handlers/global/StartMissionHandler";
import { GlobalUseItemHandler } from "@src/engine/managers/commands/handlers/global/GlobalUseItemHandler";
import {
  CommandType,
  GameState,
  Unit,
  Command,
} from "@src/shared/types";
import { createMockGameState } from "@src/engine/tests/utils/MockFactory";
import type { UnitManager } from "@src/engine/managers/UnitManager";
import type { IDirector } from "@src/engine/interfaces/IDirector";

describe("Global Command Handlers & Registry", () => {
  let registry: GlobalCommandRegistry;
  let mockUnitManager: UnitManager;
  let mockDirector: IDirector;
  let state: GameState;

  beforeEach(() => {
    registry = new GlobalCommandRegistry();
    mockUnitManager = {
      executeCommand: vi.fn((params) => {
        return { ...params.unit, aiEnabled: true };
      }),
    } as unknown as UnitManager;
    mockDirector = {
      handleUseItem: vi.fn(),
    } as unknown as IDirector;

    // Register all global handlers
    registry.register(new DeployUnitHandler());
    registry.register(new UndeployUnitHandler());
    registry.register(new ToggleDebugOverlayHandler());
    registry.register(new ToggleLosOverlayHandler());
    registry.register(new DebugForceWinHandler());
    registry.register(new DebugForceLoseHandler());
    // @ts-ignore
    registry.register(new StartMissionHandler(mockUnitManager));
    registry.register(new GlobalUseItemHandler(mockDirector, mockUnitManager));

    state = createMockGameState({});
    state.settings = {
      debugOverlayEnabled: false,
      losOverlayEnabled: false,
    } as any;
  });

  describe("ToggleDebugOverlayHandler", () => {
    it("should set debugOverlayEnabled in state settings to the passed value", () => {
      const cmd = { type: CommandType.TOGGLE_DEBUG_OVERLAY, enabled: true } as any;
      registry.handle(state, cmd);
      expect(state.settings.debugOverlayEnabled).toBe(true);

      const cmdFalse = { type: CommandType.TOGGLE_DEBUG_OVERLAY, enabled: false } as any;
      registry.handle(state, cmdFalse);
      expect(state.settings.debugOverlayEnabled).toBe(false);
    });
  });

  describe("ToggleLosOverlayHandler", () => {
    it("should set losOverlayEnabled in state settings to the passed value", () => {
      const cmd = { type: CommandType.TOGGLE_LOS_OVERLAY, enabled: true } as any;
      registry.handle(state, cmd);
      expect(state.settings.losOverlayEnabled).toBe(true);

      const cmdFalse = { type: CommandType.TOGGLE_LOS_OVERLAY, enabled: false } as any;
      registry.handle(state, cmdFalse);
      expect(state.settings.losOverlayEnabled).toBe(false);
    });
  });

  describe("DebugForceWinHandler & DebugForceLoseHandler", () => {
    it("should force victory status on state", () => {
      const cmd = { type: CommandType.DEBUG_FORCE_WIN };
      // @ts-ignore
      registry.handle(state, cmd);
      expect(state.status).toBe("Won");
    });

    it("should force defeat status on state", () => {
      const cmd = { type: CommandType.DEBUG_FORCE_LOSE };
      // @ts-ignore
      registry.handle(state, cmd);
      expect(state.status).toBe("Lost");
    });
  });

  describe("UndeployUnitHandler", () => {
    it("should undeploy unit if found", () => {
      state.units = [{ id: "u1", isDeployed: true } as any];
      const cmd = { type: CommandType.UNDEPLOY_UNIT, unitId: "u1" } as any;

      registry.handle(state, cmd);
      expect(state.units[0].isDeployed).toBe(false);
    });
  });

  describe("DeployUnitHandler", () => {
    it("should deploy unit if spawn location is valid", () => {
      state.units = [{ id: "u1", isDeployed: false, pos: { x: 0, y: 0 }, visualJitter: { x: 0, y: 0 } } as any];
      state.map = {
        width: 10,
        height: 10,
        cells: [{ x: 2, y: 2, type: "Floor" }],
        squadSpawn: { x: 2.5, y: 2.5 },
      } as any;

      const cmd = { type: CommandType.DEPLOY_UNIT, unitId: "u1", target: { x: 2.5, y: 2.5 } } as any;
      registry.handle(state, cmd);

      expect(state.units[0].isDeployed).toBe(true);
      expect(state.units[0].pos).toEqual({ x: 2.5, y: 2.5 });
    });
  });

  describe("StartMissionHandler", () => {
    it("should mark all units deployed and set status to Playing", () => {
      state.units = [{ id: "u1", archetypeId: "assault", isDeployed: false, aiEnabled: true } as any];
      const cmd = { type: CommandType.START_MISSION };

      // @ts-ignore
      registry.handle(state, cmd);
      expect(state.status).toBe("Playing");
      expect(state.units[0].isDeployed).toBe(true);
    });
  });

  describe("GlobalUseItemHandler", () => {
    it("should call director handler for global items with empty unitIds", () => {
      state.squadInventory = { medkit: 1 };
      const cmd = {
        type: CommandType.USE_ITEM,
        itemId: "medkit",
        unitIds: [],
        targetUnitId: "u1",
      } as any;

      registry.handle(state, cmd);
      expect(mockDirector.handleUseItem).toHaveBeenCalledWith(state, cmd);
      expect(state.squadInventory.medkit).toBe(0);
    });
  });
});
