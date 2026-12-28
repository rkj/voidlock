/**
 * A room marker and Extraction or an objective in one cell were drawn one over
 * the other (voidlock-jedxv); keys past Z were punctuation, and no letter key
 * reached the menu (voidlock-f66wa).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { TargetOverlayGenerator } from "@src/renderer/controllers/TargetOverlayGenerator";
import { RoomDiscoveryManager } from "@src/renderer/controllers/RoomDiscoveryManager";
import { MenuController } from "@src/renderer/MenuController";
import { markCellDiscovered } from "@src/shared/VisibilityUtils";
import { CellType, MissionType, UnitState, type GameState } from "@src/shared/types";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { useStandardLocale } from "../i18n/test_helpers";

/** One discovered single-cell room per column. */
function rooms(count: number): GameState {
  const state = {
    t: 0,
    status: "Playing",
    missionType: MissionType.Default,
    map: {
      width: count,
      height: 1,
      boundaries: [],
      cells: Array.from({ length: count }, (_, x) => ({
        x, y: 0, type: CellType.Floor, roomId: `room-${String(x).padStart(3, "0")}`,
      })),
    },
    units: [{ id: "u1", state: UnitState.Idle, pos: { x: 0.5, y: 0.5 } }],
    enemies: [],
    gridState: new Uint8Array(count),
    objectives: [],
    loot: [],
    stats: {},
    settings: { allowTacticalPause: true },
    squadInventory: {},
  } as unknown as GameState;
  for (let x = 0; x < count; x++) markCellDiscovered(state, x, 0);
  return state;
}

const targets = (state: GameState) =>
  TargetOverlayGenerator.generate("CELL", state, new RoomDiscoveryManager());

describe("Move To Room targets", () => {
  beforeEach(() => useStandardLocale());

  it("offers one target in a cell a room shares with Extraction or an objective", () => {
    const state = rooms(3);
    state.map.extraction = { x: 0, y: 0 };
    state.objectives = [
      { id: "artifact-1", kind: "Recover", state: "Pending", visible: true, targetCell: { x: 1, y: 0 } },
      { id: "intel-1", kind: "Recover", state: "Pending", visible: true, targetCell: { x: 1, y: 0 } },
    ] as GameState["objectives"];

    expect(targets(state).map((o) => [o.key, o.label, o.pos?.x])).toEqual([
      ["3", t(I18nKeys.menu.label_room_name, { name: "3" }), 2],
      ["4", t(I18nKeys.menu.label_extraction), 0],
      ["5", t(I18nKeys.menu.label_artifact), 1],
    ]);
  });

  it("names targets past 9 with free letters, then Z and another character", () => {
    const keys = targets(rooms(60)).map((o) => o.key);

    expect(keys.slice(8, 12)).toEqual(["9", "B", "C", "E"]);
    expect(keys.slice(27, 30)).toEqual(["Y", "Z1", "Z2"]);
    expect(keys[56]).toBe("ZZ1");
    expect(new Set(keys).size).toBe(60);
    // Q goes back, W A S D pan, L shows line of sight.
    expect(keys.filter((k) => /[ADLQSW]/.test(k))).toEqual([]);
  });

  it("selects a two-character target typed one key at a time", () => {
    const state = rooms(40);
    const controller = new MenuController({ applyCommand: vi.fn() } as never);
    controller.handleMenuInput("1", state);
    controller.handleMenuInput("1", state);

    controller.handleMenuInput("Z", state);
    expect(controller.menuState).toBe("TARGET_SELECT");
    const listed = controller.getRenderableState(state).options.map((o) => o.key);
    expect(listed).toContain("Z2");
    expect(listed).not.toContain("2");

    controller.handleMenuInput("2", state);
    expect(controller.menuState).toBe("UNIT_SELECT");
    expect(controller.selection.pendingTargetLocation).toEqual({ x: 29.5, y: 0.5 });
  });
});
