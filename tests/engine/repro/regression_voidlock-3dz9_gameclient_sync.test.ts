import { asUnitId } from "@src/shared/types/ids";
import { describe, it, expect, vi, afterEach } from "vitest";
import { GameClient } from "@src/client/GameClient";
import {
  CommandType,
  MapDefinition,
  MapGeneratorType,
  MoveCommand,
  SquadConfig,
  EngineMode,
  CommandLogEntry,
  MapGenerationConfig,
} from "@src/shared/types";
import { MapFactory as MapGenerator } from "@src/engine/map/MapFactory";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { asWorldPos } from "@src/shared/types/geometry";

// Mock Worker
const postMessageMock = vi.fn();
const terminateMock = vi.fn();

class MockWorker {
  onmessage: any = null;
  postMessage = postMessageMock;
  terminate = terminateMock;
}

vi.stubGlobal("Worker", MockWorker);

// Mock MapGeneratorFactory
const mockMapGeneratorFactory = (config: MapGenerationConfig) => {
  const generator = new MapGenerator(config);
  generator.generate = vi
    .fn()
    .mockReturnValue({ width: 10, height: 10, cells: [] });
  generator.load = vi
    .fn()
    .mockImplementation((data) => data || { width: 10, height: 10, cells: [] });
  return generator;
};

describe("Regression 3dz9: GameClient startTime Synchronization", () => {
  const mockMap: MapDefinition = { width: 10, height: 10, cells: [] };
  const defaultSquad: SquadConfig = {
    soldiers: [{ archetypeId: "assault" }],
    inventory: {},
  };

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("should synchronize startTime when initialized with commandLog", () => {
    vi.useFakeTimers();
    const provider = new MockStorageProvider();
    const client = new GameClient(mockMapGeneratorFactory, provider);

    const commandLog: CommandLogEntry[] = [
      { tick: 1000, command: { type: CommandType.STOP, unitIds: [] } },
      { tick: 5000, command: { type: CommandType.STOP, unitIds: [] } },
    ];

    // Mock localStorage
    const storage: Record<string, string> = {};
    const mockLocalStorage = {
      setItem: vi.fn((key, value) => {
        storage[key] = value;
      }),
      getItem: vi.fn((key) => storage[key] || null),
      removeItem: vi.fn((key) => {
        delete storage[key];
      }),
    };
    vi.stubGlobal("localStorage", mockLocalStorage);

    // Initial time is 10000
    vi.setSystemTime(10000);

    client.init({
      seed: 123,
      mapGeneratorType: MapGeneratorType.Procedural,
      map: mockMap,
      agentControlEnabled: true,
      debugOverlayEnabled: false,
      fogOfWarEnabled: true,
      // @ts-ignore
      unitStyle: defaultSquad,
      themeId: "Default" as any,
      // @ts-ignore
      squadConfig: 16,
      // @ts-ignore
      missionType: 16,
      // @ts-ignore
      allowTacticalPause: 3,
      startPaused: false,
      startingThreatLevel: 0,
      enemyGrowthPerMission: 1.0,
      // @ts-ignore
      missionDepth: false,
      // @ts-ignore
      nodeType: true,
      campaignNodeId: EngineMode.Simulation,
      // @ts-ignore
      startingPoints: commandLog
    });

    // Advance time by 200ms (to 10200)
    vi.advanceTimersByTime(200);

    const cmd: MoveCommand = {
      type: CommandType.MOVE_TO,
      unitIds: [asUnitId("u1")],
      target: asWorldPos({ x: 1, y: 1 }),
    };
    client.applyCommand(cmd);

    // Simulate authoritative update from engine
    (client as any).worker.onmessage({
      data: {
        type: "STATE_UPDATE",
        payload: {
          t: 5200,
          settings: { mode: EngineMode.Simulation },
          commandLog: [...commandLog, { tick: 5200, command: cmd }],
        },
      },
    });

    // If startTime was correctly synchronized, the new command's tick should be 5000 + 200 = 5200
    const replay = client.getReplayData();
    const lastCommand = replay?.commands[replay.commands.length - 1];
    expect(lastCommand?.t).toBe(5200);

    // Verify the storage provider also has the correct tick
    const log = provider.load<CommandLogEntry[]>("voidlock_mission_log");
    expect(log![log!.length - 1].tick).toBe(5200);

    // Verify commandStream was initialized from commandLog
    expect(replay?.commands.length).toBe(3);
    expect(replay?.commands[0].t).toBe(1000);
    expect(replay?.commands[1].t).toBe(5000);
  });
});
