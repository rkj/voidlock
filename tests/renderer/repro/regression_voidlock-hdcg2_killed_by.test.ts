/**
 * The debrief did not say what killed a soldier, or when (voidlock-hdcg2).
 *
 * @vitest-environment jsdom
 */
import { describe, it, expect } from "vitest";
import { SoldierWidget } from "@src/renderer/ui/SoldierWidget";
import type { SoldierMissionResult } from "@src/shared/campaign_types";

const result = (more: Partial<SoldierMissionResult>): SoldierMissionResult => ({
  soldierId: "s1",
  name: "Hicks",
  xpBefore: 0,
  xpGained: 0,
  kills: 0,
  promoted: false,
  status: "Dead",
  ...more,
});

const line = (res: SoldierMissionResult) =>
  SoldierWidget.render(res, { context: "debrief" }).querySelector(".debrief-death")?.textContent;

describe("voidlock-hdcg2: the debrief says what killed a soldier", () => {
  it("names the alien and the mission time", () => {
    expect(line(result({ killedBy: "warrior-drone", diedAt: 83900 }))).toBe(
      "Killed by Warrior Drone at 01:23",
    );
  });

  it.each([
    ["grenade", "Killed by a grenade at 00:05"],
    ["mine", "Killed by a mine at 00:05"],
  ])("names a %s", (killedBy, text) => {
    expect(line(result({ killedBy, diedAt: 5000 }))).toBe(text);
  });

  it("says so for a report without the cause, and nothing for the living", () => {
    expect(line(result({}))).toBe("Cause of loss not recorded");
    expect(line(result({ extracted: false }))).toBe("Not extracted before closure");
    expect(line(result({ status: "Healthy" }))).toBeUndefined();
  });
});
