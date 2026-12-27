/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  nav,
  screens,
  pause,
  startCampaign,
  campaign,
  openNode,
  report,
  shell,
  modalCount,
  historyIds,
  expectOn,
  press,
} from "./harness";
import { describe, it, expect, afterEach, vi } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import type { ScreenId } from "@src/renderer/ScreenManager";
import { VALID_TRANSITIONS } from "@src/renderer/ScreenTransitions";

/** How a player gets to each screen from the main menu. */
const reach: Record<ScreenId, (app: GameApp) => void> = {
  "main-menu": () => {},
  campaign: (app) => nav(app).handleExternalScreenChange("campaign", true),
  "mission-setup": (app) => nav(app).handleExternalScreenChange("mission-setup"),
  equipment: (app) => {
    nav(app).handleExternalScreenChange("mission-setup");
    nav(app).handleExternalScreenChange("equipment", false);
  },
  mission: (app) => void nav(app).switchScreen("mission"),
  debrief: (app) =>
    void nav(app).switchScreenWithArgs({ id: "debrief", showArgs: [report()] }),
  "campaign-summary": (app) => {
    campaign(app).status = "Victory";
    nav(app).handleExternalScreenChange("campaign-summary", true);
  },
  statistics: (app) => nav(app).handleExternalScreenChange("statistics"),
  engineering: (app) => nav(app).handleExternalScreenChange("engineering"),
  settings: (app) => nav(app).handleExternalScreenChange("settings"),
};

/** The forward step from one screen to another. */
function enter(app: GameApp, from: ScreenId, to: ScreenId) {
  switch (to) {
    case "main-menu":
      nav(app).switchScreen("main-menu");
      break;
    case "campaign":
      nav(app).handleExternalScreenChange("campaign", true);
      break;
    case "equipment":
      if (from === "campaign") {
        nav(app).onCampaignNodeSelect(openNode(app));
      } else {
        nav(app).handleExternalScreenChange("equipment", false);
      }
      break;
    case "campaign-summary":
      campaign(app).status = "Victory";
      nav(app).onShowSummary();
      break;
    default:
      reach[to](app);
  }
}

/** A mission, its debrief and a finished campaign are never gone back into. */
const consumed: ScreenId[] = ["mission", "debrief", "campaign-summary"];

const pairs = (Object.keys(VALID_TRANSITIONS) as ScreenId[]).flatMap((from) =>
  VALID_TRANSITIONS[from].map((to) => [from, to] as const),
);

const backActions = [
  { name: "Back", back: (app: GameApp) => nav(app).goBack(), leavesSite: false },
  { name: "Escape", back: () => press("Escape"), leavesSite: false },
  { name: "browser Back", back: () => window.history.back(), leavesSite: true },
];

describe("every allowed transition, then Back", () => {
  let app: GameApp;
  afterEach(() => closeApp(app));

  describe.each(backActions)("using $name", ({ name, back, leavesSite }) => {
    it.each(pairs)("%s -> %s", async (from, to) => {
      app = await newApp();
      startCampaign(app);
      reach[from](app);
      await pause();
      await expectOn(app, from);
      const before = { history: historyIds(app), shell: shell() };

      enter(app, from, to);
      await pause();
      await expectOn(app, to);
      // At the main menu there is nothing of ours to go back to.
      if (to === "main-menu" && leavesSite) return;
      // In a mission Escape belongs to the game's own menu, tested elsewhere.
      if (to === "mission" && name === "Escape") return;

      back(app);
      await pause();
      // A browser traversal can take longer than one tick on a loaded machine.
      if (to !== "mission") {
        await vi.waitFor(() =>
          expect(screens(app).getCurrentScreen()).not.toBe(
            // At the main menu Back stays put.
            to === "main-menu" ? "" : to,
          ),
        );
      }

      if (to === "mission") {
        // Leaving a mission needs a confirmation and nothing moves until then.
        await vi.waitFor(() => expect(modalCount()).toBe(1));
        expect(screens(app).getCurrentScreen()).toBe("mission");
        await expectOn(app, "mission");
        return;
      }

      const consumedOrigin =
        consumed.includes(from) || consumed.includes(to) || to === "main-menu";
      await expectOn(app, consumedOrigin ? "main-menu" : from);
      expect(historyIds(app)).toEqual(consumedOrigin ? [] : before.history);
      if (!consumedOrigin) expect(shell()).toEqual(before.shell);
    });
  });

  it("covers a transition for every screen", () => {
    expect(new Set(pairs.map(([from]) => from)).size).toBe(10);
  });
});
