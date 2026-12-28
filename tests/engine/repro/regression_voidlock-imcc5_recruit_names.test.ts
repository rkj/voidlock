/**
 * A hire is named from the list the starting squad is named from, never with a
 * name already on the roster (voidlock-imcc5).
 */
import { describe, it, expect } from "vitest";
import { CampaignManager } from "@src/engine/campaign/CampaignManager";
import { MetaManager } from "@src/engine/campaign/MetaManager";
import { RosterUtils } from "@src/engine/campaign/RosterUtils";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { SOLDIER_NAMES } from "@src/engine/config/SoldierNames";
import { PRNG } from "@src/shared/PRNG";
import type { CampaignSoldier } from "@src/shared/campaign_types";

const named = (names: string[]) =>
  names.map((name) => ({ name }) as CampaignSoldier);

describe("voidlock-imcc5: names of hires", () => {
  it.each([1, 2, 3, 4, 5])("seed %i: hires get fresh flavour names", (seed) => {
    const storage = new MockStorageProvider();
    const manager = new CampaignManager(storage, new MetaManager(storage));
    manager.startNewCampaign({ seed, difficulty: "Simulation" });
    manager.getState()!.scrap = 100000;

    while (manager.recruitSoldier("assault") !== null) {
      if (manager.getState()!.roster.length >= 12) break;
    }

    const names = manager.getState()!.roster.map((s) => s.name);
    expect(names.length).toBe(12);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(SOLDIER_NAMES).toContain(name);
  });

  it("still gives a name of its own when the list is used up", () => {
    const roster = named([...SOLDIER_NAMES]);

    const name = RosterUtils.getRandomName(roster, new PRNG(1));

    expect(SOLDIER_NAMES).not.toContain(name);
    expect(SOLDIER_NAMES).toContain(name.replace(/ 2$/, ""));
  });
});
