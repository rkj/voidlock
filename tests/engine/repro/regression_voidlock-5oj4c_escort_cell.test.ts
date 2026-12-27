import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { MissionType } from "@src/shared/types";

describe("voidlock-5oj4c [A33]: only the VIP completes the escort", () => {
  it("does not collect the escort objective from the extraction cell", () => {
    const engine = makeEngine({
      map: makeFloorMap(30, 1, {
        spawnPoints: [],
        squadSpawn: { x: 0, y: 0 },
        extraction: { x: 1, y: 0 },
      }),
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
      missionType: MissionType.EscortVIP,
    });
    const vip = engine
      .getRawState()
      .units.find((u) => u.archetypeId === "vip");
    expect(vip).toBeDefined();
    if (!vip) return;
    // Out of rescue range
    engine.updateUnit(vip.id, { pos: { x: 29.5, y: 0.5 } });
    const soldier = engine
      .getRawState()
      .units.find((u) => u.archetypeId !== "vip");
    expect(soldier).toBeDefined();
    if (!soldier) return;
    engine.updateUnit(soldier.id, { pos: { x: 1.5, y: 0.5 } });
    engine.update(96);

    const state = engine.getRawState();
    const escort = state.objectives.find((o) => o.kind === "Escort");
    expect(escort?.state).toBe("Pending");
    expect(
      state.units.find((u) => u.id === soldier.id)?.channeling?.action,
    ).not.toBe("Collect");
  });
});
