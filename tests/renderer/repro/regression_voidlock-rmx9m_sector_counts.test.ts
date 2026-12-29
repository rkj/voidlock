/** @vitest-environment jsdom */
import { afterEach, expect, it } from "vitest";
import { rulesForDifficulty } from "@src/engine/campaign/DifficultyPresets";
import { SectorMapGenerator } from "@src/engine/generators/SectorMapGenerator";
import { campaignSectorLabel, sectorCount } from "@src/renderer/campaign/sectorNumber";
import { setLocale } from "@src/renderer/i18n";
import { CampaignStateSchema } from "@src/shared/schemas/campaign";

afterEach(() => setLocale("en-corporate"));

it.each([
  [1.0, 7, false],
  [1.0, 7, true],
  [0.5, 13, false],
  [0.5, 13, true],
])("voidlock-rmx9m: growth %s counts %s sectors (skip Orientation: %s)", (mapGrowthRate, total, skipPrologue) => {
  const rules = { ...rulesForDifficulty("Standard"), mapGrowthRate, skipPrologue };
  const nodes = SectorMapGenerator.generate({ seed: 7, rules });
  const boss = nodes.find((node) => node.type === "Boss");
  if (!boss) throw new Error("No boss sector");
  const state = CampaignStateSchema.parse({
    version: "1.0.0", seed: 7, nodes, rules, roster: [],
    currentSector: total - 1, currentNodeId: boss.id,
  });

  expect(sectorCount(nodes)).toBe(total);
  expect(campaignSectorLabel(state)).toBe(`Sector ${total} of ${total}`);
  setLocale("pl");
  expect(campaignSectorLabel(state)).toBe(`Sektor ${total} z ${total}`);
});
