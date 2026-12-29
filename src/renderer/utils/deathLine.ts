import type { SoldierMissionResult } from "@src/shared/campaign_types";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enemyName, isEnemyType } from "@src/renderer/i18n/enemyName";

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
export function deathLine(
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

