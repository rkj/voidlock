import { describe, it, expect, vi, beforeEach } from "vitest";
import { CommandHandler } from "@src/engine/managers/CommandHandler";
import { CommandType, GameState, Command } from "@src/shared/types";
import { createMockGameState } from "@src/engine/tests/utils/MockFactory";
import { Director } from "@src/engine/Director";
import { UnitManager } from "@src/engine/managers/UnitManager";

describe("Regression voidlock-tk78a: Deployment command whitelist gating", () => {
  let handler: CommandHandler;
  let mockDirector: Director;
  let mockUnitManager: UnitManager;
  let state: GameState;

  beforeEach(() => {
    mockDirector = {} as unknown as Director;
    mockUnitManager = {
      executeCommand: vi.fn(),
    } as unknown as UnitManager;
    handler = new CommandHandler(mockUnitManager, mockDirector);
    state = createMockGameState({});
  });

  it("should permit DEPLOY_UNIT command during Deployment status", () => {
    state.status = "Deployment";
    const cmd: Command = {
      type: CommandType.DEPLOY_UNIT,
      unitId: "u1",
      pos: { x: 2, y: 2 },
    } as any;

    // Spy/mock registry handler
    const spy = vi.spyOn((handler as any).registry, "handle").mockImplementation(() => {});
    
    handler.applyCommand(state, cmd);

    expect(spy).toHaveBeenCalledWith(state, cmd);
    spy.mockRestore();
  });

  it("should reject MOVE_TO command during Deployment status", () => {
    state.status = "Deployment";
    const cmd: Command = {
      type: CommandType.MOVE_TO,
      unitIds: ["u1"],
      target: { x: 3, y: 3 },
    } as any;

    // Spy/mock registry handler
    const spy = vi.spyOn((handler as any).registry, "handle").mockImplementation(() => {});
    
    handler.applyCommand(state, cmd);

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("should permit MOVE_TO command during Playing status", () => {
    state.status = "Playing";
    const cmd: Command = {
      type: CommandType.MOVE_TO,
      unitIds: ["u1"],
      target: { x: 3, y: 3 },
    } as any;

    // Spy/mock registry handler
    const spy = vi.spyOn((handler as any).registry, "handle").mockImplementation(() => {});
    
    handler.applyCommand(state, cmd);

    expect(spy).toHaveBeenCalledWith(state, cmd);
    spy.mockRestore();
  });
});
