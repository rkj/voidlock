import type {
  BoundaryDefinition,
  GameState,
  Objective,
  OverlayOption, Vector2 } from "@src/shared/types";
import {
  BoundaryType,
  CellType,
  ItemLibrary,
  UnitState,
  WeaponLibrary,
} from "@src/shared/types";
import type { RoomDiscoveryManager } from "./RoomDiscoveryManager";
import { isCellVisible, isCellDiscovered } from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enemyName } from "@src/renderer/i18n/enemyName";

export type OverlayType =
  | "CELL"
  | "ITEM"
  | "INTERSECTION"
  | "FRIENDLY_UNIT"
  | "ESCORT_TARGET"
  | "HOSTILE_UNIT"
  | "PLACEMENT_POINT";

/**
 * The characters that name targets. Left out: Q (back), W A S D (pan the map),
 * L (line of sight) and Z, which starts the two-character keys.
 */
const TARGET_KEYS = "123456789BCEFGHIJKMNOPRTUVXY";

/**
 * Handles generation of tactical map overlays for target selection.
 */
export class TargetOverlayGenerator {
  /**
   * Generates a list of overlay options based on the requested type and current game state.
   */
  public static generate(
    type: OverlayType,
    gameState: GameState,
    discovery: RoomDiscoveryManager,
    /** An objective's square the player has been told of but has not seen. */
    knownCell?: Vector2,
  ): OverlayOption[] {
    switch (type) {
      case "HOSTILE_UNIT": return this.generateHostileUnit(gameState);
      case "ITEM": return this.generateItem(gameState);
      case "FRIENDLY_UNIT":
      case "ESCORT_TARGET": return this.generateFriendlyUnit(type, gameState);
      case "INTERSECTION": return this.generateIntersection(gameState);
      case "PLACEMENT_POINT": return this.generatePlacementPoint(gameState);
      case "CELL": return this.generateCell(gameState, discovery, knownCell);
    }
  }

  private static generateHostileUnit(gameState: GameState): OverlayOption[] {
    const options: OverlayOption[] = [];
    let enemyCounter = 0;
    gameState.enemies.forEach((e) => {
      const cell = MathUtils.toCellCoord(e.pos);
      if (isCellVisible(gameState, cell.x, cell.y)) {
        options.push({ key: this.getRoomKey(enemyCounter), label: enemyName(e.type), pos: cell, id: e.id });
        enemyCounter++;
      }
    });
    return options;
  }

  private static generateItem(gameState: GameState): OverlayOption[] {
    const options: OverlayOption[] = [];
    let itemCounter = 0;
    gameState.objectives.forEach((obj) => {
      if (obj.kind === "Escort" || obj.id === "obj-escort") {
        const vip = gameState.units.find((unit) =>
          unit.archetypeId === "vip" && unit.state !== UnitState.Dead && unit.state !== UnitState.Extracted,
        );
        if (obj.state === "Pending" && vip) {
          options.push({
            key: this.getRoomKey(itemCounter++),
            label: t(I18nKeys.menu.label_escort_vip),
            pos: MathUtils.toCellCoord(vip.pos),
            id: vip.id,
          });
        }
      } else if (obj.state === "Pending" && obj.visible && obj.targetCell) {
        options.push({ key: this.getRoomKey(itemCounter), label: t(I18nKeys.menu.label_collect_objective, { name: this.getObjectiveLabel(obj) }), pos: obj.targetCell, id: obj.id });
        itemCounter++;
      }
    });
    if (gameState.loot) {
      gameState.loot.forEach((loot) => {
        const cell = MathUtils.toCellCoord(loot.pos);
        if (isCellDiscovered(gameState, cell.x, cell.y)) {
          const item = ItemLibrary[loot.itemId] || WeaponLibrary[loot.itemId];
          const itemName = item?.name || loot.itemId;
          options.push({ key: this.getRoomKey(itemCounter), label: t(I18nKeys.menu.label_pickup_item, { name: itemName }), pos: cell, id: loot.id });
          itemCounter++;
        }
      });
    }
    return options;
  }

  private static generateFriendlyUnit(type: OverlayType, gameState: GameState): OverlayOption[] {
    const options: OverlayOption[] = [];
    let unitCounter = 0;
    gameState.units.forEach((u, idx) => {
      if (u.state !== UnitState.Dead && u.state !== UnitState.Extracted) {
        if (type === "ESCORT_TARGET") {
          const isVip = u.archetypeId === "vip";
          const isCarrier = !!u.carriedObjectiveId;
          if (!isVip && !isCarrier) return;
        }
        const tacticalNumber = u.tacticalNumber || idx + 1;
        const displayName = u.name || u.id;
        options.push({ key: this.getRoomKey(unitCounter), label: `${displayName} (${tacticalNumber})`, pos: MathUtils.toCellCoord(u.pos), id: u.id });
        unitCounter++;
      }
    });
    return options;
  }

  private static _cachedMap: GameState["map"] | null = null;
  private static _cachedIntersections: { x: number; y: number; connections: number }[] = [];

  private static generateIntersection(gameState: GameState): OverlayOption[] {
    if (this._cachedMap !== gameState.map) {
      this._cachedMap = gameState.map;
      this._cachedIntersections = [];
      gameState.map.cells.forEach((cell) => {
        if (cell.type !== CellType.Floor) return;
        let connections = 0;
        const boundaries = (gameState.map.boundaries ?? []).filter(
          (b: BoundaryDefinition) => (b.x1 === cell.x && b.y1 === cell.y) || (b.x2 === cell.x && b.y2 === cell.y),
        );
        boundaries.forEach((b: BoundaryDefinition) => {
          if (b.type === BoundaryType.Open || b.type === BoundaryType.Door) connections++;
        });
        if (connections === 1 || connections >= 3) {
          this._cachedIntersections.push({ x: cell.x, y: cell.y, connections });
        }
      });
    }

    const options: OverlayOption[] = [];
    let intersectionCounter = 0;
    this._cachedIntersections.forEach((item) => {
      if (!isCellDiscovered(gameState, item.x, item.y)) return;
      options.push({
        key: this.getRoomKey(intersectionCounter),
        label: item.connections === 1 ? t(I18nKeys.menu.label_dead_end) : t(I18nKeys.menu.label_intersection),
        pos: { x: item.x, y: item.y }
      });
      intersectionCounter++;
    });
    return options;
  }

  private static generatePlacementPoint(gameState: GameState): OverlayOption[] {
    const placementPositions = new Set<string>();
    const isRoom = (c: { roomId?: string }) => !!c.roomId && !c.roomId.startsWith("corridor-");

    gameState.units.forEach((u) => {
      if (u.state !== UnitState.Dead && u.state !== UnitState.Extracted) {
        placementPositions.add(MathUtils.cellKey(u.pos));
      }
    });

    gameState.map.cells.forEach((cell) => {
      if (cell.type !== CellType.Floor) return;
      if (!isCellDiscovered(gameState, cell.x, cell.y)) return;
      if (isRoom(cell)) return;

      const cellBoundaries = (gameState.map.boundaries ?? []).filter(
        (b: BoundaryDefinition) => (b.x1 === cell.x && b.y1 === cell.y) || (b.x2 === cell.x && b.y2 === cell.y),
      );
      let connections = 0;
      cellBoundaries.forEach((b: BoundaryDefinition) => {
        if (b.type === BoundaryType.Open || b.type === BoundaryType.Door) connections++;
      });
      if (connections >= 3) placementPositions.add(`${cell.x},${cell.y}`);
    });

    const options: OverlayOption[] = [];
    let placementCounter = 0;
    const sortedPositions = Array.from(placementPositions).sort((a, b) => {
      const [ax, ay] = a.split(",").map(Number);
      const [bx, by] = b.split(",").map(Number);
      return ay !== by ? ay - by : ax - bx;
    });
    sortedPositions.forEach((posKey) => {
      const [x, y] = posKey.split(",").map(Number);
      options.push({ key: this.getRoomKey(placementCounter), label: t(I18nKeys.menu.label_place_mine), pos: { x, y } });
      placementCounter++;
    });
    return options;
  }

  private static generateCell(
    gameState: GameState,
    discovery: RoomDiscoveryManager,
    knownCell?: Vector2,
  ): OverlayOption[] {
    discovery.update(gameState);

    // One target per cell: the marker of a room that shares its cell with
    // Extraction or an objective would be drawn under or over it, so only the
    // place with a purpose is offered there.
    const taken = new Set<string>();
    const places: { label: string; pos: { x: number; y: number } }[] = [];
    const addPlace = (label: string, pos: { x: number; y: number }) => {
      const cellKey = `${pos.x},${pos.y}`;
      if (taken.has(cellKey)) return;
      taken.add(cellKey);
      places.push({ label, pos });
    };

    const ext = gameState.map.extraction;
    if (ext && isCellDiscovered(gameState, ext.x, ext.y)) {
      addPlace(t(I18nKeys.menu.label_extraction), ext);
    }
    gameState.objectives.forEach((obj) => {
      const told = obj.targetCell?.x === knownCell?.x && obj.targetCell?.y === knownCell?.y;
      if (obj.state === "Pending" && (obj.visible || told) && obj.targetCell) {
        addPlace(this.getObjectiveLabel(obj), obj.targetCell);
      }
    });

    const options: OverlayOption[] = [];
    discovery.roomOrder.forEach((roomId, index) => {
      const center = discovery.getRoomCenter(roomId);
      if (!center || taken.has(`${center.x},${center.y}`)) return;
      // A room keeps its number when its neighbours give theirs up.
      const key = this.getRoomKey(index);
      options.push({ key, label: t(I18nKeys.menu.label_room_name, { name: key }), pos: center });
    });

    places.forEach((place, i) => {
      options.push({ key: this.getRoomKey(discovery.roomOrder.length + i), ...place });
    });

    return options;
  }

  private static getObjectiveLabel(obj: Objective): string {
    const id = obj.id.toLowerCase();
    if (id.includes("artifact")) return t(I18nKeys.menu.label_artifact);
    if (id.includes("intel")) return t(I18nKeys.menu.label_intel);
    if (id.includes("hive")) return t(I18nKeys.menu.label_xeno_hive);
    if (id.includes("escort")) return t(I18nKeys.menu.label_extraction);
    return obj.kind === "Recover" ? t(I18nKeys.menu.label_objective) : obj.kind;
  }

  /**
   * 1-9, then the letters no other control uses, then the same again after a
   * "Z" (Z1 ... ZY, ZZ1 ...), so every key can be typed.
   */
  private static getRoomKey(index: number): string {
    const count = TARGET_KEYS.length;
    return "Z".repeat(Math.floor(index / count)) + TARGET_KEYS[index % count];
  }
}
