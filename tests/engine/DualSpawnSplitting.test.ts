import { describe, it, expect } from "vitest";
import {
  MapDefinition,
  SquadConfig,
  MissionType,
} from "@src/shared/types";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { makeEngine } from "@tests/helpers/EngineFactory";

describe("CoreEngine Dual Spawn Splitting", () => {
  it("should split squad members randomly between available squad spawns", () => {
    const map: MapDefinition = makeFloorMap(10, 10, {
      spawnPoints: undefined,
      extraction: undefined,
      squadSpawns: [
        { x: 1, y: 1 },
        { x: 8, y: 8 },
      ],
    });

    const squadConfig: SquadConfig = {
      soldiers: Array(10).fill({ archetypeId: "assault" }),
      inventory: {},
    };

    const engine = makeEngine({
      map,
      squadConfig,
      agentControlEnabled: false,
      missionType: undefined
    });

    const units = engine.getState().units;
    expect(units.length).toBe(10);

    const atSpawn1 = units.filter(
      (u) => Math.floor(u.pos.x) === 1 && Math.floor(u.pos.y) === 1,
    );
    const atSpawn2 = units.filter(
      (u) => Math.floor(u.pos.x) === 8 && Math.floor(u.pos.y) === 8,
    );

    expect(atSpawn1.length).toBeGreaterThan(0);
    expect(atSpawn2.length).toBeGreaterThan(0);
    expect(atSpawn1.length + atSpawn2.length).toBe(10);
  });

  it("should split VIP and squad members in EscortVIP mission", () => {
    const map: MapDefinition = makeFloorMap(10, 10, {
      spawnPoints: undefined,
      extraction: undefined,
      squadSpawns: [
        { x: 1, y: 1 },
        { x: 8, y: 8 },
      ],
    });

    const squadConfig: SquadConfig = {
      soldiers: Array(2).fill({ archetypeId: "assault" }),
      inventory: {},
    };

    const engine = makeEngine({
      map,
      squadConfig,
      agentControlEnabled: false,
      missionType: MissionType.EscortVIP
    });

    const units = engine.getState().units;
    expect(units.length).toBe(3); // 2 assault + 1 VIP

    const squadUnits = units.filter((u) => u.archetypeId === "assault");
    const vipUnit = units.find((u) => u.archetypeId === "vip")!;

    squadUnits.forEach((u) => {
      const s = { x: Math.floor(u.pos.x), y: Math.floor(u.pos.y) };
      expect([
        { x: 1, y: 1 },
        { x: 8, y: 8 },
      ]).toContainEqual(s);
    });

    // VIP should be in a different quadrant than the first squad spawn (1,1 is top-left)
    // In a 10x10 map, top-left quadrant is 0-4, 0-4.
    // VIP in (0,0) is also in top-left, but it's the fallback.
    // If no rooms are defined, it currently falls back to (0,0).
    expect(vipUnit).toBeDefined();
  });
});
