/** @vitest-environment jsdom */
import { afterEach, expect, it } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { vi } from "vitest";
import { campaign, click, closeApp, nav, newApp, openNode, startCampaign } from "@tests/renderer/navigation/harness";

let app: GameApp;
afterEach(() => closeApp(app));

it("voidlock-lchj1: the touch ready room prompts for a tap", async () => {
  app = await newApp();
  startCampaign(app);
  click("#btn-menu-campaign");
  window.matchMedia = vi.fn().mockReturnValue({ matches: true });
  const state = campaign(app);
  state.roster.splice(3);
  nav(app).onCampaignNodeSelect(openNode(app));
  const readyRoom = document.querySelector("#screen-equipment");
  expect(readyRoom?.textContent).toContain("Tap to Allocate Asset");
  expect(readyRoom?.textContent).not.toContain("Click to Allocate Asset");
});
