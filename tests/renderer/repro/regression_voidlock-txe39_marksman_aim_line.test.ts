/**
 * The Acid Marksman's aim was not drawn, so a player had no warning to break
 * its line of fire (voidlock-txe39).
 */
import { describe, it, expect } from "vitest";
import { EnemyCueLayer } from "@src/renderer/visuals/EnemyCueLayer";
import { GameRenderer } from "@src/renderer/visuals/GameRenderer";
import { EnemyType, UnitState } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";
import { createMockCanvas } from "@tests/helpers/CanvasStub";
import { scene, state, enemy, soldier, points, CELL } from "../visuals/enemyScene";

const AIM = { targetId: asUnitId("s1"), startedAt: 1000, completesAt: 2200 };
const marksman = () =>
  enemy("e1", EnemyType.AcidMarksman, { x: 1.5, y: 1.5 }, { aim: AIM });

function aimAt(t: number, visible?: number[], target = soldier("s1", { x: 5.5, y: 1.5 })) {
  const { shared, context, ctx } = scene();
  new EnemyCueLayer(shared).draw(
    ctx,
    state({ t, enemies: [marksman()], units: [target] }, visible),
  );
  return points(context);
}

const reaches = (drawn: { x: number; y: number }[]) =>
  drawn.map((p) => Math.round(p.x / CELL * 10) / 10);

describe("voidlock-txe39: the Marksman's aim line", () => {
  it("runs to the target and fills with the aim", () => {
    expect(reaches(aimAt(1300))).toEqual(expect.arrayContaining([5.5, 2.5]));
    expect(reaches(aimAt(1900))).toEqual(expect.arrayContaining([5.5, 4.5]));
    expect(reaches(aimAt(1900))).not.toContain(2.5);
  });

  it("is not drawn while the Marksman is out of sight", () => {
    expect(aimAt(1600, [4, 5, 6])).toHaveLength(0);
  });

  it("is not drawn to a soldier who has left the map", () => {
    const gone = { ...soldier("s1", { x: 5.5, y: 1.5 }), state: UnitState.Dead };
    expect(aimAt(1600, undefined, gone)).toHaveLength(0);
  });

  it("is part of the rendered frame", () => {
    const { canvas, context } = createMockCanvas(256, 96);
    const theme = { getColor: (name: string) => name, getAssetUrl: () => "" };
    const renderer = new GameRenderer({
      canvas: canvas as unknown as HTMLCanvasElement,
      themeManager: theme as never,
      assetManager: { iconImages: {}, getEnemySprite: () => null, getUnitSprite: () => null, getMiscSprite: () => null } as never,
    });
    renderer.setCellSize(CELL);

    renderer.render(state({ t: 1600, enemies: [marksman()], units: [soldier("s1", { x: 5.5, y: 1.5 })] }));

    expect(reaches(points(context))).toContain(3.5);
  });
});
