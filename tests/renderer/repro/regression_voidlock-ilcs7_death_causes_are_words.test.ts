// @vitest-environment jsdom
import { describe, it, expect, afterAll } from "vitest";
import { SoldierWidget } from "@src/renderer/ui/SoldierWidget";
import { I18nKeys, setLocale, t } from "@src/renderer/i18n";
import { enemyName } from "@src/renderer/i18n/enemyName";
import { enCorporate } from "@src/renderer/i18n/locales/en-corporate";
import { enStandard } from "@src/renderer/i18n/locales/en-standard";
import { pl } from "@src/renderer/i18n/locales/pl";
import { plCorporate } from "@src/renderer/i18n/locales/pl-corporate";
import { EnemyArchetypeLibrary } from "@src/content/libraries";
import { EnemyType, type DeathCause } from "@src/shared/types/units";
import type { SoldierMissionResult } from "@src/shared/campaign_types";

/** No death line may print an internal id (voidlock-ilcs7). */

// A cause added to DeathCause without a line here fails the type check.
const BLASTS: Record<Exclude<DeathCause, EnemyType>, string> = {
  grenade: I18nKeys.screen.debrief.cause_grenade,
  mine: I18nKeys.screen.debrief.cause_mine,
};

const LOCALES: [string, Record<string, string>][] = [
  ["en-corporate", enCorporate],
  ["en-standard", enStandard],
  ["pl", pl],
  ["pl-corporate", plCorporate],
];

const ENEMIES = [
  ...new Set<string>([
    ...Object.values(EnemyType),
    ...Object.keys(EnemyArchetypeLibrary),
    ...Object.values(EnemyArchetypeLibrary).map((a) => a.type),
  ]),
];

const line = (more: Partial<SoldierMissionResult>) =>
  SoldierWidget.render(
    {
      soldierId: "s1",
      name: "Hicks",
      xpBefore: 0,
      xpGained: 0,
      kills: 0,
      promoted: false,
      status: "Dead",
      ...more,
    },
    { context: "debrief" },
  ).querySelector(".debrief-death")?.textContent ?? "";

describe.each(LOCALES)("death lines in %s", (locale, words) => {
  afterAll(() => setLocale("en-corporate"));

  /** The locale's own text for a key: falling back to English is a miss. */
  const own = (key: string) => {
    expect(words[key], `${locale} lacks ${key}`).toBeTruthy();
    return words[key];
  };
  const killedBy = (cause: string) =>
    own(I18nKeys.screen.debrief.killed_by)
      .replace("{cause}", cause)
      .replace("{time}", "00:05");

  it.each(ENEMIES)("names the alien %s", (type) => {
    setLocale(locale);
    const name = enemyName(type);

    expect(name).not.toBe(type);
    expect(Object.values(words)).toContain(name);
    expect(line({ killedBy: type, diedAt: 5000 })).toBe(killedBy(name));
  });

  it.each(Object.entries(BLASTS))("names a %s", (cause, key) => {
    setLocale(locale);
    expect(line({ killedBy: cause, diedAt: 5000 })).toBe(killedBy(own(key)));
  });

  it("hides an id this build does not know", () => {
    setLocale(locale);
    const text = line({ killedBy: "xeno-melee", diedAt: 5000 });

    expect(text).toBe(killedBy(own(I18nKeys.screen.debrief.cause_unrecognised)));
    expect(text).not.toContain("xeno");
  });

  it("says in words what it knows when no killer was recorded", () => {
    setLocale(locale);
    const debrief = I18nKeys.screen.debrief;

    expect(line({})).toBe(own(debrief.death_unrecorded));
    expect(line({ extracted: false })).toBe(own(debrief.not_extracted));
    expect(line({ status: "Healthy" })).toBe("");
    expect(t(debrief.death_unrecorded)).not.toContain("screen.");
  });
});
