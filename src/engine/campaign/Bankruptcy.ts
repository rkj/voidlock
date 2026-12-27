import type { CampaignNode, CampaignState } from "@src/shared/campaign_types";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import { EventManager } from "./EventManager";
import { NodeProgression } from "./NodeProgression";
import { RosterManager } from "./RosterManager";

/**
 * A campaign is bankrupt only when nothing the player can still do puts a
 * deployable (Healthy) soldier on the roster.
 */

/** Is a soldier ready, or can the player pay for one right now? */
function canFieldSoldierNow(state: CampaignState): boolean {
  const { roster, scrap, rules } = state;
  const has = (status: "Healthy" | "Wounded" | "Dead") =>
    roster.some((s) => s.status === status);
  const space = RosterManager.hasSpace(state);

  return (
    has("Healthy") ||
    (scrap >= CAMPAIGN_DEFAULTS.HEAL_COST && has("Wounded")) ||
    (scrap >= CAMPAIGN_DEFAULTS.REVIVE_COST &&
      rules.deathRule === "Clone" &&
      space &&
      has("Dead")) ||
    (scrap >= CAMPAIGN_DEFAULTS.RECRUIT_COST && space)
  );
}

/**
 * Every state the campaign can be in after passing `node` without a mission.
 * Events draw from the node's map seed, so their outcomes are known.
 */
function statesPast(state: CampaignState, node: CampaignNode): CampaignState[] {
  if (node.type === "Shop") {
    const next = structuredClone(state);
    NodeProgression.advanceWithoutMission(next, node.id, 0, 0);
    return [next];
  }
  if (node.type !== "Event") return [];

  return EventManager.drawEvent(node)
    .event.choices.filter(
      (choice) =>
        (choice.cost?.scrap ?? 0) <= state.scrap &&
        (choice.cost?.intel ?? 0) <= state.intel,
    )
    .map((choice) => {
      const next = structuredClone(state);
      const { prng } = EventManager.drawEvent(node);
      new EventManager().applyEventChoice({
        state: next,
        nodeId: node.id,
        choice,
        prng,
      });
      return next;
    });
}

/**
 * Can the player still field a soldier, now or by first passing through shop
 * and event nodes (where the wounded rest and events pay out)?
 */
export function canStillFieldSoldier(state: CampaignState): boolean {
  if (canFieldSoldierNow(state)) return true;

  return state.nodes
    .filter((node) => node.status === "Accessible")
    .some((node) => statesPast(state, node).some(canStillFieldSoldier));
}
