/** @vitest-environment jsdom */
import { afterEach, expect, it } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { closeApp, nav, newApp, report } from "@tests/renderer/navigation/harness";

let app: GameApp;
afterEach(() => closeApp(app));

it("voidlock-b6h5j: an unrescued civilian has an outcome outside the squad list", async () => {
  app = await newApp();
  nav(app).switchScreenWithArgs({
    id: "debrief",
    force: true,
    showArgs: [{
      ...report(),
      result: "Lost",
      soldierResults: [{
        soldierId: "vip", name: "Executive", xpBefore: 0, xpGained: 0,
        kills: 0, promoted: false, status: "Wounded", isVip: true, extracted: false,
      }],
    }],
  });
  expect(document.querySelector(".debrief-summary")?.textContent).toContain("The VIP was left aboard.");
  expect(document.querySelector(".debrief-death")).toBeNull();
});
