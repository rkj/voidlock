import { describe, it, expect, beforeEach } from "vitest";
import { MissionManager } from "@src/engine/managers/MissionManager";
import {
  MissionType,
  GameState,
  UnitState,
  Cell,
  CellType,
  EnemyType,
} from "@src/shared/types";
import { PRNG } from "@src/shared/PRNG";
import {
  createMockGameState,
  createMockUnit,
} from "@src/engine/tests/utils/MockFactory";
import { EnemyManager } from "@src/engine/managers/EnemyManager";
import { MovementManager } from "@src/engine/managers/MovementManager";

import { asUnitId } from "@src/shared/types/ids";
describe("MissionManager", () => {
  let missionManager: MissionManager;
  let prng: PRNG;
  let state: GameState;
  let enemyManager: EnemyManager;

  beforeEach(() => {
    prng = new PRNG(12345);
    state = createMockGameState();
    // EnemyManager needs some dependencies but for MissionManager setup we might just need a mock or simple instance
    enemyManager = new EnemyManager({} as any);
  });

  describe("setupMission", () => {
    it("should setup RecoverIntel mission with 3 objectives", () => {
      missionManager = new MissionManager(MissionType.RecoverIntel, prng);
      const map = {
        width: 20,
        height: 20,
        cells: [] as Cell[],
        extraction: { x: 0, y: 0 },
      };
      // Fill map with floors
      for (let x = 0; x < 20; x++) {
        for (let y = 0; y < 20; y++) {
          map.cells.push({ x, y, type: CellType.Floor });
        }
      }

      missionManager.setupMission({ state, map, enemyManager });

      const recoverObjectives = state.objectives.filter(
        (o) => o.kind === "Recover",
      );
      expect(recoverObjectives.length).toBe(3);
      expect(state.objectives.every((o) => o.state === "Pending")).toBe(true);
    });

    it("should limit RecoverIntel to 3 Data Disks even if map has existing ones", () => {
      missionManager = new MissionManager(MissionType.RecoverIntel, prng);
      const map = {
        width: 10,
        height: 10,
        cells: [] as Cell[],
        extraction: { x: 0, y: 0 },
        objectives: [
          { id: "map-obj-1", kind: "Recover", targetCell: { x: 1, y: 1 } },
          { id: "map-obj-2", kind: "Recover", targetCell: { x: 1, y: 2 } },
        ],
      };
      for (let x = 0; x < 10; x++) {
        for (let y = 0; y < 10; y++) {
          map.cells.push({ x, y, type: CellType.Floor });
        }
      }

      // @ts-ignore
      missionManager.setupMission({ state, map, enemyManager });

      const recoverObjectives = state.objectives.filter(o => o.kind === "Recover");
      expect(recoverObjectives.length).toBe(3);
      expect(state.objectives.some(o => o.id === "map-obj-1")).toBe(true);
      expect(state.objectives.some(o => o.id === "map-obj-2")).toBe(true);
      expect(state.objectives.some(o => o.id === "intel-0")).toBe(true);
    });

    it("should handle map with too many Data Disks by capping to 3", () => {
      missionManager = new MissionManager(MissionType.RecoverIntel, prng);
      const map = {
        width: 10,
        height: 10,
        cells: [] as Cell[],
        extraction: { x: 0, y: 0 },
        objectives: [
          { id: "map-obj-1", kind: "Recover", targetCell: { x: 1, y: 1 } },
          { id: "map-obj-2", kind: "Recover", targetCell: { x: 1, y: 2 } },
          { id: "map-obj-3", kind: "Recover", targetCell: { x: 1, y: 3 } },
          { id: "map-obj-4", kind: "Recover", targetCell: { x: 1, y: 4 } },
        ],
      };
      for (let x = 0; x < 10; x++) {
        for (let y = 0; y < 10; y++) {
          map.cells.push({ x, y, type: CellType.Floor });
        }
      }

      // @ts-ignore
      missionManager.setupMission({ state, map, enemyManager });

      const recoverObjectives = state.objectives.filter(o => o.kind === "Recover");
      expect(recoverObjectives.length).toBe(3);
      expect(state.objectives.some(o => o.id === "map-obj-4")).toBe(false);
    });

    it("should setup DestroyHive mission", () => {
      missionManager = new MissionManager(MissionType.DestroyHive, prng);
      const map = {
        width: 20,
        height: 20,
        cells: [] as Cell[],
        extraction: { x: 0, y: 0 },
      };
      // Fill map with floors and rooms
      for (let x = 0; x < 20; x++) {
        for (let y = 0; y < 20; y++) {
          map.cells.push({ x, y, type: CellType.Floor, roomId: "room-1" });
        }
      }

      missionManager.setupMission({ state, map, enemyManager });

      expect(state.enemies.some((e) => e.type === EnemyType.Hive)).toBe(true);
      expect(state.objectives.some((o) => o.kind === "Kill")).toBe(true);
    });
  });

  describe("checkWinLoss", () => {
    it("should win RecoverIntel if all objectives completed and units extracted", () => {
      missionManager = new MissionManager(MissionType.RecoverIntel, prng);
      state.objectives = [
        // @ts-ignore
        { id: "1", kind: "Recover", state: "Completed" },
        // @ts-ignore
        { id: "2", kind: "Recover", state: "Completed" },
        // @ts-ignore
        { id: "3", kind: "Recover", state: "Completed" },
      ];
      state.units = [createMockUnit({ state: UnitState.Extracted })];

      missionManager.checkWinLoss(state);
      expect(state.status).toBe("Won");
    });

    it("should win RecoverIntel if all objectives completed even if squad wiped", () => {
      missionManager = new MissionManager(MissionType.RecoverIntel, prng);
      // @ts-ignore
      state.objectives = [{ id: "1", kind: "Recover", state: "Completed" }];
      state.units = [createMockUnit({ state: UnitState.Dead })];

      missionManager.checkWinLoss(state);
      expect(state.status).toBe("Won");
    });

    it("should win DestroyHive if Hive killed and units extracted", () => {
      missionManager = new MissionManager(MissionType.DestroyHive, prng);
      // @ts-ignore
      state.objectives = [{ id: "obj-hive", kind: "Kill", state: "Completed" }];
      state.units = [createMockUnit({ state: UnitState.Extracted })];

      missionManager.checkWinLoss(state);
      expect(state.status).toBe("Won");
    });

    it("should win ExtractArtifacts if artifact recovered and unit extracted", () => {
      missionManager = new MissionManager(MissionType.ExtractArtifacts, prng);
      // @ts-ignore
      state.objectives = [{ id: "obj-1", kind: "Recover", state: "Completed" }];
      state.units = [createMockUnit({ id: asUnitId("u1"), state: UnitState.Extracted })];

      missionManager.checkWinLoss(state);
      expect(state.status).toBe("Won");
    });

    it("should lose ExtractArtifacts if artifact recovered but no one extracted", () => {
      missionManager = new MissionManager(MissionType.ExtractArtifacts, prng);
      // @ts-ignore
      state.objectives = [{ id: "obj-1", kind: "Recover", state: "Completed" }];
      state.units = [createMockUnit({ id: asUnitId("u1"), state: UnitState.Dead })];

      missionManager.checkWinLoss(state);
      expect(state.status).toBe("Lost");
    });

    it("should win Default mission if no objectives and unit extracted", () => {
      missionManager = new MissionManager(MissionType.Default, prng);
      state.objectives = [];
      state.units = [createMockUnit({ id: asUnitId("u1"), state: UnitState.Extracted })];

      missionManager.checkWinLoss(state);
      expect(state.status).toBe("Won");
    });
  });
});
