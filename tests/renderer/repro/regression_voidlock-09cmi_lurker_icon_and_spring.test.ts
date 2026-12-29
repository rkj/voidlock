/**
 * The Lurker was drawn as the default circle and gave no sign when it sprang
 * (voidlock-09cmi). The icons of the other new enemies are checked here too:
 * what matters is that no two types share an outline.
 */
import { describe, it, expect } from "vitest";
import { UnitLayer } from "@src/renderer/visuals/UnitLayer";
import { EnemyCueLayer } from "@src/renderer/visuals/EnemyCueLayer";
import { EnemyType } from "@src/shared/types";
import { scene, state, enemy, CELL } from "../visuals/enemyScene";

/** The outline drawn for one enemy of a type, relative to its own position. */
function outline(type: EnemyType): string {
  const { shared, context, ctx } = scene();
  const pos = { x: 1.5, y: 1.5 };
  new UnitLayer(shared).draw(ctx, state({ enemies: [enemy("e1", type, pos)] }));
  const rel = (value: unknown) => Math.round((Number(value) - 1.5 * CELL) * 10);
  const path = [...context.moveTo.mock.calls, ...context.lineTo.mock.calls];
  const arcs = context.arc.mock.calls.map((call) => `arc ${Number(call[2])}`);
  return JSON.stringify([path.map(([x, y]) => [rel(x), rel(y)]), arcs]);
}

function cues(since: number, phase: "Waiting" | "Pursuing", visible?: number[]) {
  const { shared, context, ctx } = scene();
  const lurker = enemy("e1", EnemyType.Lurker, { x: 2.5, y: 1.5 }, {
    ambush: { phase, cell: { x: 2, y: 1 }, since },
  });
  new EnemyCueLayer(shared).draw(ctx, state({ t: 5000, enemies: [lurker] }, visible));
  return context.stroke.mock.calls.length;
}

describe("voidlock-09cmi: the Lurker on the map", () => {
  it("has an icon of its own, as do the other two new enemies", () => {
    const types = [
      EnemyType.XenoMite,
      EnemyType.WarriorDrone,
      EnemyType.SpitterAcid,
      EnemyType.PraetorianGuard,
      EnemyType.SwarmMelee,
      EnemyType.Hive,
      EnemyType.Lurker,
      EnemyType.AcidMarksman,
      EnemyType.BroodTender,
    ];
    expect(new Set(types.map(outline)).size).toBe(types.length);
  });

  it("keeps enough body to show inside its black edge when a cell is small", () => {
    const { shared, context, ctx } = scene();
    const lurker = enemy("e1", EnemyType.Lurker, { x: 1.5, y: 1.5 });
    new UnitLayer(shared).draw(ctx, state({ enemies: [lurker] }));
    const reach = [...context.moveTo.mock.calls, ...context.lineTo.mock.calls].map(
      ([x, y]) => Math.hypot(Number(x) - 1.5 * CELL, Number(y) - 1.5 * CELL),
    );
    expect(Math.min(...reach)).toBeGreaterThanOrEqual(CELL / 6);
  });

  it("shows a real target marker without an unrelated spawn letter", () => {
    const { shared, context, ctx } = scene();
    const lurker = enemy("enemy-1", EnemyType.Lurker, { x: 1.5, y: 1.5 });
    const layer = new UnitLayer(shared);

    layer.draw(ctx, state({ enemies: [lurker] }));
    expect(context.fillText).not.toHaveBeenCalled();

    layer.draw(ctx, state({ enemies: [{ ...lurker, isTargeted: true, targetIndex: 4 }] }));
    expect(context.fillText).toHaveBeenCalledWith("4", expect.any(Number), expect.any(Number));
  });

  it("shows a cue as it springs", () => {
    expect(cues(4900, "Pursuing")).toBeGreaterThan(0);
  });

  it("shows none once the pursuit is under way", () => {
    expect(cues(3000, "Pursuing")).toBe(0);
  });

  it("shows none while it waits", () => {
    expect(cues(4900, "Waiting")).toBe(0);
  });

  it("shows none when it springs out of sight", () => {
    expect(cues(4900, "Pursuing", [6, 7])).toBe(0);
  });
});
