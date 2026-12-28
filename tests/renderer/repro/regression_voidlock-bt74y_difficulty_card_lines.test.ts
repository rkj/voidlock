// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { setLocale } from "@src/renderer/i18n";
import { NewCampaignWizard } from "@src/renderer/screens/campaign/NewCampaignWizard";

describe("difficulty cards (voidlock-bt74y)", () => {
  it("say what each preset does, with no line shared by all four", () => {
    setLocale("en-standard");
    const container = document.createElement("div");
    new NewCampaignWizard(container, {
      onStartCampaign: () => {},
      onBack: () => {},
      metaStats: { prologueCompleted: true } as any,
    }).render();

    const cards = Array.from(container.querySelectorAll(".difficulty-card")).map(
      (card) =>
        Array.from(card.querySelectorAll("li")).map((li) => li.textContent),
    );
    expect(cards).toEqual([
      [
        "Fallen soldiers: back after the mission",
        "Starting Credits: 1000",
        "Lost mission: try it again, nothing lost",
        "Tactical Pause: Enabled",
        "Weapons and armour: before each mission; half price in shops",
      ],
      [
        "Fallen soldiers: revive for 200 Credits",
        "Starting Credits: 600",
        "Lost mission: soldiers left behind die, no retry",
        "Tactical Pause: Enabled",
        "Weapons and armour: before each mission; half price in shops",
      ],
      [
        "Fallen soldiers: gone for good",
        "Starting Credits: 400",
        "Lost mission: soldiers left behind die, no retry",
        "Tactical Pause: Enabled",
        "Weapons and armour: before each mission; half price in shops",
      ],
      [
        "Fallen soldiers: gone for good",
        "Starting Credits: 200",
        "Lost mission: the campaign ends",
        "Tactical Pause: Disabled (briefings still hold the game)",
        "Weapons and armour: only in shops",
      ],
    ]);
  });
});
