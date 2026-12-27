import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import type { GameRules } from "@src/shared/campaign_types";

/**
 * What the player calls a difficulty. The internal ids are not those names: the
 * "Standard" preset is the "Hard" card (voidlock-ok55b).
 */
export function difficultyName(difficulty: GameRules["difficulty"]): string {
  const keys = I18nKeys.screen.campaign.wizard;
  switch (difficulty) {
    case "Simulation":
      return t(keys.diff_simulation);
    case "Clone":
      return t(keys.diff_clone);
    case "Standard":
      return t(keys.diff_standard);
    case "Ironman":
      return t(keys.diff_ironman);
  }
}
