import { describe, it, expect } from "vitest";
import { HIVE } from "@src/engine/config/GameConstants";
import { EnemyType, MissionType } from "@src/shared/types";
import { startCampaignMission } from "@tests/helpers/CampaignMissionFactory";

function hive(node: "Boss" | "Elite", bossHiveHp?: number) {
  const { engine } = startCampaignMission({
    seed: 7,
    mission: MissionType.DestroyHive,
    node,
    tuning: bossHiveHp ? { bossHiveHp } : undefined,
  });
  return engine.getState().enemies.find((e) => e.type === EnemyType.Hive)!;
}

describe("voidlock-58jed: a preset can carry the boss hive's health", () => {
  it("gives the boss hive the mission's health", () => {
    expect(hive("Boss", 500)).toMatchObject({ hp: 500, maxHp: 500 });
  });

  it("keeps HIVE.BOSS_HP without one, and leaves the elite hive alone", () => {
    expect(hive("Boss").maxHp).toBe(HIVE.BOSS_HP);
    expect(hive("Elite", 500).maxHp).toBe(HIVE.ELITE_HP);
  });
});
