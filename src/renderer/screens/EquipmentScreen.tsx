import { deathLine } from "@src/renderer/utils/deathLine";
import { campaignSectorLabel } from "@src/renderer/campaign/sectorNumber";
import { isTouchScreen } from "@src/renderer/utils/isTouchScreen";
import { UnitUtils } from "@src/shared/utils/UnitUtils";
import { toSquadSoldier } from "@src/renderer/utils/squadSoldier";
import { ConfigManager } from "@src/renderer/ConfigManager";
import type { CampaignSoldier } from "@src/shared/campaign_types";
import { createElement, Fragment } from "@src/renderer/jsx";
import type { SquadConfig } from "@src/shared/types";
import type { ShortcutInfo } from "@src/renderer/types/input";
import {
  ItemLibrary,
  ArchetypeLibrary,
} from "@src/shared/types";
import type { CampaignManager } from "@src/renderer/campaign/CampaignManager";
import { SoldierInspector } from "@src/renderer/ui/SoldierInspector";
import { NameGenerator } from "@src/shared/utils/NameGenerator";
import { PRNG } from "@src/shared/PRNG";
import { SoldierWidget } from "@src/renderer/ui/SoldierWidget";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import type { InputDispatcher } from "@src/renderer/InputDispatcher";
import { FocusManager } from "@src/renderer/utils/FocusManager";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { BaseScreen } from "./BaseScreen";

import type { ModalService } from "@src/renderer/ui/ModalService";

export interface EquipmentScreenConfig {
  containerId: string;
  campaignManager: CampaignManager;
  inputDispatcher: InputDispatcher;
  modalService: ModalService;
  currentSquad: SquadConfig;
  onBack: (config: SquadConfig) => void;
  onSave?: (config: SquadConfig) => void;
  onUpdate?: () => void;
  onLaunch?: (config: SquadConfig) => void;
  isShop?: boolean;
  isCampaign?: boolean;
}

export class EquipmentScreen extends BaseScreen {
  private manager: CampaignManager;
  private modalService: ModalService;
  private config: SquadConfig;
  private selectedSoldierIndex: number = 0;
  private recruitMode: boolean = false;
  private reviveMode: boolean = false;
  private briefing = "";
  private onLaunch?: (config: SquadConfig) => void;
  private onBack: (config: SquadConfig) => void;
  private onSave?: (config: SquadConfig) => void;
  private onUpdate?: () => void;
  private inspector: SoldierInspector;
  private isShop: boolean = false;
  private isCampaign: boolean = false;
  private isPrologue: boolean = false;
  private isStoreLocked: boolean = false;
  private openSlots: number = 4;
  private hasNodeSelected: boolean = false;
  /** Set between show() and hide(): only then does this screen own the squad. */
  private active: boolean = false;
  private savedScrollTop: { left: number; center: number; right: number } = {
    left: 0,
    center: 0,
    right: 0,
  };
  private changeListener: () => void;

  constructor(config: EquipmentScreenConfig) {
    super(config.containerId, config.inputDispatcher, "equipment");
    this.manager = config.campaignManager;
    this.modalService = config.modalService;
    this.config = structuredClone(config.currentSquad); // Deep copy (Vitest mock safe)
    if (!this.config.inventory) this.config.inventory = {};
    this.applyDefaults();
    this.onBack = config.onBack;
    this.onSave = config.onSave;
    this.onUpdate = config.onUpdate;
    this.onLaunch = config.onLaunch;
    this.isShop = config.isShop ?? false;
    this.isCampaign = config.isCampaign ?? false;

    this.changeListener = () => {
      if (this.container.style.display !== "none") {
        this.render();
      }
    };
    this.manager.addChangeListener(this.changeListener);

    this.inspector = new SoldierInspector({
      manager: this.manager,
      modalService: this.modalService,
      onUpdate: () => {
        this.onUpdateInternal();
      },
      onRecruit: () => {
        this.recruitMode = true;
        this.reviveMode = false;
        this.render();
        const first = this.container.querySelector(
          ".armory-panel .clickable:not(.disabled)",
        ) as HTMLElement;
        if (first) first.focus();
      },
    });
    this.inspector.setShop(this.isShop);
    this.inspector.setCampaign(this.isCampaign);
  }

  private onUpdateInternal() {
    FocusManager.saveFocus();
    this.render();
    FocusManager.restoreFocus(this.container);
    if (this.onUpdate) this.onUpdate();
  }

  public setShop(isShop: boolean) {
    this.isShop = isShop;
    this.inspector.setShop(isShop);
  }

  public setCampaign(isCampaign: boolean) {
    this.isCampaign = isCampaign;
    this.inspector.setCampaign(isCampaign);
  }

  public setPrologue(isPrologue: boolean) {
    this.isPrologue = isPrologue;
    this.render();
  }

  public setStoreLocked(locked: boolean) {
    this.isStoreLocked = locked;
    this.inspector.setLocked(locked);
    this.render();
  }

  /**
   * How many of the four slots the squad may use. While fewer than four, slot 1
   * holds the survivor and stays as it is.
   */
  public setOpenSlots(count: number) {
    this.openSlots = count;
    this.render();
  }

  private canChangeSlot(i: number): boolean {
    return i < this.openSlots && (i > 0 || this.openSlots === 4);
  }

  /**
   * Where a new or restored soldier goes: a free slot, the selected one first.
   * With none free they join the reserve; nobody is pushed out (voidlock-g6pce).
   */
  private slotForNewSoldier(): number | null {
    const free = (i: number) => this.canChangeSlot(i) && !this.config.soldiers[i];
    if (free(this.selectedSoldierIndex)) return this.selectedSoldierIndex;
    return [0, 1, 2, 3].find(free) ?? null;
  }

  /** What the mission being got ready for asks for. */
  public setBriefing(briefing: string) {
    this.briefing = briefing;
  }

  public setHasNodeSelected(hasNodeSelected: boolean) {
    this.hasNodeSelected = hasNodeSelected;
    this.render();
  }

  /**
   * Units bought and still carried, by supply. Free units count as the first
   * used, so this is never more than what is carried. A save from before the
   * record can only vouch for what goes beyond the free kit.
   */
  private paidSupplies(): Record<string, number> {
    const stored = ConfigManager.loadPaidSupplies();
    const free = ConfigManager.getDefault().squadConfig.inventory;
    return Object.fromEntries(
      Object.entries(this.config.inventory).map(([id, count]) => [
        id,
        Math.max(0, Math.min(count, stored ? (stored[id] ?? 0) : count - (free[id] ?? 0))),
      ]),
    );
  }

  private buySupply(id: string, cost: number) {
    const paid = this.paidSupplies();
    this.manager.spendScrap(cost);
    ConfigManager.savePaidSupplies({ ...paid, [id]: (paid[id] ?? 0) + 1 });
  }

  /** Taking a unit out pays back only if it was paid for. */
  private returnSupply(id: string, cost: number) {
    const paid = this.paidSupplies();
    const bought = paid[id] ?? 0;
    if (bought > 0) this.manager.refundScrap(cost);
    ConfigManager.savePaidSupplies({ ...paid, [id]: Math.max(0, bought - 1) });
  }

  public override show() {
    this.active = true;
    super.show();
    this.render();
  }

  public override hide() {
    if (this.active && this.onSave) {
      this.onSave(this.config);
    }
    this.active = false;
    super.hide();
  }

  protected override getShortcuts(): ShortcutInfo[] {
    return [
      { key: "Arrows", label: t(I18nKeys.common.shortcuts.navigate), description: "Navigate UI", category: "Navigation" },
      { key: "Enter", label: t(I18nKeys.common.shortcuts.select), description: "Equip", category: "Navigation" },
      { key: "ESC", label: t(I18nKeys.common.back), description: "Back", category: "Navigation" },
    ];
  }

  protected override handleKeyDown(e: KeyboardEvent): boolean {
    if (super.handleKeyDown(e)) return true;
    if (e.key === "Escape") {
      this.onBack(this.config);
      return true;
    }
    return false;
  }

  public updateConfig(config: SquadConfig) {
    this.config = structuredClone(config);
    if (!this.config.inventory) this.config.inventory = {};
    this.applyDefaults();
    this.selectedSoldierIndex = 0;
    this.recruitMode = false;
    this.reviveMode = false;
    this.render();
  }

  private applyDefaults() {
    this.config.soldiers.forEach((soldier) => {
      const arch = ArchetypeLibrary[soldier.archetypeId];
      if (!arch) return;
      if (soldier.rightHand === undefined && arch.rightHand) soldier.rightHand = arch.rightHand;
      if (soldier.leftHand === undefined && arch.leftHand) soldier.leftHand = arch.leftHand;
      if (soldier.body === undefined && arch.body) soldier.body = arch.body;
      if (soldier.feet === undefined && arch.feet) soldier.feet = arch.feet;
    });
  }

  private autoAdvanceSlot() {
    for (let i = this.selectedSoldierIndex + 1; i < this.openSlots; i++) {
      if (!this.config.soldiers[i]) {
        this.selectedSoldierIndex = i;
        return;
      }
    }
  }

  public render() {
    const lastFocusId = document.activeElement?.getAttribute("data-focus-id");
    FocusManager.saveFocus();
    this.saveScrollPositions();

    this.container.className = "screen equipment-screen flex-col h-full";
    this.container.style.display = "flex";
    this.container.style.overflow = "hidden";

    this.inspector.setSoldier(this.config.soldiers[this.selectedSoldierIndex]);

    this.container.innerHTML = "";
    this.container.appendChild(this.buildUI());

    this.restoreScrollPositions();
    this.restoreFocusAfterRender(lastFocusId);
  }

  private saveScrollPositions() {
    const left = this.container.querySelector(".soldier-list-panel .scroll-content");
    const center = this.container.querySelector(".soldier-equipment-panel .scroll-content");
    const right = this.container.querySelector(".armory-panel .scroll-content");
    if (left) this.savedScrollTop.left = left.scrollTop;
    if (center) this.savedScrollTop.center = center.scrollTop;
    if (right) this.savedScrollTop.right = right.scrollTop;
  }

  private restoreScrollPositions() {
    const left = this.container.querySelector(".soldier-list-panel .scroll-content");
    const center = this.container.querySelector(".soldier-equipment-panel .scroll-content");
    const right = this.container.querySelector(".armory-panel .scroll-content");
    if (left) left.scrollTop = this.savedScrollTop.left;
    if (center) center.scrollTop = this.savedScrollTop.center;
    if (right) right.scrollTop = this.savedScrollTop.right;
  }

  private restoreFocusAfterRender(lastFocusId: string | null | undefined) {
    if (!FocusManager.restoreFocus(this.container)) {
      if (lastFocusId?.startsWith("supply-plus-")) {
        const minusBtn = this.container.querySelector(`[data-focus-id="${lastFocusId.replace("plus", "minus")}"]`) as HTMLElement;
        if (minusBtn) minusBtn.focus();
      }
    }
  }

  private getRightPanelTitle(): string {
    const isSlotEmpty = !this.config.soldiers[this.selectedSoldierIndex];
    if (this.recruitMode) return t(I18nKeys.screen.equipment.procurement);
    if (this.reviveMode) return t(I18nKeys.screen.equipment.integral_restoration);
    if (isSlotEmpty) return t(I18nKeys.screen.equipment.asset_reserve);
    return t(I18nKeys.screen.equipment.logistics_supplies);
  }

  private buildUI() {
    const rightPanelTitle = this.getRightPanelTitle();
    const activeSoldiers = this.config.soldiers.filter(s => !!s).length;
    // Only the tutorial mission itself has nowhere to go back to.
    const canBack = !this.isPrologue;
    const canLaunch = this.isCampaign && this.hasNodeSelected && !this.isShop && !!this.onLaunch;

    return (
      <Fragment>
        {this.briefing && (
          <div class="mission-briefing" style={{ padding: "8px 12px", color: "var(--color-accent)", flexShrink: "0" }}>
            {t(I18nKeys.screen.equipment.next_mission, { briefing: this.briefing })}
          </div>
        )}
        <div class="flex-row flex-grow p-10 gap-10 equipment-main-content">
          <div class="panel soldier-list-panel">
            <h2 class="panel-title">{t(I18nKeys.screen.equipment.roster)}</h2>
            <div class="scroll-content">
              {this.renderSoldierListItems()}
              {this.renderSittingOut()}
            </div>
          </div>

          <div class="panel soldier-equipment-panel">
            <h2 class="panel-title">{t(I18nKeys.screen.equipment.loadout)}</h2>
            <div class="scroll-content">
              {this.inspector.renderDetails()}
            </div>
          </div>

          <div class="panel armory-panel roster-panel">
            <h2 class="panel-title">{rightPanelTitle}</h2>
            <div class="scroll-content roster-list">
              {this.renderRightPanelContent()}
            </div>
            {this.renderRightPanelActions()}
          </div>
        </div>

        <div class="flex-row justify-end p-10 gap-10" style={{ flexShrink: "0", borderTop: "1px solid var(--color-border-strong)", backgroundColor: "var(--color-surface-elevated)" }}>
          {canBack && (
            <button
              class="back-button"
              data-focus-id="btn-back"
              style={{ margin: "0", height: "32px", padding: "0 15px", fontSize: "0.9em", display: "flex", alignItems: "center" }}
              onClick={() => this.onBack(this.config)}
            >
              {this.isShop ? t(I18nKeys.screen.equipment.exit_hub) : t(I18nKeys.common.back)}
            </button>
          )}
          {canLaunch && (
            <button
              class="primary-button"
              id="btn-launch-mission"
              style={{
                background: "var(--color-hive)",
                borderColor: "var(--color-hive)",
                margin: "0",
                height: "32px",
                padding: "0 15px",
                fontSize: "0.9em",
                display: "flex",
                alignItems: "center",
                opacity: activeSoldiers === 0 ? 0.5 : 1
              }}
              data-focus-id="btn-launch-mission"
              disabled={activeSoldiers === 0}
              title={activeSoldiers === 0 ? t(I18nKeys.screen.equipment.assign_asset_tooltip) : ""}
              onClick={() => this.onLaunch?.(this.config)}
            >
              {t(I18nKeys.screen.equipment.authorize_operation)}
            </button>
          )}
        </div>
      </Fragment>
    );
  }

  private renderSoldierListItems() {
    const items = [];
    for (let i = 0; i < 4; i++) {
      const soldier = this.config.soldiers[i];
      if (soldier) {
        // The squad's setup has no rank or experience: the roster does.
        const enlisted = this.isCampaign
          ? this.manager.getState()?.roster.find((s) => s.id === soldier.id)
          : undefined;
        const shown = enlisted
          ? { ...soldier, level: enlisted.level, xp: enlisted.xp }
          : soldier;
        const item = SoldierWidget.render(shown, {
          context: "roster",
          selected: this.selectedSoldierIndex === i,
          prefix: `${i + 1}. `,
          onClick: () => {
            this.selectedSoldierIndex = i;
            this.recruitMode = false;
            this.reviveMode = false;
            this.render();
          },
        });
        item.setAttribute("data-focus-id", `soldier-slot-${i}`);

        if (this.canChangeSlot(i)) {
          const removeBtn = (
            <button
              class="remove-soldier-btn slot-remove"
              data-focus-id={`remove-soldier-${i}`}
              tabindex="-1"
              title={t(I18nKeys.screen.equipment.deallocate_roster)}
              onClick={(e: Event) => {
                e.stopPropagation();
                this.config.soldiers.splice(i, 1);
                this.render();
              }}
            >×</button>
          ) as HTMLElement;
          item.style.position = "relative";
          item.appendChild(removeBtn);
        }
        items.push(item);
      } else {
        const activeClass = this.selectedSoldierIndex === i ? "active" : "";
        const locked = !this.canChangeSlot(i);
        const disabledClass = locked ? "disabled" : "";
        items.push(
          <div
            class={`menu-item clickable ${activeClass} ${disabledClass}`}
            data-focus-id={`soldier-slot-${i}`}
            tabindex={locked ? -1 : 0}
            // A touch screen centres a menu item in a row, which ran the slot's
            // name into its hint (voidlock-esce9).
            style={{ marginBottom: "8px", padding: "8px 12px", flexDirection: "column" }}
            onClick={() => {
              if (locked) return;
              this.selectedSoldierIndex = i;
              this.recruitMode = false;
              this.reviveMode = false;
              this.render();
              const recruitBtn = this.container.querySelector('[data-focus-id="recruit-btn-large"]') as HTMLElement;
              if (recruitBtn) recruitBtn.focus();
              else {
                const firstRight = this.container.querySelector(".armory-panel .clickable:not(.disabled)") as HTMLElement;
                if (firstRight) firstRight.focus();
              }
            }}
            onKeyDown={(e: KeyboardEvent) => {
              if (!locked && (e.key === "Enter" || e.key === " ")) {
                this.selectedSoldierIndex = i;
                this.recruitMode = false;
                this.reviveMode = false;
                this.render();
                e.preventDefault();
              }
            }}
          >
            <div style={{ fontWeight: "bold", color: this.selectedSoldierIndex === i ? "var(--color-primary)" : "var(--color-text-dim)", fontSize: "0.9em" }}>
              {i + 1}. {t(I18nKeys.screen.equipment.empty_slot)}
            </div>
            <div style={{ fontSize: "0.75em", color: "var(--color-text-muted)", marginTop: "2px" }}>
              {locked ? t(I18nKeys.screen.equipment.slot_restricted) : t(isTouchScreen()
                ? I18nKeys.screen.equipment.tap_to_allocate
                : I18nKeys.screen.equipment.click_to_allocate)}
            </div>
          </div>
        );
      }
    }
    return items;
  }

  private renderRightPanelContent() {
    const isSlotEmpty = !this.config.soldiers[this.selectedSoldierIndex];

    if (this.recruitMode) {
      return this.renderRecruitmentItems();
    } if (this.reviveMode) {
      return this.renderReviveItems();
    } if (isSlotEmpty) {
      return this.renderRosterPickerItems();
    } 
      return this.renderRightPanelItems();
    
  }

  private renderRightPanelActions() {
    if (!this.isCampaign || this.isShop) return null;
    if (this.recruitMode || this.reviveMode) return null;

    const state = this.manager.getState();
    if (!state?.roster) return null;

    // Recruit and restore stay at the foot of the panel whichever slot is
    // selected, so a full squad can still reach them (regression_tkzi). The
    // dead take no place on the roster: both need a free one.
    if (!this.manager.hasRosterSpace()) return null;

    const canRevive = state.rules?.deathRule === "Clone" && state.roster.some((s) => s.status === "Dead");
    const reviveCost = CAMPAIGN_DEFAULTS.REVIVE_COST;
    const canAffordRevive = typeof this.manager.canAffordRevive === "function"
      ? this.manager.canAffordRevive()
      : state.scrap >= reviveCost;

    return (
      <div class="roster-actions flex-col gap-10" style={{ padding: "10px", borderTop: "1px solid var(--color-border-strong)", backgroundColor: "var(--color-surface-elevated)" }}>
        {canRevive && (
          <div class="flex-col gap-10">
            <h3 class="stat-label" style={{ color: "var(--color-danger)", margin: "0" }}>{t(I18nKeys.screen.equipment.personnel_losses)}</h3>
            <button
              class="menu-button w-full revive-button"
              disabled={!canAffordRevive}
              data-focus-id="btn-revive-large"
              onClick={() => {
                this.reviveMode = true;
                this.render();
              }}
            >
              <div class="btn-label">{t(I18nKeys.screen.equipment.restore_lost)}</div>
              <div class="btn-sub">{t(I18nKeys.common.cost_credits, { cost: reviveCost })}</div>
            </button>
          </div>
        )}
        <button
          class="menu-button w-full"
          data-focus-id="recruit-btn-large"
          disabled={this.isPrologue || state.scrap < 100}
          onClick={() => {
            this.recruitMode = true;
            this.reviveMode = false;
            this.render();
            const first = this.container.querySelector(
              ".armory-panel .clickable:not(.disabled)",
            ) as HTMLElement;
            if (first) first.focus();
          }}
        >
          <div class="btn-label">{t(I18nKeys.screen.equipment.acquire_new)}</div>
          <div class="btn-sub">{t(I18nKeys.common.cost_credits, { cost: 100 })}</div>
        </button>
      </div>
    );
  }

  private renderRosterPickerItems() {
    const state = this.isCampaign ? this.manager.getState() : null;
    if (!state) return this.renderArchetypePickerItems();

    const squadIds = new Set(this.config.soldiers.map((s) => s.id).filter(Boolean));
    const available = state.roster.filter((s) => s.status === "Healthy" && !squadIds.has(s.id));

    const items: (HTMLElement | DocumentFragment)[] = available.map((soldier) => {
      const item = SoldierWidget.render(soldier, {
        context: "roster",
        onClick: () => {
          this.config.soldiers[this.selectedSoldierIndex] = toSquadSoldier(soldier);
          this.autoAdvanceSlot();
          this.render();
        },
      });
      item.setAttribute("data-focus-id", `roster-${soldier.id}`);
      return item;
    });

    items.push(...this.renderWoundedItems(state.roster.filter((s) => s.status === "Wounded")));

    if (items.length === 0) {
      return (
        <div class="flex-col align-center justify-center h-full" style={{ color: "var(--color-text-dim)", padding: "20px", textAlign: "center" }}>
          <div style={{ fontSize: "2em", marginBottom: "10px" }}>📋</div>
          <div>{t(I18nKeys.screen.equipment.no_assets)}</div>
          <div style={{ fontSize: "0.8em", marginTop: "10px" }}>{t(I18nKeys.screen.equipment.acquire_msg)}</div>
        </div>
      );
    }

    return <Fragment>{items}</Fragment>;
  }

  /** Why a hurt soldier is out, and for how long (voidlock-zcyt3). */
  private sittingOutReason(soldier: CampaignSoldier): string {
    const why = soldier.woundCause === "Event"
      ? t(I18nKeys.units.hurt_event)
      : soldier.woundCause === "Mission"
        ? t(I18nKeys.units.hurt_mission_left, {
            hp: soldier.hp,
            maxHp: UnitUtils.calculateEffectiveStats(soldier).maxHp,
          })
        : "";
    const until = t(I18nKeys.units.recovery_missions, {
      missions: soldier.recoveryTime,
      cost: CAMPAIGN_DEFAULTS.HEAL_COST,
    });
    return why ? `${why} ${until}` : until;
  }

  /** Who is out of the squad, under its slots. */
  private renderSittingOut() {
    const state = this.isCampaign ? this.manager.getState() : null;
    const out = state?.roster.filter((s) => s.status === "Wounded") ?? [];
    if (out.length === 0) return null;
    return (
      <div class="sitting-out">
        <h3 class="stat-label">{t(I18nKeys.screen.equipment.sitting_out)}</h3>
        {out.map((s) => (
          <p>
            <strong>{s.name}</strong>. {this.sittingOutReason(s)}
          </p>
        ))}
      </div>
    );
  }

  private renderWoundedItems(wounded: CampaignSoldier[]): HTMLElement[] {
    const cost = CAMPAIGN_DEFAULTS.HEAL_COST;
    return wounded.map((soldier) => {
      const card = SoldierWidget.render(soldier, { context: "roster" });
      card.classList.add("disabled");
      card.removeAttribute("tabindex");
      return (
        <div class="flex-col wounded-soldier">
          {card}
          <button
            class="menu-button w-full"
            data-focus-id={`heal-${soldier.id}`}
            disabled={!this.manager.canAffordHeal()}
            onClick={() => {
              this.manager.healSoldier(soldier.id, cost);
              this.render();
            }}
          >
            <div class="btn-label">{t(I18nKeys.screen.inspector.restore_integrity)}</div>
            <div class="btn-sub">{t(I18nKeys.common.cost_credits, { cost })}</div>
          </button>
        </div>
      ) as HTMLElement;
    });
  }

  private renderRecruitmentItems() {
    const state = this.isCampaign ? this.manager.getState() : null;
    if (!state) return null;

    // Anyone can hire the kinds a first squad is made of; a new profile has
    // unlocked nothing (voidlock-rxw57).
    const archetypes = [
      ...new Set<string>([
        ...CAMPAIGN_DEFAULTS.UNLOCKED_ARCHETYPES,
        ...state.unlockedArchetypes,
      ]),
    ];
    const cost = CAMPAIGN_DEFAULTS.RECRUIT_COST;

    return archetypes.map((archId) => {
      const arch = ArchetypeLibrary[archId];
      if (!arch) return null;

      const item = SoldierWidget.render(arch, {
        context: "squad-builder",
        price: `${cost} CR`,
        onClick: () => {
          const id = this.manager.recruitSoldier(archId);
          if (!id) return;
          const newState = this.manager.getState();
          const soldier = newState?.roster.find((s) => s.id === id);
          const slot = this.slotForNewSoldier();
          if (soldier && slot !== null) {
            this.selectedSoldierIndex = slot;
            this.config.soldiers[slot] = toSquadSoldier(soldier);
            this.autoAdvanceSlot();
          }
          // Paid for: the panel closes, so that it is not bought twice.
          this.recruitMode = false;
          this.render();
        },
      });
      item.setAttribute("data-focus-id", `recruit-${archId}`);
      const canAfford = typeof this.manager.canAffordRecruit === "function"
        ? this.manager.canAffordRecruit()
        : state.scrap >= cost;
      if (!canAfford) {
        item.classList.add("disabled");
        item.style.opacity = "0.5";
        item.style.pointerEvents = "none";
      }
      return item;
    });
  }

  private renderReviveItems() {
    const state = this.isCampaign ? this.manager.getState() : null;
    if (!state) return null;

    const deadSoldiers = state.roster.filter((s) => s.status === "Dead");
    const cost = CAMPAIGN_DEFAULTS.REVIVE_COST;

    if (deadSoldiers.length === 0) {
      return <div style={{ textAlign: "center", color: "var(--color-text-dim)", marginTop: "20px" }}>{t(I18nKeys.screen.equipment.no_deceased_msg)}</div>;
    }

    return deadSoldiers.map((soldier) => {
      const item = SoldierWidget.render(soldier, {
        context: "squad-builder",
        price: `${cost} CR`,
        onClick: () => {
          this.manager.reviveSoldier(soldier.id);
          const newState = this.manager.getState();
          const revived = newState?.roster.find((s) => s.id === soldier.id);
          const slot = this.slotForNewSoldier();
          if (revived && slot !== null) {
            this.selectedSoldierIndex = slot;
            this.config.soldiers[slot] = toSquadSoldier(revived);
            this.autoAdvanceSlot();
          }
          this.reviveMode = false;
          this.render();
        },
      });
      const lastReport = [...state.history].reverse().find((report) =>
        report.soldierResults.some((result) => result.soldierId === soldier.id),
      );
      const result = lastReport?.soldierResults.find((entry) => entry.soldierId === soldier.id);
      const node = state.nodes.find((entry) => entry.id === lastReport?.nodeId);
      const cause = document.createElement("div");
      cause.className = "roster-death-cause";
      cause.textContent = result?.status === "Dead"
        ? deathLine(result) ?? t(I18nKeys.screen.debrief.death_unrecorded)
        : t(I18nKeys.screen.debrief.death_unrecorded);
      if (result?.status === "Dead" && node) {
        const sector = document.createElement("div");
        sector.textContent = campaignSectorLabel(state, node);
        cause.appendChild(sector);
      }
      item.appendChild(cause);
      item.setAttribute("data-focus-id", `revive-${soldier.id}`);
      if (state.scrap < cost) {
        item.classList.add("disabled");
        item.style.opacity = "0.5";
        item.style.pointerEvents = "none";
      }
      return item;
    });
  }

  private renderArchetypePickerItems() {
    return Object.values(ArchetypeLibrary)
      .filter((arch) => arch.id !== "vip")
      .map((arch) => {
        const item = SoldierWidget.render(arch, {
          context: "squad-builder",
          onClick: () => {
            this.config.soldiers[this.selectedSoldierIndex] = {
              name: NameGenerator.generate(PRNG.nondeterministic()),
              archetypeId: arch.id,
              hp: arch.baseHp,
              maxHp: arch.baseHp,
              soldierAim: arch.soldierAim,
              rightHand: arch.rightHand,
              leftHand: arch.leftHand,
              body: arch.body,
              feet: arch.feet,
            };
            this.autoAdvanceSlot();
            this.render();
          },
        });
        item.setAttribute("data-focus-id", `archetype-${arch.id}`);
        return item;
      });
  }

  private renderRightPanelItems() {
    const items = [];
    
    if (this.isStoreLocked) {
      items.push(
        <div class="locked-store-message" style={{ color: "var(--color-info)", padding: "20px", textAlign: "center", border: "1px solid var(--color-info)", borderRadius: "4px", marginBottom: "20px" }}>
          <div style={{ fontSize: "1.5em", marginBottom: "10px" }}>🔒</div>
          <div style={{ fontWeight: "bold", marginBottom: "5px" }}>{t(I18nKeys.screen.equipment.terminal_offline)}</div>
          <div style={{ fontSize: "0.8em", opacity: "0.8" }}>{t(I18nKeys.screen.equipment.terminal_offline_desc)}</div>
        </div>
      );
    }

    items.push(this.inspector.renderArmory());

    if (this.isStoreLocked) {
      return items;
    }

    items.push(
      <h3 style={{ color: "var(--color-primary)", borderBottom: "1px solid var(--color-border)", paddingBottom: "8px", margin: "20px 0 12px 0", fontSize: "1em", letterSpacing: "1px" }}>
        {t(I18nKeys.screen.equipment.global_supplies)}
      </h3>
    );

    const state = this.isCampaign ? this.manager.getState() : null;
    const unlockedItems = state?.unlockedItems ?? [];
    const basicSupplies = ["frag_grenade", "medkit", "mine"];
    const isUnlocked = (id: string) => !state || basicSupplies.includes(id) || unlockedItems.includes(id);

    Object.values(ItemLibrary).filter((i) => i.action && isUnlocked(i.id)).forEach((item) => {
      const count = this.config.inventory?.[item.id] || 0;
      const unspendable = !!state && !this.manager.canSpend(item.cost);
      const reserved = unspendable && state.scrap >= item.cost;
      const plusTitle =
        count >= 2
          ? t(I18nKeys.screen.equipment.max_reached_tooltip)
          : reserved
            ? t(I18nKeys.screen.equipment.credits_reserved_tooltip)
            : "";
      items.push(
        <div class="flex-row justify-between align-center card item-card w-full" data-id={item.id} style={{ marginBottom: "4px", padding: "6px 10px", gap: "8px" }} title={`${t("units.item." + item.id)}\n${t("units.item.desc." + item.id) || ""}`}>
          <div class="flex-col" style={{ flexGrow: "1" }}>
            <div class="supply-item-header" style={{ fontWeight: "bold", fontSize: "0.85em", width: "100%", display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span>{t("units.item." + item.id)}</span>
              <span style={{ color: "var(--color-primary)", fontSize: "0.8em", opacity: "0.8" }}>{state ? t(I18nKeys.common.cost_credits, { cost: item.cost }) : t(I18nKeys.common.free)}</span>
            </div>
          </div>
          <div class="flex-row align-center gap-10">
            <button
              data-focus-id={`supply-minus-${item.id}`}
              style={{ padding: "2px 8px" }}
              onClick={() => {
                const current = this.config.inventory?.[item.id] || 0;
                if (current > 0) {
                  if (this.isCampaign && this.manager.getState()) {
                    this.returnSupply(item.id, item.cost);
                  }
                  this.config.inventory[item.id] = current - 1;
                  this.render();
                }
              }}
            >-</button>
            <span style={{ minWidth: "20px", textAlign: "center" }}>{count}</span>
            <button
              data-focus-id={`supply-plus-${item.id}`}
              style={{ padding: "2px 8px" }}
              disabled={count >= 2 || unspendable}
              title={plusTitle}
              onClick={() => {
                const current = this.config.inventory?.[item.id] || 0;
                if (current < 2) {
                  const s = this.isCampaign ? this.manager.getState() : null;
                  if (s && !this.manager.canSpend(item.cost)) return;
                  if (s) this.buySupply(item.id, item.cost);
                  this.config.inventory[item.id] = current + 1;
                  this.render();
                }
              }}
            >+</button>
          </div>
        </div>
      );
    });

    return items;
  }
}
