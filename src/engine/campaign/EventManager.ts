import type {
  CampaignEventDefinition,
  CampaignNode,
  CampaignState,
  EventChoice,
} from "@src/shared/campaign_types";
import { PRNG } from "@src/shared/PRNG";
import { MissionType } from "@src/shared/types";
import {
  DEFAULT_ARCHETYPES,
} from "@src/engine/config/CampaignDefaults";
import { CampaignEvents } from "@src/content/CampaignEvents";
import { NodeProgression } from "./NodeProgression";
import { RosterManager } from "./RosterManager";

/**
 * Handles narrative event logic for the campaign.
 */
export class EventManager {
  /**
   * The event a node holds, and the PRNG its choices are resolved with.
   * Both follow from the node's map seed.
   */
  public static drawEvent(node: CampaignNode): {
    event: CampaignEventDefinition;
    prng: PRNG;
  } {
    const prng = new PRNG(node.mapSeed);
    const event = CampaignEvents[Math.floor(prng.next() * CampaignEvents.length)];
    return { event, prng };
  }

  /**
   * Applies the outcome of a narrative event choice.
   */
  public applyEventChoice({
    state,
    nodeId,
    choice,
    prng,
  }: {
    state: CampaignState;
    nodeId: string;
    choice: EventChoice;
    prng: PRNG;
  }): { text: string; ambush: boolean } {
    let outcomeText = "";
    let ambushOccurred = false;

    if (choice.cost) {
      if (choice.cost.scrap) {
        if (state.scrap < choice.cost.scrap)
          throw new Error("Not enough Credits.");
        state.scrap -= choice.cost.scrap;
        outcomeText += `Spent ${choice.cost.scrap} Credits. `;
      }
      if (choice.cost.intel) {
        if (state.intel < choice.cost.intel)
          throw new Error("Not enough intel.");
        state.intel -= choice.cost.intel;
        outcomeText += `Spent ${choice.cost.intel} Intel. `;
      }
    }

    // 2. Handle Risks
    if (choice.risk && prng.next() < choice.risk.chance) {
      if (choice.risk.damage) {
        const healthyRoster = state.roster.filter((s) => s.status === "Healthy");
        if (healthyRoster.length > 0) {
          const victim = healthyRoster[Math.floor(prng.next() * healthyRoster.length)];
          const damageAmount = Math.floor(victim.maxHp * choice.risk.damage);
          victim.hp -= damageAmount;
          if (victim.hp <= 0) {
            victim.hp = 0;
            victim.status = "Wounded";
            victim.woundCause = "Event";
            victim.recoveryTime = 2; // Extra recovery time for event injuries
            outcomeText += `${victim.name} was seriously injured! `;
          } else {
            outcomeText += `${victim.name} took ${damageAmount} damage. `;
          }
        }
      }
      if (choice.risk.ambush) {
        ambushOccurred = true;
        outcomeText += "It's an ambush! ";
      }
    }

    // 3. Handle Rewards
    if (!ambushOccurred && choice.reward) {
      outcomeText += this.applyRewards(state, choice.reward, prng);
    }

    if (outcomeText === "") outcomeText = "Nothing was gained and nothing was lost.";

    // 4. Advance campaign
    if (!ambushOccurred) {
      NodeProgression.advanceWithoutMission(state, nodeId, 0, 0);
    } else {
      const node = state.nodes.find((n) => n.id === nodeId);
      if (node) {
        node.type = "Combat";
        node.eventAmbush = true;
        node.missionType = MissionType.DestroyHive;
      }
    }

    return { text: outcomeText.trim(), ambush: ambushOccurred };
  }

  private applyRewards(
    state: CampaignState,
    reward: NonNullable<EventChoice["reward"]>,
    prng: PRNG,
  ): string {
    let text = "";
    if (reward.scrap) {
      state.scrap += reward.scrap;
      text += `Gained ${reward.scrap} Credits. `;
    }
    if (reward.intel) {
      state.intel += reward.intel;
      text += `Gained ${reward.intel} Intel. `;
    }
    if (reward.recruit) {
      if (!RosterManager.hasSpace(state)) {
        text += "A survivor wanted to join, but the roster is full. ";
      } else {
        const archetypes =
          state.unlockedArchetypes.length > 0
            ? state.unlockedArchetypes
            : [...DEFAULT_ARCHETYPES];
        const archId = archetypes[Math.floor(prng.next() * archetypes.length)];

        const newSoldier = RosterManager.addSoldier(state, archId, prng);
        text += `Recruited ${newSoldier.name} (${archId}). `;
      }
    }
    return text;
  }
}
