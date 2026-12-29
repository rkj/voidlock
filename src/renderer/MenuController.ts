import { isTouchScreen } from "@src/renderer/utils/isTouchScreen";
import { cellCenter } from "@src/shared/types/geometry";
import type {
  GameState,
  MapDefinition,
  OverlayOption,
  Vector2} from "@src/shared/types";
import {
  CommandType,
  ItemLibrary,
  UnitState
} from "@src/shared/types";
import type {
  MenuOptionDefinition,
  MenuState} from "./MenuConfig";
import {
  MENU_CONFIG
} from "./MenuConfig";
import { MenuStateMachine } from "./controllers/MenuStateMachine";
import { SelectionManager } from "./controllers/SelectionManager";
import { RoomDiscoveryManager } from "./controllers/RoomDiscoveryManager";
import { TargetOverlayGenerator } from "./controllers/TargetOverlayGenerator";
import { CommandBuilder } from "./controllers/CommandBuilder";
import type { GameClient } from "@src/client/GameClient";
import { isCellVisible, isCellDiscovered } from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { Logger } from "@src/shared/Logger";
import type { TutorialManager } from "./controllers/TutorialManager";
import { t } from "./i18n";
import { I18nKeys } from "./i18n/keys";

export interface RenderableMenuState {
  title: string;
  options: {
    key: string;
    label: string;
    disabled?: boolean;
    /** Shown in the hint line when a disabled entry is pointed at or pressed. */
    reason?: string;
    isBack?: boolean;
    dataAttributes?: Record<string, string>;
  }[];
  breadcrumbs: string[];
  footer?: string;
  error?: string;
}

/** A footer hint in the words of the screen: keys and clicks, or taps. */
const hint = (keys: Parameters<typeof t>[0], touch: Parameters<typeof t>[0]) =>
  t(isTouchScreen() ? touch : keys);

export class MenuController {
  private stateMachine: MenuStateMachine;
  public selection: SelectionManager;
  private discovery: RoomDiscoveryManager;
  private lastFullMap: MapDefinition | null = null;
  private tutorialManager: TutorialManager | null = null;
  private lastState: GameState | null = null;
  private unitMenuKeys: Map<string, string> | null = null;
  /** The part typed so far of a two-character target key. */
  private targetPrefix = "";
  /** The disabled entry last pressed, whose reason the hint line shows. */
  private refusedKey: string | null = null;
  private _cachedOverlayKey: string | null = null;
  private _cachedOverlayOptions: OverlayOption[] = [];

  constructor(private client: GameClient) {
    this.stateMachine = new MenuStateMachine();
    this.selection = new SelectionManager();
    this.discovery = new RoomDiscoveryManager();
  }

  public setTutorialManager(manager: TutorialManager) {
    this.tutorialManager = manager;
  }

  get menuState(): MenuState {
    return this.stateMachine.state;
  }

  get overlayOptions(): OverlayOption[] {
    if (
      this.stateMachine.state === "TARGET_SELECT" &&
      this.selection.overlayOptions.length === 0 &&
      this.lastState
    ) {
      this.populateOverlays(this.rehydrateState(this.lastState));
    }
    return this.selection.overlayOptions;
  }

  public isActionAllowed(action: CommandType | string): boolean {
    if (!this.tutorialManager) return true;
    return this.tutorialManager.isActionAllowed(action.toString());
  }

  private clearOverlayCache() {
    this.refusedKey = null;
    this.targetPrefix = "";
    this._cachedOverlayKey = null;
    this._cachedOverlayOptions = [];
    this.selection.overlayOptions = [];
  }

  public reset() {
    this.refusedKey = null;
    this.targetPrefix = "";
    this.stateMachine.reset();
    this.unitMenuKeys = null;
    this.selection.reset();
    this._cachedOverlayKey = null;
    this._cachedOverlayOptions = [];
  }

  public clearDiscoveryOrder() {
    this.discovery.clear();
  }

  public update(state: GameState) {
    this.lastState = state;
    this.discovery.update(state);
    if (state.map?.cells && state.map.cells.length > 0) {
      this.lastFullMap = state.map;
    }
  }

  public handleMenuInput(key: string, gameState: GameState, shiftHeld: boolean = false): void {
    this.lastState = gameState;
    // The menu is not on screen while deploying, so keys must not move it
    // (voidlock-6g90t).
    if (gameState.status === "Deployment") return;
    this.selection.isShiftHeld = shiftHeld;

    // Every advertised Back key pops one level. It is never gated, so a
    // pending command can always be cancelled.
    if (["0", "q", "Q", "Escape"].includes(key)) {
      if (this.stateMachine.state !== "ACTION_SELECT") this.goBack();
      return;
    }

    this.refusedKey = null;
    const refused = this.getRenderableState(gameState).options.find(
      (o) => o.key === key && o.disabled,
    );
    if (refused) {
      this.refusedKey = key;
      return;
    }

    const config = MENU_CONFIG[this.stateMachine.state];
    let option: MenuOptionDefinition | undefined;

    // Check tutorial gating for the specific input
    if (this.tutorialManager) {
      if (this.stateMachine.state === "UNIT_SELECT") {
        if (!this.tutorialManager.isActionAllowed("SELECT_UNIT")) {
          Logger.warn(`Tutorial: SELECT_UNIT is currently blocked.`);
          return;
        }
      } else if (this.stateMachine.state === "TARGET_SELECT") {
        if (this.selection.pendingAction && !this.tutorialManager.isActionAllowed(this.selection.pendingAction)) {
          Logger.warn(`Tutorial: ${this.selection.pendingAction} is currently blocked.`);
          return;
        }
      } else {
        option = config.options.find((o) => o.key.toString() === key);
        if (option && !this.isActionAllowedInTutorial(option)) {
          Logger.warn(`Tutorial: Option ${t(option.labelKey)} is currently blocked.`);
          return;
        }
      }
    }

    switch (this.stateMachine.state) {
      case "ACTION_SELECT":
        this.handleActionSelect(key, gameState);
        break;
      case "ORDERS_SELECT":
        this.handleOrdersSelect(key, gameState);
        break;
      case "ITEM_SELECT":
        this.handleItemSelect(key, gameState);
        break;
      case "MODE_SELECT":
        this.handleModeSelect(key, gameState);
        break;
      case "TARGET_SELECT":
        this.handleTargetSelect(key, gameState);
        break;
      case "UNIT_SELECT":
        this.handleUnitSelect(key, gameState);
        break;
    }
  }

  public handleCanvasClick(cell: Vector2, state?: GameState): void {
    const activeState = state ?? this.lastState;
    if (!activeState) return;

    if (this.stateMachine.state === "TARGET_SELECT") {
      const options = this.overlayOptions; // Use getter to lazy-populate
      const option = options.find(
        (o) => o.pos?.x === cell.x && o.pos.y === cell.y,
      );
      if (option) {
        this.targetPrefix = "";
        this.handleMenuInput(option.key, activeState, this.selection.isShiftHeld);
      } else if (
        (this.selection.pendingAction === CommandType.MOVE_TO ||
          this.selection.pendingAction === CommandType.USE_ITEM) &&
        this.tutorialTakesTarget(cell)
      ) {
        // Direct cell selection for actions that support it (Move To, some items)
          // Direct cell click: store the world-space cell center (voidlock-l7qgh
          // resolved the old cell/world mixing here).
          this.selection.pendingTargetLocation = cellCenter(cell);
          this.selection.pendingTargetId = null;
          this.clearOverlayCache();

          if (
            this.selection.pendingUnitIds &&
            this.selection.pendingUnitIds.length > 0
          ) {
            this.executePendingCommand(this.selection.pendingUnitIds);
          } else {
            this.transitionTo("UNIT_SELECT", t(I18nKeys.menu.select_location));
          }
      }
    } else {
      // Direct unit selection from canvas
      const unitAtCell = activeState.units.find(
        (u) =>
          MathUtils.sameCellPosition(u.pos, cell) &&
          u.state !== UnitState.Dead &&
          u.state !== UnitState.Extracted &&
          u.isDeployed !== false,
      );

      if (unitAtCell) {
        if (this.tutorialManager && !this.tutorialManager.isActionAllowed("SELECT_UNIT")) {
          return;
        }
        
        if (this.stateMachine.state === "UNIT_SELECT") {
            this.selectListedUnit(unitAtCell.id, activeState, this.selection.isShiftHeld);
        } else {
            this.selectUnit(unitAtCell.id);
        }
      }
    }
  }

  private tutorialTakesTarget(cell: Vector2): boolean {
    const action = this.selection.pendingAction;
    return !action || this.tutorialManager?.acceptsTarget?.(action as CommandType, cell) !== false;
  }

  public selectUnit(unitId: string) {
    if (this.tutorialManager && !this.tutorialManager.isActionAllowed("SELECT_UNIT")) {
      return;
    }

    if (this.stateMachine.state !== "ACTION_SELECT") {
      this.reset();
    }
    this.selection.pendingUnitIds = [unitId];
  }

  /**
   * Picks a unit that the menu is waiting for, from a card or the map, exactly
   * as pressing its number would. A unit that is not listed changes nothing.
   */
  public selectListedUnit(unitId: string, gameState: GameState, shiftHeld: boolean = false) {
    const { entries } = this.unitMenu(gameState);
    const entry = entries.find(({ unit }) => unit.id === unitId);
    if (entry) {
      this.handleMenuInput(entry.key, gameState, shiftHeld);
    }
  }

  /** The units of the unit list, in the order their numbers are assigned. */
  private listedUnits(gameState: GameState) {
    const escortTarget =
      this.selection.pendingAction === CommandType.ESCORT_UNIT || this.isVipPickup(gameState)
        ? this.selection.pendingTargetId
        : null;
    return gameState.units.filter(
      (u) =>
        u.state !== UnitState.Dead &&
        u.state !== UnitState.Extracted &&
        u.id !== escortTarget,
    );
  }

  private unitMenu(gameState: GameState) {
    const active = this.listedUnits(gameState);
    const soldiers = gameState.units.filter((unit) => unit.archetypeId !== "vip");
    const keys = this.unitMenuKeys ??= new Map(active.map((unit) => [
      unit.id,
      unit.archetypeId === "vip"
        ? "V"
        : String(unit.tacticalNumber || soldiers.indexOf(unit) + 1),
    ]));
    const entries = active.flatMap((unit) => {
      const key = keys.get(unit.id);
      return key ? [{ unit, key }] : [];
    }).sort((a, b) => (Number(a.key) || Infinity) - (Number(b.key) || Infinity));
    const allKey = String(Math.max(0, ...Array.from(keys.values(), (key) => Number(key) || 0)) + 1);
    return { entries, allKey };
  }

  private isVipPickup(state: GameState | null) {
    return this.selection.pendingAction === CommandType.PICKUP &&
      state?.units.some((unit) =>
        unit.archetypeId === "vip" && unit.id === this.selection.pendingTargetId,
      ) === true;
  }

  private handleActionSelect(key: string, gameState: GameState) {
    const config = MENU_CONFIG.ACTION_SELECT;
    const option = config.options.find((o) => o.key.toString() === key);

    if (option && !this.isOptionDisabled(option, gameState)) {
      if (option.type === "TRANSITION") {
        this.transitionTo(option.nextState || "ACTION_SELECT", t(option.labelKey));
      } else if (option.type === "ACTION" && option.commandType) {
        this.selection.pendingAction = option.commandType;
        if (option.commandType === CommandType.SET_ENGAGEMENT) {
          this.selection.pendingLabel = t(I18nKeys.menu.label_policy_change);
          this.transitionTo("MODE_SELECT", t(option.labelKey));
        } else if (option.commandType === CommandType.USE_ITEM) {
          this.transitionTo("ITEM_SELECT", t(option.labelKey));
        } else if (option.commandType === CommandType.PICKUP) {
          this.selection.pendingLabel = t(I18nKeys.menu.label_picking_up);
          this.transitionTo("TARGET_SELECT", t(option.labelKey));
        } else if (option.commandType === CommandType.EXTRACT) {
          this.selection.pendingLabel = t(I18nKeys.menu.label_extracting);
          this.transitionTo("UNIT_SELECT", t(option.labelKey));
        }
      }
    }
  }

  private handleOrdersSelect(key: string, gameState: GameState) {
    const config = MENU_CONFIG.ORDERS_SELECT;
    const option = config.options.find((o) => o.key.toString() === key);

    if (option && !this.isOptionDisabled(option, gameState)) {
      if (option.type === "ACTION" && option.commandType) {
        this.selection.pendingAction = option.commandType;
        if (option.nextState) {
          if (option.nextState === "TARGET_SELECT" || option.nextState === "UNIT_SELECT") {
            this.selection.pendingLabel = t(option.labelKey);
          }
          this.transitionTo(option.nextState, t(option.labelKey));
        } else {
          // Direct execution (e.g. Stop)
          this.selection.pendingLabel = t(option.labelKey);
          if (this.selection.pendingUnitIds) {
            this.executePendingCommand(this.selection.pendingUnitIds);
          } else {
            this.transitionTo("UNIT_SELECT", t(option.labelKey));
          }
        }
      }
    }
  }

  private handleItemSelect(key: string, gameState: GameState) {
    const items = Object.entries(gameState.squadInventory).filter(
      ([_, count]) => count > 0,
    );
    const num = parseInt(key);

    if (!isNaN(num) && num > 0 && num <= items.length) {
      const itemId = items[num - 1][0];
      const item = ItemLibrary[itemId];
      // As greyed out in the list: nothing to throw a grenade at.
      if (item?.action === "Grenade" && !this.hasVisibleEnemies(gameState)) {
        return;
      }
      this.selection.pendingItemId = itemId;

      if (item?.action === "Heal") {
        this.selection.pendingLabel = t(I18nKeys.menu.label_healing);
        // Convention: Pick TARGET first
        this.transitionTo("UNIT_SELECT", item.name);
      } else if (item?.action === "Grenade") {
        this.selection.pendingLabel = t(I18nKeys.menu.label_throwing_grenade);
        this.transitionTo("TARGET_SELECT", item.name);
      } else if (item?.action === "Scanner") {
        this.selection.pendingLabel = t(I18nKeys.menu.label_scanning);
        this.transitionTo("TARGET_SELECT", item.name);
      } else if (item?.action === "Mine") {
        this.selection.pendingLabel = t(I18nKeys.menu.label_placing_mine);
        // Sequence: Item -> Unit -> Target
        this.transitionTo("UNIT_SELECT", item.name);
      } else if (item?.action === "Sentry") {
        this.selection.pendingLabel = t(I18nKeys.menu.label_deploying_sentry);
        // Sequence: Item -> Unit -> Target
        this.transitionTo("UNIT_SELECT", item.name);
      }
    }
  }

  private handleModeSelect(key: string, _gameState: GameState) {
    const config = MENU_CONFIG.MODE_SELECT;
    const option = config.options.find((o) => o.key.toString() === key);
    if (option?.type === "MODE") {
      this.selection.pendingMode = option.modeValue || null;
      this.transitionTo(option.nextState || "UNIT_SELECT", t(option.labelKey));
    }
  }

  private handleTargetSelect(key: string, gameState: GameState) {
    const options = this.overlayOptions;
    // Keys past the single characters are typed one character at a time.
    const typed = this.targetPrefix + key.toUpperCase();
    const option =
      options.find((o) => o.key === typed) ?? options.find((o) => o.key === key);
    this.targetPrefix =
      !option && options.some((o) => o.key.startsWith(typed)) ? typed : "";
    if (option?.pos) {
      if (!this.tutorialTakesTarget(option.pos)) return;
      // OverlayOption.pos is an integer cell coordinate: mint its center.
      this.selection.pendingTargetLocation = cellCenter(option.pos);
      this.selection.pendingTargetId = option.id || null;
      this.clearOverlayCache();

      const item = this.selection.pendingItemId
        ? ItemLibrary[this.selection.pendingItemId]
        : null;
      const isGlobal =
        item && (item.action === "Grenade" || item.action === "Scanner");

      if (isGlobal) {
        this.executePendingCommand([]);
      } else if (
        !this.isVipPickup(gameState) &&
        this.selection.pendingUnitIds &&
        this.selection.pendingUnitIds.length > 0
      ) {
        this.executePendingCommand(this.selection.pendingUnitIds);
      } else {
        this.transitionTo("UNIT_SELECT", option.label);
      }
    }
  }

  private handleUnitSelect(key: string, gameState: GameState) {
    const { entries, allKey } = this.unitMenu(gameState);
    const isPickup = this.selection.pendingAction === CommandType.PICKUP;
    const entry = entries.find((option) => option.key === key.toUpperCase());
    const selectedIds = entry
      ? [entry.unit.id]
      : key === allKey && !isPickup ? entries.map(({ unit }) => unit.id) : [];

    if (selectedIds.length > 0) {
      const item = this.selection.pendingItemId
        ? ItemLibrary[this.selection.pendingItemId]
        : null;
      
      // If action needs a target AFTER unit selection (e.g. Mine, Sentry)
      if (
        this.selection.pendingAction === CommandType.USE_ITEM &&
        (item?.action === "Mine" || item?.action === "Sentry")
      ) {
        this.selection.pendingUnitIds = selectedIds;
        this.transitionTo("TARGET_SELECT", "Select Location");
      } else {
        this.executePendingCommand(selectedIds);
      }
    }
  }

  public goBack() {
    const leavingState = this.stateMachine.state;
    const targetState = this.stateMachine.pop();
    this.unitMenuKeys = null;

    if (leavingState === "TARGET_SELECT" || leavingState === "UNIT_SELECT") {
      this.clearOverlayCache();
    }

    if (
      this.stateMachine.state === "UNIT_SELECT" &&
      this.selection.pendingUnitIds
    ) {
      this.selection.pendingUnitIds = null;
    }

    if (!targetState || this.stateMachine.state === "ACTION_SELECT") {
      this.reset();
    }
  }

  public transitionTo(state: MenuState, breadcrumb: string) {
    this.refusedKey = null;
    this.unitMenuKeys = null;
    this.stateMachine.push(state, breadcrumb);
  }

  public getRenderableState(gameState: GameState): RenderableMenuState {
    const config = MENU_CONFIG[this.stateMachine.state];
    const breadcrumbs = [...this.stateMachine.breadcrumbs];
    if (this.selection.isShiftHeld && breadcrumbs.length > 0) {
      breadcrumbs[breadcrumbs.length - 1] += t(I18nKeys.menu.queue_suffix);
    }

    const result: RenderableMenuState = {
      title: t(config.titleKey),
      options: [],
      breadcrumbs,
    };

    const fullState = this.rehydrateState(gameState);

    // Update overlays if in Target Select
    if (this.stateMachine.state === "TARGET_SELECT") {
      this.populateOverlays(fullState);
    }

    if (
      this.stateMachine.state === "ACTION_SELECT" ||
      this.stateMachine.state === "ORDERS_SELECT" ||
      this.stateMachine.state === "MODE_SELECT"
    ) {
      result.options = config.options.map((opt) => ({
        key: opt.key.toString(),
        label: opt.key === 0 ? `0. ${t(opt.labelKey)}` : `${opt.key}. ${t(opt.labelKey)}`,
        isBack: opt.key === 0,
        disabled: this.isOptionDisabled(opt, gameState),
        reason: this.disabledReason(opt, gameState) ?? undefined,
        dataAttributes: { index: opt.key.toString() },
      }));

      if (this.stateMachine.state === "ACTION_SELECT") {
        result.footer = t(I18nKeys.menu.footer_select_action);
      } else if (this.stateMachine.state === "ORDERS_SELECT") {
        result.footer = t(I18nKeys.menu.footer_select_order);
      } else {
        result.footer = hint(I18nKeys.menu.footer_back_hint, I18nKeys.menu.footer_back_hint_touch);
      }
    } else if (this.stateMachine.state === "ITEM_SELECT") {
      const items = Object.entries(gameState.squadInventory).filter(
        ([_, count]) => count > 0,
      );
      result.options = items.map(([itemId, count], idx) => {
        const item = ItemLibrary[itemId];
        let reason: string | undefined;
        if (item?.action === "Grenade" && !this.hasVisibleEnemies(gameState)) {
          reason = t(I18nKeys.menu.reason_no_hostile);
        }

        if (this.tutorialManager && !this.tutorialManager.isActionAllowed(CommandType.USE_ITEM)) {
          reason = t(I18nKeys.menu.reason_lesson);
        }

        return {
          key: (idx + 1).toString(),
          label: `${idx + 1}. ${item?.name || itemId} (${count})`,
          disabled: reason !== undefined,
          reason,
          dataAttributes: { index: (idx + 1).toString(), "item-id": itemId },
        };
      });
      result.options.push({
        key: "0",
        label: `0. ${t(I18nKeys.menu.back)}`,
        isBack: true,
        dataAttributes: { index: "0" },
      });
      result.footer = hint(I18nKeys.menu.footer_select_item, I18nKeys.menu.footer_select_item_touch);
    } else if (this.stateMachine.state === "TARGET_SELECT") {
      const options = this.overlayOptions;
      if (
        options.length === 0 &&
        this.selection.pendingAction !== CommandType.MOVE_TO &&
        this.selection.pendingAction !== CommandType.USE_ITEM
      ) {
        result.error = t(I18nKeys.menu.error_no_poi);
      } else {
        // The Move lesson marks its square's entry as it marks the square.
        const lesson =
          this.selection.pendingAction === CommandType.MOVE_TO
            ? this.tutorialManager?.lessonTarget?.()
            : undefined;
        result.options = options
          .filter((opt) => opt.key.startsWith(this.targetPrefix))
          .map((opt) => {
            const asked =
              !!lesson && opt.pos?.x === lesson.x && opt.pos.y === lesson.y;
            return {
              key: opt.key,
              label: `${opt.key}. ${opt.label}`,
              dataAttributes: {
                index: opt.key,
                key: opt.key,
                ...(asked ? { "lesson-target": "true" } : {}),
              },
            };
          });
      }
      result.options.push({
        key: "0",
        label: `0. ${t(I18nKeys.menu.back)}`,
        isBack: true,
        dataAttributes: { index: "0" },
      });
      // What has been typed of a two-character key.
      const pickTarget = hint(
        I18nKeys.menu.footer_select_target,
        I18nKeys.menu.footer_select_target_touch,
      );
      result.footer = this.targetPrefix ? `${pickTarget} [${this.targetPrefix}…]` : pickTarget;
    } else if (this.stateMachine.state === "UNIT_SELECT") {
      const { entries, allKey: allUnitsKey } = this.unitMenu(gameState);

      result.options = [];
      entries.forEach(({ unit: u, key }) => {
        const displayName = u.name || u.id;

        let disabled = false;
        if (this.tutorialManager && !this.tutorialManager.isActionAllowed("SELECT_UNIT")) {
          disabled = true;
        }

        result.options.push({
          key,
          label: key === "V" ? `V. ${displayName}` : `${key}. ${displayName} (${key})`,
          disabled,
          reason: disabled ? t(I18nKeys.menu.reason_lesson) : undefined,
          dataAttributes: { index: key, "unit-id": u.id },
        });
      });

      const isPickup = this.selection.pendingAction === CommandType.PICKUP;

      if (!isPickup) {
        let disabled = false;
        if (this.tutorialManager && !this.tutorialManager.isActionAllowed("SELECT_UNIT")) {
          disabled = true;
        }

        result.options.push({
          key: allUnitsKey,
          label: `${allUnitsKey}. ${t(I18nKeys.menu.all_units)}`,
          disabled,
          reason: disabled ? t(I18nKeys.menu.reason_lesson) : undefined,
          dataAttributes: { index: allUnitsKey, "unit-id": "ALL" },
        });
      }

      result.options.push({
        key: "0",
        label: `0. ${t(I18nKeys.menu.back)}`,
        isBack: true,
        dataAttributes: { index: "0" },
      });
      result.footer = hint(I18nKeys.menu.footer_select_unit, I18nKeys.menu.footer_select_unit_touch);
    }

    const refused = result.options.find((o) => o.key === this.refusedKey && o.disabled);
    if (refused?.reason) result.footer = refused.reason;

    return result;
  }

  private populateOverlays(fullState: GameState) {
    const keyParts = [
      this.stateMachine.state,
      this.selection.pendingAction || "",
      this.selection.pendingLabel || "",
      this.selection.pendingItemId || "",
      this.selection.pendingTargetId || "",
      (fullState.units || []).map(u => {
        const px = u.pos?.x ?? "";
        const py = u.pos?.y ?? "";
        return `${u.id}:${px},${py}:${u.hp ?? ""}:${u.carriedObjectiveId ?? ""}`;
      }).join(","),
      (fullState.enemies || []).map(e => {
        if (!e.pos) return "";
        const cell = MathUtils.toCellCoord(e.pos);
        return isCellVisible(fullState, cell.x, cell.y) ? `${e.id}:${cell.x},${cell.y}` : "";
      }).join(","),
      (fullState.loot || []).map(l => {
        if (!l.pos) return "";
        const cell = MathUtils.toCellCoord(l.pos);
        return isCellDiscovered(fullState, cell.x, cell.y) ? `${l.id}:${cell.x},${cell.y}` : "";
      }).join(","),
      (fullState.objectives || []).map(o => {
        const tx = o.targetCell?.x ?? "";
        const ty = o.targetCell?.y ?? "";
        return `${o.id}:${o.state ?? ""}:${!!o.visible}:${tx},${ty}`;
      }).join(","),
      (this.discovery?.roomOrder || []).join(","),
      JSON.stringify(this.tutorialManager?.lessonTarget?.() ?? null)
    ];
    const cacheKey = keyParts.join("|");
    if (this._cachedOverlayKey === cacheKey) {
      this.selection.overlayOptions = this._cachedOverlayOptions;
      return;
    }

    this._cachedOverlayKey = cacheKey;

    if (this.selection.pendingAction === CommandType.MOVE_TO) {
      if (this.selection.pendingLabel === "Collecting") {
        this.selection.overlayOptions = TargetOverlayGenerator.generate(
          "ITEM",
          fullState,
          this.discovery,
        );
      } else {
        // The Move lesson marks a square the soldier may not have seen: it is
        // listed too, so that it has a number to press (voidlock-pf1qu).
        this.selection.overlayOptions = TargetOverlayGenerator.generate(
          "CELL",
          fullState,
          this.discovery,
          this.tutorialManager?.lessonTarget?.(),
        );
      }
    } else if (this.selection.pendingAction === CommandType.OVERWATCH_POINT) {
      this.selection.overlayOptions = TargetOverlayGenerator.generate(
        "INTERSECTION",
        fullState,
        this.discovery,
      );
    } else if (this.selection.pendingAction === CommandType.USE_ITEM) {
      const item = this.selection.pendingItemId
        ? ItemLibrary[this.selection.pendingItemId]
        : null;
      if (item?.action === "Heal") {
        this.selection.overlayOptions = TargetOverlayGenerator.generate(
          "FRIENDLY_UNIT",
          fullState,
          this.discovery,
        );
      } else if (item?.action === "Grenade") {
        this.selection.overlayOptions = TargetOverlayGenerator.generate(
          "HOSTILE_UNIT",
          fullState,
          this.discovery,
        );
      } else if (item?.action === "Scanner") {
        this.selection.overlayOptions = TargetOverlayGenerator.generate(
          "FRIENDLY_UNIT",
          fullState,
          this.discovery,
        );
      } else if (item?.action === "Mine") {
        this.selection.overlayOptions = TargetOverlayGenerator.generate(
          "PLACEMENT_POINT",
          fullState,
          this.discovery,
        );
      } else if (item?.action === "Sentry") {
        this.selection.overlayOptions = TargetOverlayGenerator.generate(
          "PLACEMENT_POINT",
          fullState,
          this.discovery,
        );
      } else {
        this.selection.overlayOptions = TargetOverlayGenerator.generate(
          "CELL",
          fullState,
          this.discovery,
        );
      }
    } else if (this.selection.pendingAction === CommandType.PICKUP) {
      this.selection.overlayOptions = TargetOverlayGenerator.generate(
        "ITEM",
        fullState,
        this.discovery,
      );
    } else if (this.selection.pendingAction === CommandType.ESCORT_UNIT) {
      this.selection.overlayOptions = TargetOverlayGenerator.generate(
        "ESCORT_TARGET",
        fullState,
        this.discovery,
      );
    }

    this._cachedOverlayOptions = this.selection.overlayOptions;
  }

  private hasVisibleEnemies(gameState: GameState): boolean {
    return gameState.enemies.some((e) => {
      const cell = MathUtils.toCellCoord(e.pos);
      return isCellVisible(gameState, cell.x, cell.y);
    });
  }

  private isOptionDisabled(
    option: MenuOptionDefinition,
    gameState: GameState,
  ): boolean {
    return this.disabledReason(option, gameState) !== null;
  }

  /** Why an entry cannot be used, or null when it can. */
  private disabledReason(
    option: MenuOptionDefinition,
    gameState: GameState,
  ): string | null {
    if (this.tutorialManager && !this.isActionAllowedInTutorial(option)) {
      return t(I18nKeys.menu.reason_lesson);
    }

    if (option.commandType === CommandType.USE_ITEM) {
      const held = Object.entries(gameState.squadInventory).filter(
        ([_, count]) => count > 0,
      );
      if (held.length === 0) return t(I18nKeys.menu.reason_no_items);
      const usable = held.some(
        ([itemId]) => ItemLibrary[itemId]?.action !== "Grenade" || this.hasVisibleEnemies(gameState),
      );
      return usable ? null : t(I18nKeys.menu.reason_no_hostile);
    }

    if (option.commandType === CommandType.ESCORT_UNIT) {
      const activeUnits = gameState.units.filter(
        (u) => u.state !== UnitState.Dead && u.state !== UnitState.Extracted,
      );
      if (activeUnits.length < 2) return t(I18nKeys.menu.reason_escort_alone);

      const hasTarget = activeUnits.some(
        (u) => u.archetypeId === "vip" || !!u.carriedObjectiveId,
      );
      return hasTarget ? null : t(I18nKeys.menu.reason_escort_nobody);
    }

    if (option.commandType === CommandType.EXTRACT) {
      const ext = gameState.map.extraction;
      return ext && isCellDiscovered(gameState, ext.x, ext.y)
        ? null
        : t(I18nKeys.menu.reason_no_extraction);
    }

    return null;
  }

  private isActionAllowedInTutorial(option: MenuOptionDefinition): boolean {
    if (!this.tutorialManager) return true;

    // Always allow back navigation
    if (option.type === "BACK") return true;

    // Command types MUST be gated by the tutorial
    if (option.commandType) {
      return this.tutorialManager.isActionAllowed(option.commandType);
    }

    // Always allow pure transitions, mode selections, and item selections to allow UI exploration
    if (
      option.type === "TRANSITION" ||
      option.type === "MODE" ||
      option.type === "ITEM" ||
      option.type === "SPECIAL"
    ) {
      return true;
    }

    return false;
  }

  private executePendingCommand(unitIds: string[]) {
    if (this.selection.pendingAction && this.tutorialManager && !this.tutorialManager.isActionAllowed(this.selection.pendingAction)) {
      Logger.warn(`Tutorial: Execution of ${this.selection.pendingAction} is currently blocked.`);
      this.reset();
      return;
    }

    const escortVip = this.isVipPickup(this.lastState);
    const command = CommandBuilder.build(
      {
        action: escortVip ? CommandType.ESCORT_UNIT : this.selection.pendingAction,
        itemId: this.selection.pendingItemId,
        targetId: this.selection.pendingTargetId,
        mode: this.selection.pendingMode,
        label: escortVip ? t(I18nKeys.menu.label_escort_vip) : this.selection.pendingLabel,
        targetLocation: this.selection.pendingTargetLocation,
        isShiftHeld: this.selection.isShiftHeld,
      },
      unitIds,
    );

    if (command) {
      this.client.applyCommand(command);
      this.tutorialManager?.noteOrder(command);
    }

    this.reset();
  }

  private rehydrateState(state: GameState): GameState {
    if (!this.lastFullMap) return state;
    return {
      ...state,
      map: {
        ...this.lastFullMap,
        doors: state.map.doors ?? this.lastFullMap.doors, // Doors are dynamic
      },
    };
  }
}
