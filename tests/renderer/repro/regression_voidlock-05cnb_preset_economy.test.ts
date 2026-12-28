// @vitest-environment jsdom
/**
 * The wizard sent "Open" whatever the preset, so Ironman never started with its
 * Limited economy, and no card said which economy it starts with
 * (voidlock-05cnb).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { setLocale } from "@src/renderer/i18n";
import { NewCampaignWizard } from "@src/renderer/screens/campaign/NewCampaignWizard";

function wizard() {
  setLocale("en-standard");
  const container = document.createElement("div");
  document.body.appendChild(container);
  const start = vi.fn();
  new NewCampaignWizard(container, {
    onStartCampaign: start,
    onBack: () => {},
    metaStats: { prologueCompleted: true } as never,
  }).render();
  const cards = Array.from(container.querySelectorAll<HTMLElement>(".difficulty-card"));
  const select = container.querySelector<HTMLSelectElement>("#campaign-economy-mode")!;
  const sent = () => {
    container.querySelector<HTMLButtonElement>('[data-focus-id="btn-start-campaign"]')!.click();
    return start.mock.calls.at(-1)![2].economyMode;
  };
  return { cards, select, sent };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("voidlock-05cnb: the economy a preset starts with", () => {
  it("is preselected, sent, and follows the chosen card", () => {
    const { cards, sent } = wizard();
    expect(sent()).toBe("Open");
    cards[3].click(); // Ironman
    expect(sent()).toBe("Limited");
    cards[0].click(); // Simulation
    expect(sent()).toBe("Open");
  });

  it("can still be changed by the player", () => {
    const { cards, select, sent } = wizard();
    cards[3].click();
    select.value = "Open";
    expect(sent()).toBe("Open");
  });

  it("is stated on each card", () => {
    const lines = wizard().cards.map((c) => c.querySelector(".difficulty-rules li:last-child")!.textContent);
    expect(lines.map((l) => l!.includes("only in shops"))).toEqual([false, false, false, true]);
  });
});
