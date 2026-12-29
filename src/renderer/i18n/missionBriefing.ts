import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import type { CampaignNode } from "@src/shared/campaign_types";
import { MissionType } from "@src/shared/types";

const types = I18nKeys.mission.type;

const NAMES: Record<MissionType, string> = {
  [MissionType.Default]: types.default,
  [MissionType.RecoverIntel]: types.recover_intel,
  [MissionType.ExtractArtifacts]: types.extract_artifacts,
  [MissionType.DestroyHive]: types.destroy_hive,
  [MissionType.EscortVIP]: types.escort_vip,
  [MissionType.Prologue]: types.prologue,
};

/**
 * What the mission at a node asks for, or nothing where the campaign has not
 * set one. An escort says that there is a VIP (voidlock-j8t1k).
 */
export function missionBriefing(node: CampaignNode | null): string {
  if (!node?.missionType || node.type === "Shop" || node.type === "Event") {
    return "";
  }
  const name = t(NAMES[node.missionType]);
  return node.missionType === MissionType.EscortVIP
    ? `${name}. ${t(I18nKeys.mission.type.escort_vip_brief)}`
    : name;
}
