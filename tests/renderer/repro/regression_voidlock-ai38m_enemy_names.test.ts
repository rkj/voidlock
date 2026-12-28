// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { setLocale } from "@src/renderer/i18n";
import { enemyName } from "@src/renderer/i18n/enemyName";
import { enemyMapIcon } from "@src/renderer/visuals/enemyIcon";
import { EnemyType } from "@src/shared/types/units";
import { UnitStyle } from "@src/shared/types";

describe("enemy names and icons (voidlock-ai38m)", () => {
  afterEach(() => setLocale("en-corporate"));

  it.each(["en-standard", "en-corporate", "pl", "pl-corporate"])(
    "names every enemy type in %s",
    (locale) => {
      setLocale(locale);
      for (const type of Object.values(EnemyType)) {
        const name = enemyName(type);
        expect(name, type).not.toBe(type);
        expect(name, type).not.toContain("enemy.name");
      }
    },
  );

  it("draws the icon the map draws", () => {
    const icon = (type: string, unitStyle: UnitStyle) =>
      enemyMapIcon(type, {
        unitStyle,
        getAssetUrl: (name) => `/assets/${name}.webp`,
        hiveImage: "hive.svg",
      });

    expect(icon("warrior-drone", UnitStyle.TacticalIcons)).toContain("<polygon");
    expect(icon("swarm-melee", UnitStyle.TacticalIcons)).toContain("<circle");
    expect(icon("hive", UnitStyle.TacticalIcons)).toContain("<rect");
    expect(icon("warrior-drone", UnitStyle.Sprites)).toContain("xeno_drone_2");
    expect(icon("lurker", UnitStyle.Sprites)).toContain("<polygon");
  });
});
