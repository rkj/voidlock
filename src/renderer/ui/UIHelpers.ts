import { unitStateName } from "@src/renderer/i18n/unitStateName";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { SPEED_NORMALIZATION_CONST } from "@src/shared/constants";
import type { Weapon } from "@src/shared/types";
import { UnitState } from "@src/shared/types";

export interface DisplayWeaponStats {
  name: string;
  damage: number;
  range: number;
  fireRate: string;
  accuracy: number;
}

export function computeDisplayWeaponStats(
  weapon: Weapon,
  options?: {
    speed?: number;
    accuracyBonus?: number;
    soldierAim?: number;
  }
): DisplayWeaponStats {
  const speed = options?.speed;
  const accuracyBonus = options?.accuracyBonus || 0;
  const soldierAim = options?.soldierAim || 0;

  let scaledFireRate = weapon.fireRate;
  if (speed !== undefined && speed > 0) {
    scaledFireRate = weapon.fireRate * (SPEED_NORMALIZATION_CONST / speed);
  }

  const fireRateStr = scaledFireRate > 0 ? (1000 / scaledFireRate).toFixed(1) : "0";
  const finalAccuracy = (soldierAim > 0 ? soldierAim : 0) + (weapon.accuracy || 0) + accuracyBonus;

  return {
    name: t("units.item." + weapon.id),
    damage: weapon.damage,
    range: weapon.range,
    fireRate: fireRateStr,
    accuracy: finalAccuracy,
  };
}

export interface StatusDisplayInfo {
  label: string;
  colorVar: string;
}

export function getStatusDisplayInfo(status: string): StatusDisplayInfo {
  if (status === "Healthy" || status === UnitState.Idle || status === "Idle") {
    return {
      label: t(I18nKeys.units.status.functional),
      colorVar: "var(--color-primary)",
    };
  }
  if (status === "Wounded") {
    return {
      label: t(I18nKeys.units.status.damaged),
      colorVar: "var(--color-warning)",
    };
  }
  if (status === "Dead" || status === UnitState.Dead || status === "Dead") {
    return {
      label: t(I18nKeys.units.status.integrity_failure),
      colorVar: "var(--color-danger)",
    };
  }
  if (status === "Extracted" || status === UnitState.Extracted || status === "Extracted") {
    return {
      label: t(I18nKeys.units.status.retrieved),
      colorVar: "var(--color-primary)",
    };
  }

  return {
    label: unitStateName(status),
    colorVar: "var(--color-text)",
  };
}
