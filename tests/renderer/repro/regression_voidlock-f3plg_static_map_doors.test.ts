// @vitest-environment jsdom
/**
 * Importing a static map keeps its doors, in today's format and in the old
 * one with a door id on each cell (voidlock-f3plg).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { newApp, closeApp } from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

const cells = Array.from({ length: 36 }, (_, i) => ({
  x: i % 6,
  y: Math.floor(i / 6),
  type: "Floor",
}));

const door = {
  id: "d1",
  segment: [{ x: 2, y: 0 }, { x: 3, y: 0 }],
  orientation: "Vertical",
  state: "Locked",
  hp: 50,
  maxHp: 50,
  openDuration: 2,
};

async function importMap(map: object) {
  app = await newApp();
  const setup = app.registry.missionSetupManager;
  vi.spyOn(app.registry.modalService, "alert").mockResolvedValue();
  await setup.loadStaticMap(JSON.stringify(map));
  return setup.currentStaticMapData;
}

describe("voidlock-f3plg: static map import keeps doors", () => {
  it("keeps the doors the file declares", async () => {
    const map = await importMap({ width: 6, height: 6, cells, doors: [door] });
    expect(map?.doors).toEqual([door]);
  });

  it("builds doors from the door ids of an old map", async () => {
    const legacy = cells.map((c) => (c.y === 1 && (c.x === 2 || c.x === 3) ? { ...c, doorId: "old" } : c));
    const map = await importMap({ width: 6, height: 6, cells: legacy });

    expect(map?.doors?.map((d) => ({ id: d.id, segment: d.segment, orientation: d.orientation }))).toEqual([
      { id: "old", segment: [{ x: 2, y: 1 }, { x: 3, y: 1 }], orientation: "Horizontal" },
    ]);
    expect(map?.cells.some((c) => "doorId" in c)).toBe(false);
  });
});
