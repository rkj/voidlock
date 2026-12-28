// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { toSquadSoldier } from "@src/renderer/utils/squadSoldier";
import { SoldierWidget } from "@src/renderer/ui/SoldierWidget";
import { UnitSpawner } from "@src/engine/managers/UnitSpawner";
import { PRNG } from "@src/shared/PRNG";
import { ArchetypeLibrary, MapGeneratorType, type MapDefinition } from "@src/shared/types";
import type { CampaignSoldier } from "@src/shared/campaign_types";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";

const veteran: CampaignSoldier = {
  id: "s1",
  name: "Selby",
  archetypeId: "assault",
  hp: 170,
  // Current health counts the armour; maxHp does not.
  maxHp: 120,
  soldierAim: 95,
  xp: 160,
  level: 2,
  kills: 3,
  missions: 2,
  status: "Healthy",
  recoveryTime: 0,
  equipment: { rightHand: "pulse_rifle", body: "light_recon" },
};

const map: MapDefinition = {
  width: 2,
  height: 1,
  cells: [],
  squadSpawns: [{ x: 0, y: 0 }],
  generatorName: MapGeneratorType.Procedural,
} as unknown as MapDefinition;

describe("deployment cards show the roster's figures (voidlock-zgfvh)", () => {
  it("carries rank, experience and health into the mission", () => {
    const [unit] = new UnitSpawner(new PRNG(1)).spawnSquad(
      map,
      { soldiers: [toSquadSoldier(veteran)], inventory: {} },
    );
    expect(unit.level).toBe(2);
    expect(unit.xp).toBe(160);
    const card = SoldierWidget.render(unit, { context: "roster" });
    expect(card.textContent).toContain(t(I18nKeys.units.lvl, { level: 2 }));
    expect(card.textContent).toContain(
      t(I18nKeys.units.hp_xp_stat, { hp: unit.hp, maxHp: unit.maxHp, xp: 160 }),
    );
    expect(unit.hp).toBe(unit.maxHp);
  });
});

describe("recruit and reserve cards (voidlock-hku6c)", () => {
  it.each(["assault", "medic", "scout", "heavy", "sniper", "demolitionist"])(
    "shows real figures and a translated name for %s",
    (id) => {
      const card = SoldierWidget.render(ArchetypeLibrary[id], { context: "squad-builder" });
      expect(card.querySelector("strong")?.textContent).toBe(t("units.archetype." + id));
      const figures = [...card.querySelectorAll(".squad-builder-card-stats > *")].map(
        (stat) => Number(stat.textContent),
      );
      expect(figures).toHaveLength(5);
      figures.forEach((figure) => expect(figure).toBeGreaterThan(0));
    },
  );

  it("counts armour in a custom soldier's current health", () => {
    const card = SoldierWidget.render(
      { archetypeId: "assault", name: "Ferro", hp: 100, maxHp: 100, body: "light_recon" },
      { context: "roster" },
    );
    expect(card.textContent).toContain(t(I18nKeys.units.hp_xp_stat, { hp: 150, maxHp: 150, xp: 0 }));
  });
});
