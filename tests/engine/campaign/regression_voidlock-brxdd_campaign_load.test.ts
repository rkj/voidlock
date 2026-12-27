import { describe, it, expect, vi } from "vitest";
import type { CampaignState } from "@src/shared/campaign_types";
import { createManager, KEY, newCampaign, requireState } from "./helpers";

const OLD_KEY = "voidlock_campaign_state";

/** A stored campaign, as parsed JSON, changed by `edit`. */
function stored(edit: (data: Record<string, unknown>) => void) {
  const { state } = newCampaign("Clone");
  const data: Record<string, unknown> = JSON.parse(JSON.stringify(state));
  edit(data);
  return data;
}

function load(data: unknown, key: string = KEY) {
  const context = createManager();
  context.storage.save(key, data);
  const save = vi.spyOn(context.storage, "save");
  const remove = vi.spyOn(context.storage, "remove");
  const loaded = context.manager.load();
  // Loading never writes: the stored save stays as it was found.
  expect(save).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
  return { ...context, loaded, result: context.manager.getLoadResult() };
}

describe("voidlock-brxdd [A12]: a save loads playable or is refused", () => {
  it.each([
    ["an empty object", {}, "not-a-campaign"],
    ["a string", "campaign", "not-a-campaign"],
    ["a future version", stored((d) => (d.version = "2.0.0")), "unsupported-version"],
    ["a next minor version", stored((d) => (d.version = "1.1")), "unsupported-version"],
    ["a garbled version", stored((d) => (d.version = "banana")), "unsupported-version"],
    ["a broken field", stored((d) => (d.roster = 7)), "invalid"],
    [
      "a route lost after missions were played",
      stored((d) => {
        d.nodes = [];
        d.currentNodeId = "node-0-0";
        d.history = [
          {
            nodeId: "node-0-0",
            seed: 1,
            result: "Won",
            aliensKilled: 0,
            scrapGained: 0,
            intelGained: 0,
            timeSpent: 0,
            soldierResults: [],
          },
        ];
      }),
      "no-route",
    ],
    [
      "a route whose connections all dangle",
      stored((d) => {
        const nodes = d.nodes as CampaignState["nodes"];
        nodes.forEach((n) => {
          if (n.rank === 0) n.connections = ["gone"];
        });
      }),
      "no-route",
    ],
  ])("refuses %s", (_name, data, reason) => {
    const { manager, loaded, result } = load(data);

    expect(loaded).toBe(false);
    expect(manager.getState()).toBeNull();
    expect(result).toMatchObject({ status: "refused", reason });
  });

  it("refuses a save with history but no roster", () => {
    const data = stored((d) => {
      d.roster = [];
      d.history = [
        {
          nodeId: "x",
          seed: 1,
          result: "Won",
          aliensKilled: 0,
          scrapGained: 0,
          intelGained: 0,
          timeSpent: 0,
          soldierResults: [],
        },
      ];
    });

    expect(load(data).result).toMatchObject({
      status: "refused",
      reason: "no-soldiers",
    });
  });

  it("builds the missing route and roster of a campaign never played", () => {
    const { manager, loaded, result } = load({ seed: 9999 });

    expect(loaded).toBe(true);
    expect(result).toEqual({ status: "loaded", migrated: true });
    const state = requireState(manager);
    expect(state.roster).toHaveLength(4);
    expect(state.nodes.some((n) => n.status === "Accessible")).toBe(true);
    expect(state.nodes.some((n) => n.type === "Boss")).toBe(true);
  });

  it("reopens the route of an active save with no accessible node", () => {
    const data = stored((d) => {
      (d.nodes as CampaignState["nodes"]).forEach((n) => (n.status = "Hidden"));
    });

    const { manager, loaded, result } = load(data);

    expect(loaded).toBe(true);
    expect(result).toEqual({ status: "loaded", migrated: true });
    expect(manager.getAvailableNodes().map((n) => n.rank)).toEqual([0]);
  });

  it("loads a squad that can no longer be fielded as defeated", () => {
    const data = stored((d) => {
      (d.roster as CampaignState["roster"]).forEach((s) => (s.status = "Dead"));
      d.scrap = 0;
      (d.nodes as CampaignState["nodes"]).forEach((n) => {
        if (n.type !== "Boss") n.type = "Combat";
      });
    });

    const { manager, loaded } = load(data);

    expect(loaded).toBe(true);
    expect(manager.getState()?.status).toBe("Defeat");
  });

  it("leaves a legacy save under its old key until the next real save", () => {
    const data = stored(() => undefined);
    const { manager, storage } = load(data, OLD_KEY);
    expect(storage.load(OLD_KEY)).not.toBeNull();
    expect(storage.load(KEY)).toBeNull();

    manager.renameSoldier(requireState(manager).roster[0].id, "Moss");

    expect(storage.load(KEY)).not.toBeNull();
    expect(storage.load(OLD_KEY)).toBeNull();
  });

  it.each(["reset", "deleteSave"] as const)(
    "%s does not let a legacy save come back",
    (method) => {
      const { manager } = load(stored(() => undefined), OLD_KEY);

      manager[method]();

      expect(manager.load()).toBe(false);
      expect(manager.getState()).toBeNull();
    },
  );

  it("drops the campaign in memory when a reload is refused", () => {
    const { manager, storage } = newCampaign("Clone");
    storage.save(KEY, {});

    expect(manager.load()).toBe(false);
    expect(manager.getState()).toBeNull();
    expect(storage.load(KEY)).toEqual({});
  });

  it("refuses through loadWithSync without writing", async () => {
    const { manager, storage } = createManager();
    storage.save(KEY, {});
    Object.assign(storage, { loadWithSync: async () => ({}) });
    const save = vi.spyOn(storage, "save");

    expect(await manager.loadWithSync()).toBe(false);
    expect(manager.getLoadResult().status).toBe("refused");
    expect(save).not.toHaveBeenCalled();
  });
});
