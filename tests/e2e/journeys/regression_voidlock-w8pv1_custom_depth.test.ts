import { afterEach, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "puppeteer";
import { closeBrowser, getNewPage } from "../utils/puppeteer";
import { E2E_URL } from "../config";

const captures = process.env.VOIDLOCK_DEPTH_CAPTURE_DIR;

afterEach(closeBrowser);

async function open(phone = false) {
  const page = await getNewPage();
  await page.setViewport(
    phone
      ? { width: 393, height: 873, isMobile: true, hasTouch: true }
      : { width: 1280, height: 800 },
  );
  await page.goto(E2E_URL);
  await page.waitForSelector("#screen-main-menu.title-splash-complete");
  return page;
}

async function capture(page: Page, name: string) {
  if (!captures) return;
  mkdirSync(captures, { recursive: true });
  writeFileSync(join(captures, `${name}.png`), await page.screenshot());
}

it("voidlock-w8pv1: Campaign depth slider works by keyboard, persists Sector 4 on launch, and fits on phone", async () => {
  // Desktop 1280x800
  const page = await open(false);
  await page.click("#btn-menu-custom");
  await page.waitForSelector("#map-campaign-depth", { visible: true });

  const initial = await page.evaluate(() => ({
    value: (document.getElementById("map-campaign-depth") as HTMLInputElement).value,
    label: document.getElementById("map-campaign-depth-value")?.textContent?.trim(),
    help: document.getElementById("map-campaign-depth-help")?.textContent?.trim(),
  }));
  expect(initial.value).toBe("1");
  expect(initial.label).toBe("Sector 1");
  expect(initial.help).toBe("Original enemies only.");

  // Move slider by real keyboard input: Sector 1 -> Sector 4
  await page.focus("#map-campaign-depth");
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("ArrowRight");
  }
  const at4 = await page.evaluate(() => ({
    value: (document.getElementById("map-campaign-depth") as HTMLInputElement).value,
    label: document.getElementById("map-campaign-depth-value")?.textContent?.trim(),
    help: document.getElementById("map-campaign-depth-help")?.textContent?.trim(),
  }));
  expect(at4.value).toBe("4");
  expect(at4.label).toBe("Sector 4");
  expect(at4.help).toBe("Adds: Lurker, Acid Marksman.");

  await page.$eval("#map-campaign-depth", (el) => el.scrollIntoView({ block: "center" }));
  await capture(page, "custom-setup-sector4-1280x800");

  // Also check Sector 6 sentry help text via keyboard
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  const at6Help = await page.evaluate(
    () => document.getElementById("map-campaign-depth-help")?.textContent?.trim(),
  );
  expect(at6Help).toContain("Breacher");
  expect(at6Help).toContain("Signal Leech");
  expect(at6Help).toContain("sentry");

  // Move back to Sector 4 and launch mission
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.click("#screen-mission-setup #btn-launch-mission");
  await page.waitForSelector(".deployment-unit-item", { visible: true });

  const persisted = await page.evaluate(() => ({
    custom: JSON.parse(localStorage.getItem("voidlock_custom_config") || "{}"),
    mission: JSON.parse(localStorage.getItem("voidlock_mission_config") || "{}"),
    replayRank: window.GameAppInstance?.registry.gameClient.getReplayData()?.enemyRosterRank,
  }));
  expect(persisted.custom.enemyRosterRank).toBe(3);
  expect(persisted.mission.enemyRosterRank).toBe(3);
  expect(persisted.replayRank).toBe(3);

  // Phone 393x873 touch viewport check + screenshot at Sector 4
  const mobile = await open(true);
  await mobile.tap("#btn-menu-custom");
  await mobile.waitForSelector("#map-campaign-depth", { visible: true });
  await mobile.$eval("#map-campaign-depth", (el) => el.scrollIntoView({ block: "center" }));
  const mobileFits = await mobile.evaluate(() => {
    const slider = document.getElementById("map-campaign-depth")!;
    const rect = slider.getBoundingClientRect();
    return rect.left >= 0 && rect.right <= window.innerWidth && rect.height > 0;
  });
  expect(mobileFits).toBe(true);
  // Persisted Sector 4 should already be loaded in the same context or set via input
  await mobile.evaluate(() => {
    const slider = document.getElementById("map-campaign-depth") as HTMLInputElement;
    slider.value = "4";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await capture(mobile, "custom-setup-sector4-393x873");
});
