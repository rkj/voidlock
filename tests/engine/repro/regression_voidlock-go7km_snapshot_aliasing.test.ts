import { asEnemyId } from "@src/shared/types/ids";
import { describe, it, expect, beforeEach } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import {
  MapDefinition,
  CellType,
  SquadConfig,
  UnitState,
  EnemyType,
} from "@src/shared/types";

describe("Regression voidlock-go7km: Snapshot object aliasing", () => {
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
      inventory: {},
    };
    engine = new CoreEngine({
      map,
      seed: 123,
      squadConfig,
      skipDeployment: true,
      debugSnapshots: true,
      debugSnapshotInterval: 1, // Snapshot every tick
    });
  });

  it("should deep copy unit and enemy objects to prevent snapshot pollution in engine.snapshots", () => {
    // 1. Add active unit and enemy
    engine.clearUnits();
    engine.addUnit({
      id: "u1",
      pos: { x: 1.5, y: 1.5 },
      hp: 100,
      maxHp: 100,
      state: UnitState.Idle,
      stats: { speed: 10, attackRange: 5 } as any,
      aiEnabled: false,
      commandQueue: [],
      isDeployed: true,
    } as any);

    // @ts-ignore
    engine.addEnemy({
      id: asEnemyId("e1"),
      pos: { x: 2.5, y: 2.5 },
      hp: 80,
      maxHp: 80,
      type: EnemyType.Grunt,
      damage: 10,
      fireRate: 1000,
      accuracy: 50,
      attackRange: 5,
      speed: 0,
      difficulty: 1,
    });

    // Run one update tick to trigger debug snapshot capture
    engine.update(50);

    const snapshots = (engine as any).snapshots;
    expect(snapshots.length).toBeGreaterThan(0);

    const snapshot = snapshots[0];
    const snapshotUnit = snapshot.units.find((u: any) => u.id === "u1");
    const snapshotEnemy = snapshot.enemies.find((e: any) => e.id === "e1");

    expect(snapshotUnit?.hp).toBe(100);
    expect(snapshotEnemy?.hp).toBe(80);

    // 2. Mutate the live state
    const liveState = engine.getRawState();
    liveState.units[0].hp = 50;
    liveState.enemies[0].hp = 10;

    // 3. Assert that snapshot values remain unchanged (no object aliasing)
    expect(snapshotUnit?.hp).toBe(100);
    expect(snapshotEnemy?.hp).toBe(80);
  });
});
