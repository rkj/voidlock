import type {
  CampaignEventDefinition,
  CampaignSoldier,
  EventChoice,
} from "@src/shared/campaign_types";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import type { ModalService, ModalInstance } from "./ModalService";

export class EventModal {
  constructor(
    private modalService: ModalService,
    private onChoice: (choice: EventChoice) => void,
    /** What the player can spend: a choice costing more is unavailable. */
    private resources: { scrap: number; intel: number },
  ) {}

  private canAfford(choice: EventChoice): boolean {
    return (
      (choice.cost?.scrap ?? 0) <= this.resources.scrap &&
      (choice.cost?.intel ?? 0) <= this.resources.intel
    );
  }

  public async show(event: CampaignEventDefinition) {
    return this.modalService.show({
      title: event.title,
      message: event.id === "distress_signal"
        ? t(I18nKeys.common.beacon_intro)
        : event.text,
      zIndex: 1000,
      buttons: [
        {
          label: t(I18nKeys.common.back),
          isCancel: true,
          onClick: (modal) => modal.close(),
        },
      ],
      content: (instance: ModalInstance) => {
        const choicesContainer = document.createElement("div");
        choicesContainer.className = "event-choices flex-col gap-10";

        event.choices.forEach((choice) => {
          const btn = document.createElement("button");
          btn.className = "event-choice-button flex-col align-start p-15";
          btn.disabled = !this.canAfford(choice);

          const label = document.createElement("div");
          label.textContent = choice.label;
          label.className = "event-choice-label";
          btn.appendChild(label);

          if (choice.description) {
            const desc = document.createElement("div");
            desc.textContent = event.id === "distress_signal" && choice.reward?.recruit
              ? t(I18nKeys.common.beacon_odds)
              : choice.description;
            desc.className = "event-choice-desc";
            btn.appendChild(desc);
          }

          // Show costs/rewards/risks
          const details = document.createElement("div");
          details.className = "event-choice-details flex-row gap-10";

          if (choice.cost?.scrap) {
            const span = document.createElement("span");
            span.textContent = `${t(I18nKeys.common.cost)} ${t(I18nKeys.common.cost_credits, { cost: choice.cost.scrap })}`;
            span.className = "event-choice-cost";
            details.appendChild(span);
          }

          if (choice.reward) {
            const rewards: string[] = [];
            if (choice.reward.scrap)
              rewards.push(t(I18nKeys.common.cost_credits, { cost: choice.reward.scrap }));
            if (choice.reward.intel)
              rewards.push(t(I18nKeys.common.intel_value, { intel: choice.reward.intel }));
            if (choice.reward.recruit) rewards.push(t(I18nKeys.common.new_asset));

            if (rewards.length > 0) {
              const span = document.createElement("span");
              span.textContent = `${t(I18nKeys.common.reward)} ${rewards.join(", ")}`;
              span.className = "event-choice-reward";
              details.appendChild(span);
            }
          }

          if (choice.risk && event.id !== "distress_signal") {
            const span = document.createElement("span");
            span.textContent = `${t(I18nKeys.common.risk)} ${t(I18nKeys.common.chance_of_danger, { chance: Math.floor(choice.risk.chance * 100) })}`;
            span.className = "event-choice-risk";
            details.appendChild(span);
          }

          if (details.children.length > 0) {
            btn.appendChild(details);
          }

          btn.onclick = () => {
            instance.close();
            this.onChoice(choice);
          };

          choicesContainer.appendChild(btn);
        });
        return choicesContainer;
      },
    });
  }
}

export function eventOutcomeText(text: string, recruit?: CampaignSoldier): string {
  if (!recruit) return text;
  const key = `units.archetype.${recruit.archetypeId}`;
  const label = t(key);
  return t(I18nKeys.common.event_recruited, {
    name: recruit.name,
    role: label === key ? t(I18nKeys.common.unknown) : label,
  });
}

export class OutcomeModal {
  constructor(
    private modalService: ModalService,
    private onConfirm: () => void,
  ) {}

  public async show(title: string, text: string) {
    // The outcome has already been applied, so every way of closing the dialog
    // (button, Escape, browser Back) has to continue.
    let confirmed = false;
    return this.modalService.show({
      title,
      message: text,
      zIndex: 1100,
      onClose: () => {
        if (confirmed) return;
        confirmed = true;
        this.onConfirm();
      },
      buttons: [
        {
          label: t(I18nKeys.common.continue),
          isPrimary: true,
          onClick: (modal) => modal.close(),
        },
      ],
    });
  }
}
