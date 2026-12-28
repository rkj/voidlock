// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { setLocale, t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { CampaignNodeTypeSchema } from "@src/shared/schemas/campaign";

describe("sector node tooltip (voidlock-o3usi)", () => {
  it("names every node type in every language", () => {
    for (const locale of ["en-corporate", "en-standard", "pl", "pl-corporate"] as const) {
      setLocale(locale);
      for (const type of CampaignNodeTypeSchema.options) {
        const name = t(I18nKeys.screen.campaign.node_type[type]);
        expect(name).not.toContain("screen.campaign");
      }
    }
    setLocale("pl");
    expect(
      t(I18nKeys.screen.campaign.node_tooltip, {
        type: t(I18nKeys.screen.campaign.node_type.Combat),
      }),
    ).toBe("Węzeł Mapy: Walka");
  });
});
