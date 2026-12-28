// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { setLocale } from "@src/renderer/i18n";
import { NewCampaignWizard } from "@src/renderer/screens/campaign/NewCampaignWizard";

describe("new campaign advanced options (voidlock-jnpaz)", () => {
  it("offer no scaling or scarcity slider and send neither value", () => {
    setLocale("en-standard");
    const container = document.createElement("div");
    document.body.appendChild(container);
    const start = vi.fn();
    new NewCampaignWizard(container, {
      onStartCampaign: start,
      onBack: () => {},
      metaStats: { prologueCompleted: true } as any,
    }).render();

    expect(container.querySelectorAll('input[type="range"]')).toHaveLength(0);

    container
      .querySelector<HTMLButtonElement>('[data-focus-id="btn-start-campaign"]')!
      .click();
    const overrides = start.mock.calls[0][2];
    expect(overrides).not.toHaveProperty("scaling");
    expect(overrides).not.toHaveProperty("scarcity");
    // The economy choice is read by the equipment screen and stays.
    expect(overrides.economyMode).toBe("Open");
    container.remove();
  });
});
