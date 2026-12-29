import { createElement, Fragment } from "@src/renderer/jsx";
import type {
  CampaignSoldier,
  SoldierMissionResult} from "@src/shared/campaign_types";
import {
  calculateLevel,
  XP_THRESHOLDS,
} from "@src/shared/campaign_types";
import type {
  Unit,
  Archetype,
  SquadSoldierConfig} from "@src/shared/types";
import {
  UnitState,
  ArchetypeLibrary,
  WeaponLibrary,
  ItemLibrary
} from "@src/shared/types";
import { Icons } from "@src/renderer/Icons";
import { StatDisplayComponent } from "@src/renderer/ui/StatDisplay";
import { UnitUtils } from "@src/shared/utils/UnitUtils";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enemyName, isEnemyType } from "@src/renderer/i18n/enemyName";
import { unitActionName, unitStateName } from "@src/renderer/i18n/unitStateName";
import { computeDisplayWeaponStats, getStatusDisplayInfo } from "./UIHelpers";

export type SoldierWidgetData =
  | CampaignSoldier
  | Unit
  | SoldierMissionResult
  | Archetype
  | SquadSoldierConfig;

export interface SoldierWidgetOptions {
  context: "tactical" | "debrief" | "roster" | "squad-builder";
  selected?: boolean;
  prefix?: string;
  price?: string;
  onClick?: (e: Event) => void;
  onDoubleClick?: (e: MouseEvent) => void;
  isDeployed?: boolean; // for squad-builder
  /** Debrief: how a soldier who has since been restored was lost. */
  restoredAfter?: "killed" | "left";
}

interface WeaponHUDStats {
  name: string;
  damage: number;
  range: number;
  accuracy: number;
  fireRate: string;
}

// --- Helper Functions ---

function getEquipment(data: SoldierWidgetData): {
  rightHand?: string;
  leftHand?: string;
} {
  if ("equipment" in data && data.equipment) {
    return data.equipment;
  }
  const res: { rightHand?: string; leftHand?: string } = {};
  if ("rightHand" in data && typeof data.rightHand === "string") {
    res.rightHand = data.rightHand;
  }
  if ("leftHand" in data && typeof data.leftHand === "string") {
    res.leftHand = data.leftHand;
  }
  return res;
}

function getName(data: SoldierWidgetData): string {
  // A kind of soldier is named in the player's language (voidlock-hku6c).
  if ("baseHp" in data) return t("units.archetype." + data.id);
  if ("name" in data && data.name) return data.name;
  if ("soldierId" in data && data.soldierId) return data.soldierId;
  if ("id" in data && data.id) return data.id;
  return t(I18nKeys.common.unknown);
}

function getTacticalNumber(data: SoldierWidgetData): number | undefined {
  if ("tacticalNumber" in data) return data.tacticalNumber;
  return undefined;
}

function getSoldierStatusInfo(data: SoldierWidgetData) {
  const statusRaw = "status" in data && data.status
    ? String(data.status)
    : "state" in data && data.state
      ? String(data.state)
      : "Healthy";
  return getStatusDisplayInfo(statusRaw);
}

function getStatus(data: SoldierWidgetData): string {
  return getSoldierStatusInfo(data).label;
}

function getLevel(data: SoldierWidgetData): number {
  if ("level" in data && typeof data.level === "number") return data.level;
  if ("xp" in data && typeof data.xp === "number")
    return calculateLevel(data.xp);
  if ("xpBefore" in data && typeof data.xpBefore === "number")
    return calculateLevel(data.xpBefore);
  return 1;
}

function getItemName(id?: string): string {
  if (!id) return t(I18nKeys.units.empty_weapon);
  const item = WeaponLibrary[id] || ItemLibrary[id];
  return item ? t("units.item." + item.id) : id;
}

function getWeaponStats(unit: Unit, weaponId?: string): WeaponHUDStats | null {
  if (!weaponId) return null;
  const weapon = WeaponLibrary[weaponId];
  if (!weapon) return null;

  const displayStats = computeDisplayWeaponStats(weapon, {
    speed: unit.stats.speed,
    accuracyBonus: unit.stats.equipmentAccuracyBonus,
    soldierAim: unit.stats.soldierAim,
  });

  return {
    name: displayStats.name,
    damage: displayStats.damage,
    range: displayStats.range,
    accuracy: displayStats.accuracy,
    fireRate: displayStats.fireRate,
  };
}

// --- Components ---

export function TacticalSoldier(props: {
  unit: Unit;
  displayName: string;
}) {
  const { unit, displayName } = props;
  const policyIcon = unit.engagementPolicy === "IGNORE" ? "🏃" : "⚔️";
  const burdenIcon = unit.carriedObjectiveId ? " 📦" : "";

  // In the player's language (voidlock-2yhpq).
  let statusText = unit.engagementPolicy === "IGNORE" && unit.state === UnitState.Attacking
    ? t(I18nKeys.units.state.holding_fire)
    : unitStateName(unit.state);
  if (unit.activeCommand) {
    const cmd = unit.activeCommand;
    const cmdLabel = unitActionName(cmd.label || cmd.type);
    statusText = `${cmdLabel} (${statusText})`;
  }
  if (unit.commandQueue && unit.commandQueue.length > 0) {
    statusText += ` (+${unit.commandQueue.length})`;
  }
  // The dead have no orders.
  if (unit.state === UnitState.Dead) {
    statusText = t(I18nKeys.units.status.dead);
  }
  // Damage can take the engine's hit points below zero.
  const hp = Math.max(0, unit.hp);

  const hpPercent =
    unit.state === UnitState.Dead ? 0 : (unit.hp / unit.maxHp) * 100;

  // The number is the key that selects the soldier, so only the name may be
  // shortened when the card is too narrow (voidlock-fcb5y).
  const unitNumber = / \(\d+\)$/.exec(displayName)?.[0] ?? "";
  const unitName = displayName.slice(0, displayName.length - unitNumber.length);

  const lhStats = getWeaponStats(unit, unit.leftHand);
  const rhStats = getWeaponStats(unit, unit.rightHand);

  return (
    <Fragment>
      <div class="soldier-info-header">
        <div class="soldier-identity">
          <span class="u-icon">{policyIcon}</span>
          <strong class="u-id">
            <span class="u-name">{unitName}</span>
            <span class="u-number">{unitNumber}</span>
          </strong>
          <span class="u-burden">{burdenIcon}</span>
        </div>
        <span class="u-hp">
          {hp}/{unit.maxHp}
        </span>
      </div>
      <div class="soldier-base-stats">
        <span class="u-speed-box">
          <StatDisplayComponent
            icon={Icons.Speed}
            value={unit.stats.speed}
            title={t(I18nKeys.hud.stat.speed)}
          />
        </span>
      </div>
      <div class="soldier-weapon-stats">
        <div
          class={`u-lh-row weapon-row ${unit.activeWeaponId === unit.leftHand && !!unit.leftHand ? "active-weapon" : ""}`}
        >
          <span class="weapon-label">{t(I18nKeys.units.left_hand_short)}</span>
          <span class="u-lh-stats weapon-stats-list">
            {lhStats ? (
              <Fragment>
                <StatDisplayComponent
                  icon={Icons.Damage}
                  value={lhStats.damage}
                  title={t(I18nKeys.hud.stat.damage)}
                />
                <StatDisplayComponent
                  icon={Icons.Accuracy}
                  value={lhStats.accuracy}
                  title={t(I18nKeys.hud.stat.accuracy)}
                />
                <StatDisplayComponent
                  icon={Icons.Rate}
                  value={lhStats.fireRate}
                  title={t(I18nKeys.hud.stat.rate)}
                />
                <StatDisplayComponent
                  icon={Icons.Range}
                  value={lhStats.range}
                  title={t(I18nKeys.hud.stat.range)}
                />
              </Fragment>
            ) : (
              <span class="weapon-empty">{t(I18nKeys.units.empty_weapon)}</span>
            )}
          </span>
        </div>
        <div
          class={`u-rh-row weapon-row ${unit.activeWeaponId === unit.rightHand && !!unit.rightHand ? "active-weapon" : ""}`}
        >
          <span class="weapon-label">{t(I18nKeys.units.right_hand_short)}</span>
          <span class="u-rh-stats weapon-stats-list">
            {rhStats ? (
              <Fragment>
                <StatDisplayComponent
                  icon={Icons.Damage}
                  value={rhStats.damage}
                  title={t(I18nKeys.hud.stat.damage)}
                />
                <StatDisplayComponent
                  icon={Icons.Accuracy}
                  value={rhStats.accuracy}
                  title={t(I18nKeys.hud.stat.accuracy)}
                />
                <StatDisplayComponent
                  icon={Icons.Rate}
                  value={rhStats.fireRate}
                  title={t(I18nKeys.hud.stat.rate)}
                />
                <StatDisplayComponent
                  icon={Icons.Range}
                  value={rhStats.range}
                  title={t(I18nKeys.hud.stat.range)}
                />
              </Fragment>
            ) : (
              <span class="weapon-empty">{t(I18nKeys.units.empty_weapon)}</span>
            )}
          </span>
        </div>
      </div>
      <div class="soldier-status-row">
        <span class="u-status-text">{statusText}</span>
      </div>
      <div
        class="hp-bar"
        role="progressbar"
        aria-valuenow={unit.state === UnitState.Dead ? 0 : unit.hp}
        aria-valuemin="0"
        aria-valuemax={unit.maxHp}
        aria-label={t(I18nKeys.hud.health)}
      >
        <div class="hp-fill" style={{ width: `${hpPercent}%` }}></div>
      </div>
    </Fragment>
  );
}

function causeName(cause: string): string {
  if (cause === "grenade") return t(I18nKeys.screen.debrief.cause_grenade);
  if (cause === "mine") return t(I18nKeys.screen.debrief.cause_mine);
  // A report is stored as text: a value this build does not know is not shown.
  return isEnemyType(cause)
    ? enemyName(cause)
    : t(I18nKeys.screen.debrief.cause_unrecognised);
}

/** Mission time in milliseconds as mm:ss. */
function missionClock(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`;
}

/**
 * How a soldier was lost, in words. Without a recorded killer the soldier
 * either did not get out or the report does not say (voidlock-ilcs7).
 */
function deathLine(
  res: SoldierMissionResult,
  restoredAfter?: "killed" | "left",
): string | null {
  const debrief = I18nKeys.screen.debrief;
  if (res.killedBy) {
    return t(debrief.killed_by, {
      cause: causeName(res.killedBy),
      time: res.diedAt === undefined ? "--:--" : missionClock(res.diedAt),
    });
  }
  if (res.status !== "Dead") return null;
  if (res.extracted !== false) return t(debrief.death_unrecorded);
  // The note on a restored squad already says so.
  return restoredAfter === "left" ? null : t(debrief.not_extracted);
}

export function DebriefSoldier(props: {
  res: SoldierMissionResult;
  displayName: string;
  currentLevel: number;
  restoredAfter?: "killed" | "left";
}) {
  const { res, displayName, currentLevel, restoredAfter } = props;
  const statusInfo = restoredAfter
    ? {
        label: t(I18nKeys.units.status.restored),
        colorVar: "var(--color-info)",
      }
    : getSoldierStatusInfo(res);
  const status = statusInfo.label;
  const statusColor = statusInfo.colorVar;
  const death = deathLine(res, restoredAfter);

  // Progress within the grade the soldier holds after this mission
  // (voidlock-eot8v).
  const xpAfter = res.xpBefore + res.xpGained;
  const gradeAfter = Math.max(currentLevel, calculateLevel(xpAfter));
  const gradeStart = XP_THRESHOLDS[gradeAfter - 1] ?? 0;
  const gradeEnd = XP_THRESHOLDS[gradeAfter];
  const toPercent = (xp: number) =>
    gradeEnd === undefined
      ? 100
      : (Math.max(0, xp - gradeStart) / (gradeEnd - gradeStart)) * 100;

  const progressBefore = toPercent(res.xpBefore);
  const progressAfter = toPercent(xpAfter);

  return (
    <Fragment>
      <div class="flex-row justify-between align-center">
        <span class="soldier-name-lvl">
          {displayName} <span class="soldier-lvl">{t(I18nKeys.units.lvl, { level: currentLevel })}</span>
        </span>
        <span
          class="soldier-status-badge"
          style={{ color: statusColor, borderColor: statusColor }}
        >
          {status}
        </span>
      </div>

      {death && <div class="debrief-loss-note debrief-death">{death}</div>}

      {restoredAfter && (
        <div class="debrief-loss-note">
          {t(
            restoredAfter === "killed"
              ? I18nKeys.screen.debrief.lost_killed
              : I18nKeys.screen.debrief.lost_left,
          )}
        </div>
      )}

      <div class="debrief-xp-container">
        <div class="flex-row justify-between xp-text">
          <span>
            {t(I18nKeys.units.xp_gained, { xpAfter, xpGained: res.xpGained })}
          </span>
          <span>
            {gradeEnd === undefined
              ? t(I18nKeys.units.xp_max, { xp: xpAfter })
              : t(I18nKeys.units.xp_progress, {
                  xpAfter: xpAfter - gradeStart,
                  nextLevelThreshold: gradeEnd - gradeStart,
                })}
          </span>
        </div>
        <div
          class="debrief-xp-bar"
          role="progressbar"
          aria-valuenow={Math.round(Math.min(100, progressAfter))}
          aria-valuemin="0"
          aria-valuemax="100"
          aria-label={t(I18nKeys.hud.experience)}
        >
          <div
            class="debrief-xp-fill-before"
            style={{ width: `${progressBefore}%` }}
          ></div>
          <div
            class="debrief-xp-fill-after"
            style={{ width: `${progressAfter}%` }}
          ></div>
        </div>
      </div>

      <div class="flex-row gap-20 debrief-stats-summary">
        <span>
          {t(I18nKeys.screen.debrief.biologicals_neutralized)} <span class="highlight-text">{res.kills}</span>
        </span>
        {res.promoted && (
          <span class="promo-text">{t(I18nKeys.units.level_up)} ({t(I18nKeys.units.lvl, { level: res.newLevel || currentLevel + 1 })})</span>
        )}
      </div>

      {/* Who sits out, and why (voidlock-zcyt3). */}
      {res.status === "Wounded" && res.recoveryTime ? (
        <div class="recovery-text">
          {res.healthLost
            ? `${t(I18nKeys.units.hurt_mission, { lost: res.healthLost })} `
            : ""}
          {t(I18nKeys.units.recovery_missions, {
            missions: res.recoveryTime,
            cost: CAMPAIGN_DEFAULTS.HEAL_COST,
          })}
        </div>
      ) : null}
    </Fragment>
  );
}

export function RosterSoldier(props: {
  data: CampaignSoldier | SquadSoldierConfig;
  displayName: string;
  level: number;
  options: SoldierWidgetOptions;
}) {
  const { data, displayName, level, options } = props;
  const statusInfo = getSoldierStatusInfo(data);
  const status = statusInfo.label;
  const statusColor = statusInfo.colorVar;

  const archId =
    "archetypeId" in data && typeof data.archetypeId === "string"
      ? data.archetypeId
      : "id" in data && typeof data.id === "string"
        ? data.id
        : undefined;

  const archetype =
    (archId && t("units.archetype." + archId)) || archId || t(I18nKeys.common.unknown);

  const equipment = getEquipment(data);
  const rh = getItemName(equipment.rightHand);
  const lh = getItemName(equipment.leftHand);
  const equipmentText = `${rh} / ${lh}`;

  const xp = "xp" in data && typeof data.xp === "number" ? data.xp : 0;
  const stats = UnitUtils.calculateEffectiveStats(data);
  const maxHp = stats.maxHp;
  // A custom soldier has no past: armour put on them is part of their health
  // (voidlock-zcyt3).
  const isCustom = !("id" in data && data.id);
  const hp = isCustom
    ? maxHp
    : "hp" in data && typeof data.hp === "number" ? Math.max(0, data.hp) : 0;

  return (
    <Fragment>
      <div class="roster-item-header">
        <strong class={options.selected ? "active-name" : ""}>
          {displayName}
        </strong>
        <div class="roster-item-meta">
          {options.price && <span class="roster-price">{options.price}</span>}
          <span class="badge">{t(I18nKeys.units.lvl, { level })}</span>
        </div>
      </div>
      <div class="roster-item-details">
        <span>
          {archetype} | {equipmentText}
        </span>
        <span class="roster-item-status" style={{ color: statusColor }}>{status}</span>
      </div>
      <div class="roster-item-stats">
        {t(I18nKeys.units.hp_xp_stat, { hp, maxHp, xp })}
      </div>
    </Fragment>
  );
}

export function SquadBuilderSoldier(props: {
  data: Archetype | SquadSoldierConfig;
  displayName: string;
  level: number;
  options: SoldierWidgetOptions;
}) {
  const { data, displayName, level, options } = props;
  let arch: Archetype | undefined;

  if ("archetypeId" in data && data.archetypeId) {
    arch = ArchetypeLibrary[data.archetypeId];
  } else if ("id" in data && data.id && ArchetypeLibrary[data.id]) {
    arch = ArchetypeLibrary[data.id];
  }

  const status = getStatus(data);
  // A recruit or reserve card stands for a kind of soldier with that kind's
  // own kit (voidlock-hku6c).
  const effectiveStats = UnitUtils.calculateEffectiveStats(
    "baseHp" in data
      ? {
          archetypeId: data.id,
          maxHp: data.baseHp,
          soldierAim: data.soldierAim,
          rightHand: data.rightHand,
          leftHand: data.leftHand,
          body: data.body,
          feet: data.feet,
        }
      : data,
  );
  
  const archName = arch ? t("units.archetype." + arch.id) : "";
  const name = getName(data);
  const subTitle = archName && archName !== name ? `${archName} ` : "";

  return (
    <Fragment>
      <div class="squad-builder-card-header">
        <strong>{displayName}</strong>
        {options.price && (
          <span class="squad-builder-price">{options.price}</span>
        )}
      </div>
      <div class="squad-builder-card-subtitle">
        {subTitle}{t(I18nKeys.units.lvl, { level })} | {t(I18nKeys.units.status_label, { status })}
      </div>
      <div class="squad-builder-card-stats">
        <StatDisplayComponent
          icon={Icons.Speed}
          value={effectiveStats.speed}
          title={t(I18nKeys.hud.stat.speed)}
        />
        <StatDisplayComponent
          icon={Icons.Accuracy}
          value={effectiveStats.accuracy}
          title={t(I18nKeys.hud.stat.accuracy)}
        />
        <StatDisplayComponent
          icon={Icons.Damage}
          value={effectiveStats.damage}
          title={t(I18nKeys.hud.stat.damage)}
        />
        <StatDisplayComponent
          icon={Icons.Rate}
          value={effectiveStats.fireRateDisplay}
          title={t(I18nKeys.hud.stat.shots_per_sec)}
        />
        <StatDisplayComponent
          icon={Icons.Range}
          value={effectiveStats.attackRange}
          title={t(I18nKeys.hud.stat.range)}
        />
      </div>
    </Fragment>
  );
}

export interface SoldierWidgetElement extends HTMLElement {
  __soldierWidgetOptions?: SoldierWidgetOptions;
  __soldierWidgetListenersAttached?: boolean;
  __soldierWidgetHash?: string;
}

export class SoldierWidget {
  public static render(
    data: SoldierWidgetData,
    options: SoldierWidgetOptions,
  ): HTMLElement {
    const container = document.createElement("div");
    this.update(container, data, options);
    return container;
  }

  private static applyBaseClasses(container: HTMLElement, options: SoldierWidgetOptions, rawStatus: string) {
    const contextClass = `soldier-widget-${options.context}`;
    if (!container.classList.contains("soldier-widget")) container.classList.add("soldier-widget");
    if (!container.classList.contains("soldier-item")) container.classList.add("soldier-item");
    if (!container.classList.contains(contextClass)) container.classList.add(contextClass);

    if (options.context === "roster") {
      if (!container.classList.contains("menu-item")) container.classList.add("menu-item");
    } else if (options.context === "debrief") {
      if (!container.classList.contains("debrief-item")) container.classList.add("debrief-item");
    } else if (options.context === "squad-builder" || options.context === "tactical") {
      if (!container.classList.contains("soldier-card")) container.classList.add("soldier-card");
    }

    container.classList.toggle("selected", !!options.selected);
    container.classList.toggle("active", !!options.selected && options.context === "roster");
    container.classList.toggle("dead", rawStatus === "Dead");
    container.classList.toggle("wounded", rawStatus === "Wounded");
    container.classList.toggle("extracted", rawStatus === "Extracted");
  }

  private static applyClickHandlers(container: HTMLElement, options: SoldierWidgetOptions) {
    const el = container as SoldierWidgetElement;
    el.__soldierWidgetOptions = options;
    if (!options.onClick) return;

    if (el.__soldierWidgetListenersAttached) {
      return;
    }

    el.__soldierWidgetListenersAttached = true;
    el.classList.add("clickable");
    el.tabIndex = 0;

    el.addEventListener("click", (e) => {
      const currentOptions = el.__soldierWidgetOptions;
      currentOptions?.onClick?.(e);
    });

    el.addEventListener("dblclick", (e) => {
      const currentOptions = el.__soldierWidgetOptions;
      currentOptions?.onDoubleClick?.(e);
    });

    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const currentOptions = el.__soldierWidgetOptions;
        if (currentOptions?.onClick) {
          currentOptions.onClick(e);
          e.preventDefault();
        }
      }
    });
  }

  private static buildContent(params: {
    data: SoldierWidgetData;
    options: SoldierWidgetOptions;
    displayName: string;
    level: number;
    rawStatus: string;
    container: HTMLElement;
  }): HTMLElement | DocumentFragment | undefined {
    const { data, options, displayName, level, rawStatus, container } = params;
    switch (options.context) {
      case "tactical":
        return (<TacticalSoldier unit={data as Unit} displayName={displayName} />) as HTMLElement;
      case "debrief":
        // A restored soldier is not drawn as a dead one.
        if (options.restoredAfter) {
          container.classList.remove("dead", "wounded");
        }
        return (<DebriefSoldier res={data as SoldierMissionResult} displayName={displayName} currentLevel={level} restoredAfter={options.restoredAfter} />) as HTMLElement;
      case "roster": {
        const info = getSoldierStatusInfo(data);
        container.style.borderLeft = `4px solid ${info.colorVar}`;
        return (<RosterSoldier data={data as CampaignSoldier | SquadSoldierConfig} displayName={displayName} level={level} options={options} />) as HTMLElement;
      }
      case "squad-builder":
        container.classList.toggle("deployed", !!options.isDeployed);
        container.classList.toggle("disabled", rawStatus !== "Healthy");
        return (<SquadBuilderSoldier data={data as Archetype | SquadSoldierConfig} displayName={displayName} level={level} options={options} />) as HTMLElement;
    }
  }

  private static getSoldierWidgetHash(data: SoldierWidgetData, options: SoldierWidgetOptions): string {
    const parts: string[] = [
      options.context,
      String(!!options.selected),
      options.prefix || "",
      options.price || "",
      String(!!options.isDeployed)
    ];

    parts.push(getName(data));
    parts.push(String(getTacticalNumber(data) ?? ""));
    parts.push(String(getLevel(data)));
    parts.push(getStatus(data));

    if ("hp" in data && typeof data.hp === "number") {
      parts.push(String(data.hp));
    }
    if ("maxHp" in data && typeof data.maxHp === "number") {
      parts.push(String(data.maxHp));
    }
    if ("xp" in data && typeof data.xp === "number") {
      parts.push(String(data.xp));
    }
    if ("xpBefore" in data && typeof data.xpBefore === "number") {
      parts.push(String(data.xpBefore));
    }
    if ("xpGained" in data && typeof data.xpGained === "number") {
      parts.push(String(data.xpGained));
    }
    if ("promoted" in data && typeof data.promoted === "boolean") {
      parts.push(String(data.promoted));
    }
    if ("recoveryTime" in data && typeof data.recoveryTime === "number") {
      parts.push(String(data.recoveryTime));
    }
    if ("activeCommand" in data && data.activeCommand) {
      const cmd = data.activeCommand as { label?: string; type?: string };
      parts.push(cmd.label || "");
      parts.push(cmd.type || "");
    }
    if ("commandQueue" in data && data.commandQueue) {
      parts.push(String(data.commandQueue.length));
    }
    if ("leftHand" in data && typeof data.leftHand === "string") {
      parts.push(data.leftHand);
    }
    if ("rightHand" in data && typeof data.rightHand === "string") {
      parts.push(data.rightHand);
    }
    if ("activeWeaponId" in data && typeof data.activeWeaponId === "string") {
      parts.push(data.activeWeaponId);
    }
    const eq = getEquipment(data);
    parts.push(eq.leftHand || "");
    parts.push(eq.rightHand || "");

    if ("stats" in data && data.stats) {
      const stats = data.stats as { speed?: number; soldierAim?: number; equipmentAccuracyBonus?: number; accuracy?: number; damage?: number };
      parts.push(String(stats.speed || ""));
      parts.push(String(stats.soldierAim || ""));
      parts.push(String(stats.equipmentAccuracyBonus || ""));
      parts.push(String(stats.accuracy || ""));
      parts.push(String(stats.damage || ""));
    }
    if ("engagementPolicy" in data) {
      parts.push(String((data as Record<string, unknown>).engagementPolicy || ""));
    }
    if ("carriedObjectiveId" in data) {
      parts.push(String((data as Record<string, unknown>).carriedObjectiveId || ""));
    }

    return parts.join("|");
  }

  public static update(
    container: HTMLElement,
    data: SoldierWidgetData,
    options: SoldierWidgetOptions,
  ): void {
    const el = container as SoldierWidgetElement;
    const hash = SoldierWidget.getSoldierWidgetHash(data, options);
    if (el.__soldierWidgetHash === hash) {
      const rawStatus = "status" in data && data.status
        ? data.status
        : "state" in data && data.state
          ? data.state
          : "Healthy";
      el.classList.toggle("selected", !!options.selected);
      el.classList.toggle("active", !!options.selected && options.context === "roster");
      el.classList.toggle("dead", rawStatus === "Dead");
      el.classList.toggle("wounded", rawStatus === "Wounded");
      el.classList.toggle("extracted", rawStatus === "Extracted");

      el.__soldierWidgetOptions = options;
      return;
    }
    el.__soldierWidgetHash = hash;

    const rawStatus = "status" in data && data.status
      ? data.status
      : "state" in data && data.state
        ? data.state
        : "Healthy";

    SoldierWidget.applyBaseClasses(el, options, String(rawStatus));
    SoldierWidget.applyClickHandlers(el, options);

    const name = getName(data);
    const tacticalNumber = getTacticalNumber(data);
    let displayName = tacticalNumber ? `${name} (${tacticalNumber})` : name;
    if (options.prefix) displayName = `${options.prefix}${displayName}`;
    const level = getLevel(data);

    el.innerHTML = "";
    const content = SoldierWidget.buildContent({ data, options, displayName, level, rawStatus: String(rawStatus), container: el });
    if (content) el.appendChild(content);
  }
}
