/**
 * An artifact dropped on the extraction cell had no marker: that cell hid every
 * pending objective, though only the escort marker was meant to go
 * (voidlock-znqky).
 */
import { describe, it, expect, vi } from "vitest";
import { createMockCanvasContext } from "@tests/helpers/CanvasStub";
import { createMockGameState } from "@tests/helpers/MockFactory";
import { MapEntityLayer } from "@src/renderer/visuals/MapEntityLayer";
import { SharedRendererState } from "@src/renderer/visuals/SharedRendererState";
import type { AssetManager } from "@src/renderer/visuals/AssetManager";
import type { ThemeManager } from "@src/renderer/ThemeManager";
import type { Objective } from "@src/shared/types";
import { CellType } from "@src/shared/types";

/** The images drawn for one objective lying on the extraction cell. */
function drawnOnExtraction(kind: Objective["kind"]): unknown[] {
  const icon = {};
  const assets = { iconImages: { ObjectiveDisk: icon, Objective: icon } };
  const theme = { getColor: vi.fn(), getAssetUrl: vi.fn() };
  const shared = new SharedRendererState(
    theme as Partial<ThemeManager> as ThemeManager,
    assets as Partial<AssetManager> as AssetManager,
  );
  shared.cellSize = 32;
  const context = createMockCanvasContext();
  const state = createMockGameState({
    map: {
      width: 6,
      height: 6,
      cells: [{ x: 2, y: 3, type: CellType.Floor }],
      extraction: { x: 2, y: 3 },
    },
    objectives: [
      {
        id: "o",
        kind,
        state: "Pending",
        targetCell: { x: 2, y: 3 },
        visible: true,
      } as Partial<Objective> as Objective,
    ],
  });

  new MapEntityLayer(shared).draw(
    context as unknown as CanvasRenderingContext2D,
    state,
  );

  return context.drawImage.mock.calls.filter((call: unknown[]) => call[0] === icon);
}

describe("voidlock-znqky: objective markers on the extraction cell", () => {
  it("marks an artifact dropped there", () => {
    expect(drawnOnExtraction("Recover")).toHaveLength(1);
  });

  it("still leaves the extraction marker alone for an escort", () => {
    expect(drawnOnExtraction("Escort")).toHaveLength(0);
  });
});
