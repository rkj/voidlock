import type { CampaignState } from "@src/shared/campaign_types";

/**
 * The mission after the prologue, where the tutorial walks the player through
 * the Ready Room. It exists only when the prologue was not skipped.
 */
export function isReadyRoomTutorial(state: CampaignState | null): boolean {
  return state?.history?.length === 1 && !state.rules?.skipPrologue;
}
