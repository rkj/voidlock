/**
 * A soldier busy with a timed action shoots back, and the action goes on
 * (voidlock-ellua). Three soldiers extracting beside two Xeno-Mites used to
 * stand and be eaten.
 */
import { describe, it, expect } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import type { MapDefinition } from "@src/shared/types";
import {
  CellType,
  CommandType,
  EnemyType,
  UnitState,
} from "@src/shared/types";
import { EnemyArchetypeLibrary } from "@src/content/libraries";
import { asEnemyId, asItemId, asLootId, asUnitId } from "@src/shared/types/ids";
import { createMockEnemy } from "@tests/helpers/MockFactory";

const EXTRACTION = { x: 1, y: 1 };

const map: MapDefinition = {
  width: 6,
  height: 3,
  cells: [],
  squadSpawn: { x: 1, y: 1 },
  extraction: EXTRACTION,
};
for (let y = 0; y < 3; y++) {
  for (let x = 0; x < 6; x++) {
    map.cells.push({ x, y, type: CellType.Floor });
  }
}

function start(seed: number, soldiers: number, medkits = 0) {
  const ids = Array.from({ length: soldiers }, (_, i) => asUnitId(`s${i}`));
  const engine = new CoreEngine({
    map,
    seed,
    squadConfig: {
      soldiers: ids.map((id) => ({ id, archetypeId: "assault" })),
      inventory: { medkit: medkits },
    },
    agentControlEnabled: true,
    debugOverlayEnabled: false,
    baseEnemyCount: 0,
    enemyGrowthPerMission: 0,
  });
  engine.clearEnemies();
  engine.applyCommand({ type: CommandType.STOP, unitIds: ids });
  return { engine, ids };
}

function addMites(engine: CoreEngine, count: number, x = 2.5) {
  const mite = EnemyArchetypeLibrary[EnemyType.XenoMite];
  for (let i = 0; i < count; i++) {
    engine.addEnemy(
      createMockEnemy({
        id: asEnemyId(`mite-${i}`),
        type: EnemyType.XenoMite,
        pos: { x, y: 1.5 },
        hp: mite.hp,
        maxHp: mite.hp,
        damage: mite.damage,
        fireRate: mite.fireRate,
        accuracy: mite.accuracy,
        attackRange: mite.attackRange,
        speed: mite.speed,
      }),
    );
  }
}

function run(engine: CoreEngine, ms: number) {
  for (let t = 0; t < ms; t += 16) engine.update(16);
  return engine.getState();
}

describe("voidlock-ellua: a channelling soldier defends themself", () => {
  it.each([1, 2, 3, 4, 5])(
    "seed %i: three extracting soldiers shoot two mites and all get out",
    (seed) => {
      const { engine, ids } = start(seed, 3);
      engine.applyCommand({ type: CommandType.EXTRACT, unitIds: ids });
      run(engine, 100);
      addMites(engine, 2);

      const end = run(engine, 12000);

      expect(end.enemies.filter((e) => e.hp > 0)).toHaveLength(0);
      expect(end.units.map((u) => u.state)).toEqual(
        ids.map(() => UnitState.Extracted),
      );
    },
  );

  it("fires while still channelling, and on a squadmate's attacker", () => {
    const { engine, ids } = start(1, 2);
    engine.applyCommand({ type: CommandType.EXTRACT, unitIds: [ids[0]] });
    run(engine, 100);
    addMites(engine, 1, 2.5);

    const during = run(engine, 200);

    expect(during.units[0].state).toBe(UnitState.Channeling);
    expect(during.units[0].lastAttackTime).toBeDefined();
  });

  it("shoots back while using a medkit", () => {
    const { engine, ids } = start(1, 1, 1);
    engine.applyCommand({
      type: CommandType.USE_ITEM,
      unitIds: ids,
      itemId: asItemId("medkit"),
    });
    run(engine, 100);
    addMites(engine, 1);

    const during = run(engine, 200);

    expect(during.units[0].state).toBe(UnitState.Channeling);
    expect(during.units[0].lastAttackTime).toBeDefined();
  });

  it("keeps a player's pickup going while an alien hits them", () => {
    const { engine, ids } = start(1, 1);
    const raw = engine.getRawState();
    raw.loot = [
      { id: "crate", itemId: "scrap_crate", pos: { x: 1.5, y: 1.5 } },
    ];
    engine.applyCommand({
      type: CommandType.PICKUP,
      unitIds: ids,
      lootId: asLootId("crate"),
    });
    run(engine, 100);
    expect(engine.getState().units[0].channeling?.action).toBe("Pickup");
    // In the soldier's own cell, where its bite cannot miss
    addMites(engine, 1, 1.5);

    const end = run(engine, 6000);

    expect(end.units[0].hp).toBeLessThan(100);
    expect(end.loot?.some((l) => l.id === "crate")).toBe(false);
  });
});
