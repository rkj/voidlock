/** @vitest-environment jsdom */
import { afterEach, expect, it } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { campaign, closeApp, nav, newApp, report, startCampaign } from "@tests/renderer/navigation/harness";

let app: GameApp;
afterEach(() => closeApp(app));

it("voidlock-g0ik4: the report names the sector map or campaign summary as appropriate", async () => {
  app = await newApp();
  startCampaign(app);
  const state = campaign(app);
  const currentReport = report(state.nodes[0].id);
  expect(nav(app).debriefReturnLabel(currentReport)).toBe("Return to Sector Grid");
  state.status = "Victory";
  expect(nav(app).debriefReturnLabel(currentReport)).toBe("Continue to Contract Summary");
});
