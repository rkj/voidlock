import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { MissionType } from "@src/shared/types";

function setup() {
  const engine = makeEngine({
    map: makeFloorMap(24, 1, {
      spawnPoints: [],
      squadSpawn: { x: 0, y: 0 },
      extraction: { x: 1, y: 0 },
    }),
    squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    missionType: MissionType.EscortVIP,
  });
  const vip = engine.getRawState().units.find((u) => u.archetypeId === "vip");
  if (!vip) throw new Error("no VIP spawned");
  engine.updateUnit(vip.id, { pos: { x: 23.5, y: 0.5 } });
  return { engine, vipId: vip.id };
}

describe("voidlock-ncgne [A34]: an unrescued VIP cannot keep a mission running", () => {
  it("loses once the last soldier is dead", () => {
    const { engine } = setup();
    const soldier = engine
      .getRawState()
      .units.find((u) => u.archetypeId !== "vip");
    if (!soldier) throw new Error("no soldier spawned");
    engine.updateUnit(soldier.id, { hp: 0 });
    engine.update(96);

    expect(engine.getRawState().status).toBe("Lost");
  });

  it("sends the squad to the VIP instead of leaving without them", () => {
    const { engine, vipId } = setup();
    engine.update(120000);

    const state = engine.getRawState();
    expect(state.units.find((u) => u.id === vipId)?.state).toBe("Extracted");
    expect(state.status).toBe("Won");
  });
});
