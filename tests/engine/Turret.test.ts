import { asEnemyId, asItemId } from "@src/shared/types/ids";
import { describe, it, expect } from "vitest";
import {
  MapDefinition,
  SquadConfig,
  CommandType,
  EnemyType,
} from "@src/shared/types";
import { asWorldPos } from "@src/shared/types/geometry";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { makeEngine } from "@tests/helpers/EngineFactory";

describe("Turret (Auto Cannon)", () => {
  const mockMap: MapDefinition = makeFloorMap(5, 5, {
    spawnPoints: [{ id: "spawn-1", pos: { x: 4, y: 4 }, radius: 1 }],
    squadSpawn: { x: 0, y: 0 },
    extraction: undefined,
  });

  const squadConfig: SquadConfig = {
    soldiers: [
      { id: "s1", archetypeId: "scout", hp: 100, maxHp: 100, soldierAim: 80 },
    ],
    inventory: { sentry_mk1: 1 },
  };

  it("should be deployable and automatically shoot enemies", () => {
    const engine = makeEngine({
      map: mockMap,
      squadConfig,
      agentControlEnabled: false,
    });
    const state = engine.getState();
    const unit = state.units[0];

    expect(state.squadInventory["sentry_mk1"]).toBe(1);

    // Command to use sentry at (2, 2)
    engine.applyCommand({
      type: CommandType.USE_ITEM,
      unitIds: [unit.id],
      itemId: asItemId("sentry_mk1"),
      target: asWorldPos({ x: 2, y: 2 }),
    });

    // Run engine until unit moves to (2, 2) and finishes channeling
    let deployed = false;
    for (let i = 0; i < 200; i++) {
      engine.update(100);
      if (engine.getState().turrets.length > 0) {
        deployed = true;
        break;
      }
    }
    expect(deployed).toBe(true);

    const newState = engine.getState();
    expect(newState.squadInventory["sentry_mk1"]).toBe(0);
    expect(newState.turrets.length).toBe(1);
    expect(newState.turrets[0].pos).toEqual({ x: 2, y: 2 });

    // --- Shooting Test ---

    // Disable unit shooting to ensure turret is the one shooting
    engine.applyCommand({
      type: CommandType.SET_ENGAGEMENT,
      unitIds: [unit.id],
      mode: "IGNORE",
    });

    // Add an enemy at (3, 3) with high HP to survive both unit and turret for a bit
    // @ts-ignore
    engine.addEnemy({
      id: asEnemyId("e1"),
      pos: { x: 3.5, y: 3.5 },
      hp: 1000,
      maxHp: 1000,
      type: EnemyType.Grunt,
      damage: 10,
      fireRate: 1000,
      accuracy: 50,
      attackRange: 1,
      speed: 10,
      difficulty: 1,
    });

    // Run engine to trigger shooting
    // Sentry Mk1 has 500ms fire rate. 2 seconds should be enough for multiple shots.
    engine.update(2000);

    const finalState = engine.getState();
    expect(finalState.enemies.length).toBe(1);
    expect(finalState.enemies[0].hp).toBeLessThan(1000);
    expect(finalState.attackEvents?.length).toBeGreaterThan(0);
    const turretEvent = finalState.attackEvents?.find((e) =>
      e.attackerId.startsWith("turret-"),
    );
    expect(turretEvent).toBeDefined();
  });
});
