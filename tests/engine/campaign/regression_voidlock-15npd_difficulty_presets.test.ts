import { describe, it, expect } from "vitest";
import { newCampaign } from "./helpers";

describe("voidlock-15npd [A43]: the four wizard presets are distinct", () => {
  it.each([
    ["Simulation", "Simulation", true, 1000, 2, 0.5],
    ["Clone", "Clone", true, 600, 3, 1.0],
    ["Standard", "Iron", true, 400, 4, 1.5],
    ["Ironman", "Iron", false, 200, 5, 2.0],
  ])(
    "%s",
    (difficulty, deathRule, pause, scrap, baseEnemies, growth) => {
      const { state } = newCampaign(difficulty);

      expect(state.rules).toMatchObject({
        difficulty,
        deathRule,
        allowTacticalPause: pause,
        startingScrap: scrap,
        baseEnemyCount: baseEnemies,
        enemyGrowthPerMission: growth,
      });
      expect(state.scrap).toBe(scrap);
    },
  );

  it("only Clone lets a dead soldier be revived for credits", () => {
    for (const [difficulty, revivable] of [
      ["Clone", true],
      ["Standard", false],
      ["Ironman", false],
    ] as const) {
      const { manager, state } = newCampaign(difficulty);
      state.scrap = 500;
      state.roster[0].status = "Dead";

      expect(manager.reviveSoldier(state.roster[0].id), difficulty).toBe(
        revivable,
      );
      expect(state.scrap, difficulty).toBe(revivable ? 300 : 500);
    }
  });
});
