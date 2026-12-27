/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  reload,
  closeApp,
  nav,
  screens,
  pause,
  press,
  click,
  startCampaign,
  campaign,
  openNode,
  report,
  shell,
  modalCount,
  historyIds,
  expectOn,
  screenContexts,
  displayedScreens,
  simulation,
} from "./harness";
import { describe, it, expect, afterEach, vi } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import type { ScreenId } from "@src/renderer/ScreenManager";

let app: GameApp;
afterEach(() => closeApp(app));

const tabs = () =>
  Array.from(
    document.querySelectorAll("#screen-campaign-shell .shell-tab"),
    (tab) => tab.getAttribute("data-id") ?? "",
  );
const clickTab = (id: string) =>
  click(`#screen-campaign-shell .shell-tab[data-id="${id}"]`);

async function waitForScreen(id: ScreenId) {
  await vi.waitFor(() => expect(screens(app).getCurrentScreen()).toBe(id));
  await expectOn(app, id);
}

describe("campaign shell tabs", () => {
  const starts: [string, () => void][] = [
    ["sector map", () => click("#btn-menu-campaign")],
    ["custom setup", () => click("#btn-menu-custom")],
    ["statistics", () => click("#btn-menu-statistics")],
  ];

  it.each(starts)(
    "every tab reachable from the %s opens, and Back returns",
    async (_name, open) => {
      app = await newApp();
      startCampaign(app);
      open();
      const offered = tabs();
      expect(offered.length).toBeGreaterThan(1);

      // Walk every ordered pair of tabs on offer.
      for (const first of offered) {
        for (const second of offered) {
          if (first === second) continue;
          if (!tabs().includes(first)) continue;
          clickTab(first);
          expect(shell().tab).toBe(first);
          if (!tabs().includes(second)) continue;
          const from = screens(app).getCurrentScreen();
          clickTab(second);
          expect(shell().tab).toBe(second);
          const to = screens(app).getCurrentScreen();
          if (to === from) continue;
          nav(app).goBack();
          await waitForScreen(from);
          expect(shell().tab).toBe(first);
        }
      }
    },
    30_000,
  );
});

describe("a refused transition", () => {
  it("changes nothing: no screen hidden, history kept, contexts untouched", async () => {
    app = await newApp();
    startCampaign(app);
    click("#btn-menu-campaign");
    campaign(app).status = "Victory";
    nav(app).onShowSummary();
    await pause();
    const before = {
      history: historyIds(app),
      displayed: displayedScreens(),
      contexts: screenContexts(app),
      hash: window.location.hash,
    };
    const context = () =>
      Reflect.get(app.registry.inputDispatcher, "contextStack") as unknown[];
    const stack = [...context()];
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(nav(app).switchScreen("settings")).toBe(false);
    expect(nav(app).switchScreen("mission-setup")).toBe(false);
    await pause();

    expect({
      history: historyIds(app),
      displayed: displayedScreens(),
      contexts: screenContexts(app),
      hash: window.location.hash,
    }).toEqual(before);
    expect(context()).toEqual(stack);
    error.mockRestore();
  });
});

describe("browser Back and Forward", () => {
  async function threeDeep() {
    app = await newApp();
    click("#btn-menu-statistics");
    clickTab("engineering");
    await pause();
  }

  it("goes back and forward through the same screens, fully working", async () => {
    await threeDeep();

    window.history.back();
    await waitForScreen("statistics");
    expect(shell().tab).toBe("stats");

    window.history.forward();
    await waitForScreen("engineering");
    expect(shell().tab).toBe("engineering");
    expect(historyIds(app)).toEqual(["main-menu", "statistics"]);
  });

  it("can go forward again after an in-app Back", async () => {
    await threeDeep();
    press("Escape");
    await waitForScreen("statistics");

    window.history.forward();
    await waitForScreen("engineering");
  });

  it("does not return to a screen just left when in-app Back follows browser Back", async () => {
    await threeDeep();
    window.history.back();
    await waitForScreen("statistics");

    press("Escape");
    await waitForScreen("main-menu");
    expect(historyIds(app)).toEqual([]);
  });

  it("forgets the forward screens once the player goes somewhere else", async () => {
    app = await newApp();
    click("#btn-menu-statistics");
    press("Escape");
    await waitForScreen("main-menu");
    click("#btn-menu-custom");
    await pause();

    window.history.forward();
    await pause(60);
    await expectOn(app, "mission-setup");
  });

  it("treats a typed URL fragment as navigation", async () => {
    app = await newApp();
    click("#btn-menu-statistics");
    await pause();
    window.location.hash = "#engineering";
    await waitForScreen("engineering");
    expect(historyIds(app)).toEqual(["main-menu", "statistics"]);

    press("Escape");
    await waitForScreen("statistics");
  });

  it("puts the URL back when a typed fragment is not allowed", async () => {
    app = await newApp();
    click("#btn-menu-statistics");
    await pause();
    window.location.hash = "#campaign-summary";
    await pause(60);
    await expectOn(app, "statistics");
    expect(historyIds(app)).toEqual(["main-menu"]);
  });
});

describe("repeated input", () => {
  async function threeDeep() {
    app = await newApp();
    click("#btn-menu-custom");
    clickTab("stats");
    clickTab("settings");
    await pause();
  }

  it("moves one level per key press", async () => {
    await threeDeep();
    press("Escape");
    press("Escape");
    await waitForScreen("mission-setup");
    expect(historyIds(app)).toEqual(["main-menu"]);
  });

  it("ignores the repeats of a held key", async () => {
    await threeDeep();
    press("Escape");
    press("Escape", { repeat: true });
    press("q", { repeat: true });
    await pause(60);
    await expectOn(app, "statistics");
  });

  it("closes a dialog that has just opened instead of leaving the screen", async () => {
    await threeDeep();
    void app.registry.modalService.alert("test");
    press("Escape");
    expect(modalCount()).toBe(0);
    await expectOn(app, "settings");
  });

  it("opens one abort dialog however often it is asked for", async () => {
    app = await newApp();
    nav(app).switchScreen("mission");
    void app.registry.missionRunner.abortMission();
    void app.registry.missionRunner.abortMission();
    nav(app).goBack();
    expect(modalCount()).toBe(0);
    await expectOn(app, "mission");
  });
});

describe("page reload", () => {
  const cases: [ScreenId, () => void, ScreenId][] = [
    ["main-menu", () => {}, "main-menu"],
    ["campaign", () => click("#btn-menu-campaign"), "campaign"],
    ["mission-setup", () => click("#btn-menu-custom"), "mission-setup"],
    ["statistics", () => click("#btn-menu-statistics"), "statistics"],
    ["engineering", () => click("#btn-menu-engineering"), "engineering"],
    ["settings", () => click("#btn-menu-settings"), "settings"],
    [
      "equipment",
      () => {
        click("#btn-menu-campaign");
        nav(app).onCampaignNodeSelect(openNode(app));
      },
      "equipment",
    ],
    ["mission", () => nav(app).switchScreen("mission"), "main-menu"],
    [
      "debrief",
      () =>
        void nav(app).switchScreenWithArgs({
          id: "debrief",
          showArgs: [report()],
        }),
      "main-menu",
    ],
    [
      "campaign-summary",
      () => {
        click("#btn-menu-campaign");
        campaign(app).status = "Victory";
        // Keep the victory across the reload.
        const save: unknown = Reflect.get(app.registry.campaignManager, "save");
        if (typeof save === "function") {
          save.call(app.registry.campaignManager);
        }
        nav(app).onShowSummary();
      },
      "campaign-summary",
    ],
  ];

  it.each(cases)("on %s leaves a working screen", async (_id, open, expected) => {
    app = await newApp();
    startCampaign(app);
    open();
    await pause();
    app.destroy();

    app = await reload();
    await pause(60);
    await waitForScreen(expected);
  });

  it("keeps the screens below, so Back still works", async () => {
    app = await newApp();
    click("#btn-menu-statistics");
    clickTab("engineering");
    await pause();
    app.destroy();

    app = await reload();
    await pause();
    press("Escape");
    await waitForScreen("statistics");
    expect(shell().tab).toBe("stats");
  });

  it("resumes a saved mission", async () => {
    app = await newApp();
    nav(app).switchScreen("mission");
    await pause();
    app.destroy();
    simulation.persistedMission = {
      config: { seed: 1, squadConfig: { soldiers: [] } },
      commandLog: [],
      targetTick: 0,
    };

    app = await reload();
    await pause();
    await expectOn(app, "mission");
  });
});
