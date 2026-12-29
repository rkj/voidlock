import { afterEach, expect, it } from "vitest";
import { getAvailableLocales, setLocale, t } from "@src/renderer/i18n";
import { eventOutcomeText } from "@src/renderer/ui/EventModal";
import { ArchetypeLibrary } from "@src/shared/types/units";
import { CampaignSoldierSchema } from "@src/shared/schemas/campaign";

afterEach(() => setLocale("en-corporate"));

it.each(getAvailableLocales())("voidlock-u1jtr: recruits have display names in %s", (locale) => {
  setLocale(locale);
  for (const archetypeId of Object.keys(ArchetypeLibrary)) {
    const soldier = CampaignSoldierSchema.parse({ id: "new", name: "Saru", archetypeId });
    const key = `units.archetype.${archetypeId}`;
    const line = eventOutcomeText("Raw engine outcome", soldier);
    expect(line).toContain("Saru");
    expect(line).toContain(t(key) === key ? t("common.unknown") : t(key));
    expect(line).not.toContain(key);
    expect(line).not.toContain(`(${archetypeId})`);
  }
});
