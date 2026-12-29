import { afterEach, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { KeyInput, Page } from "puppeteer";
import { closeBrowser, getNewPage } from "../utils/puppeteer";
import { E2E_URL } from "../config";

const captures = process.env.VOIDLOCK_F_CAPTURE_DIR;
const menu = ".command-menu";
const option = (key: string) => `${menu} .command-item[data-index="${key}"]`;

afterEach(closeBrowser);

async function open(phone = false) {
  const page = await getNewPage();
  await page.setViewport(phone
    ? { width: 393, height: 873, isMobile: true, hasTouch: true }
    : { width: 1280, height: 800 });
  await page.goto(E2E_URL);
  await page.waitForSelector("#screen-main-menu.title-splash-complete");
  return page;
}

async function capture(page: Page, name: string) {
  if (!captures) return;
  mkdirSync(captures, { recursive: true });
  await page.evaluate(async () => {
    const screens = document.querySelectorAll(".screen-fade-in, #right-panel.active");
    await Promise.all(Array.from(screens)
      .flatMap((screen) => screen.getAnimations())
      .map((animation) => animation.finished));
  });
  writeFileSync(join(captures, `${name}.png`), await page.screenshot());
}

async function pressOn(page: Page, selector: string, phone: boolean) {
  await page.waitForSelector(selector, { visible: true });
  if (phone) await page.tap(selector);
  else await page.click(selector);
}

async function customMission(page: Page, phone: boolean, type?: string) {
  await pressOn(page, "#btn-menu-custom", phone);
  if (type) await page.select("#mission-type", type);
  await page.$eval("#map-seed", (input: HTMLInputElement) => {
    input.value = "123";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await pressOn(page, "#screen-mission-setup #btn-launch-mission", phone);
  await page.waitForSelector(".deployment-unit-item", { visible: true });
}

async function deploy(page: Page, phone = false) {
  await pressOn(page, "#btn-autofill-deployment", phone);
  await pressOn(page, "#btn-start-mission:not([disabled])", phone);
  await page.waitForSelector(".command-menu", { visible: true });
  await pressOn(page, "#btn-pause-toggle", phone);
}

it.each([true, false])("hdsdy: map and list targets require a unit (touch=%s)", async (phone) => {
  const page = await open(phone);
  await customMission(page, phone);
  await deploy(page, phone);

  for (const order of ["2", "1"]) {
    await pressOn(page, option("1"), phone);
    await pressOn(page, option(order), phone);
    const key = await page.evaluate(() => {
      const app = window.GameAppInstance!;
      const target = app.registry.menuController.overlayOptions.find((entry) => {
        if (!entry.pos) return false;
        const spot = app.renderer!.getPixelCoordinates(entry.pos.x + 0.5, entry.pos.y + 0.5);
        return document.elementFromPoint(spot.x, spot.y)?.id === "game-canvas";
      });
      if (!target?.pos) throw new Error("No visible target marker");
      return target.key;
    });
    await pressOn(page, option(key), phone);
    await page.waitForSelector(`${menu} [data-unit-id="ALL"]`);
    await pressOn(page, option("0"), phone);

    const spot = await page.evaluate(async (targetKey) => {
      const app = window.GameAppInstance!;
      const { menuController, missionRunner } = app.registry;
      const target = menuController.overlayOptions.find((entry) => entry.key === targetKey);
      if (!target?.pos) throw new Error("Target marker disappeared after returning to the list");
      const point = { x: target.pos.x + 0.5, y: target.pos.y + 0.5 };
      // Put a unit under the marker, as in the reported Overwatch tap.
      const state = missionRunner.getCurrentGameState()!;
      Object.assign(state.units[0].pos, point);
      missionRunner.updateUI(state);
      // Menu height changes resize the map. Wait for the target to be painted
      // at its new location before sending a pointer event.
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const screen = app.renderer!.getPixelCoordinates(point.x, point.y);
      return { ...screen, element: document.elementFromPoint(screen.x, screen.y)?.id };
    }, key);
    expect(spot.element).toBe("game-canvas");
    if (phone) await page.touchscreen.tap(spot.x, spot.y);
    else await page.mouse.click(spot.x, spot.y);
    expect(await page.evaluate(() => window.GameAppInstance!.registry.menuController.menuState),
      `Selecting target ${key} for order ${order}`).toBe("UNIT_SELECT");
    await page.waitForSelector(`${menu} [data-unit-id="ALL"]`, { visible: true });
    if (order === "2" && phone) await capture(page, "hdsdy-phone-overwatch-units");
    await pressOn(page, option("0"), phone);
    await pressOn(page, option("0"), phone);
    await pressOn(page, option("0"), phone);
  }
});

it("cfbdg: escort and Medkit pickers keep the troop numbers", async () => {
  const page = await open();
  await customMission(page, false, "EscortVIP");
  await deploy(page);
  await page.keyboard.press("3");
  await page.waitForSelector(option("1"));
  await page.keyboard.press("1");
  await page.waitForSelector(option("2"));
  const entries = await page.$$eval(`${menu} [data-unit-id]`, (rows) =>
    Object.fromEntries(rows.map((row) => [row.getAttribute("data-unit-id"), row.getAttribute("data-index")])),
  );
  const state = await page.evaluate(() => window.GameAppInstance!.registry.missionRunner.getCurrentGameState()!
    .units.map(({ id, tacticalNumber, archetypeId }) => ({ id, tacticalNumber, archetypeId })));
  const vip = state.find(({ archetypeId }) => archetypeId === "vip")!;
  expect(entries[vip.id]).toBe("V");
  for (const soldier of state.filter(({ id }) => id !== vip.id)) {
    expect(entries[soldier.id]).toBe(String(soldier.tacticalNumber));
  }
  await capture(page, "cfbdg-desktop-medkit-picker");

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("4");
  const escort = await page.waitForFunction(() => Array.from(document.querySelectorAll(".command-item"))
    .find((item) => item.textContent?.includes("Escort VIP"))?.getAttribute("data-index"));
  await page.keyboard.press(await escort.jsonValue() as KeyInput);
  await page.waitForSelector(`${menu} [data-unit-id]`);
  expect(await page.$(`${menu} [data-unit-id="${vip.id}"]`)).toBeNull();
  await capture(page, "cfbdg-desktop-escort-picker");
});

it("uq70i: all four desktop deployment cards and statuses fit", async () => {
  const page = await open();
  await customMission(page, false);
  const fit = await page.$eval(".deployment-squad-list", (list) => {
    const frame = list.getBoundingClientRect();
    const cards = Array.from(list.querySelectorAll(".deployment-unit-item"));
    const panel = list.closest("#right-panel")!.getBoundingClientRect();
    return {
      count: cards.length,
      cardsFit: cards.every((card) => card.getBoundingClientRect().bottom <= Math.min(frame.bottom, panel.bottom)),
      detailsFit: cards.every((card) => {
        const [weapon, status] = Array.from(card.querySelectorAll(".roster-item-details > span"))
          .map((span) => span.getBoundingClientRect());
        return weapon.right + 4 <= status.left || weapon.bottom <= status.top;
      }),
    };
  });
  expect(fit).toEqual({ count: 4, cardsFit: true, detailsFit: true });
  await capture(page, "uq70i-desktop-deployment");
});

it("0j9wu: the phone Targets drawer fits both headings", async () => {
  const page = await open(true);
  await customMission(page, true, "DestroyHive");
  await deploy(page, true);
  await pressOn(page, "#btn-toggle-right", true);
  await page.waitForSelector("#right-panel.active .enemy-intel");
  const fits = await page.$eval("#right-panel", (drawer) => {
    const right = drawer.getBoundingClientRect().right;
    const items = drawer.querySelectorAll(".enemy-intel h3, .objectives-status h3, .obj-row");
    return items.length >= 2 && right <= innerWidth && Array.from(items).every((item) => {
      const range = document.createRange();
      range.selectNodeContents(item);
      return range.getBoundingClientRect().right + 4 <= right;
    });
  });
  expect(fits).toBe(true);
  await capture(page, "0j9wu-phone-targets");
});

async function readyRoom(page: Page, phone: boolean, late = false) {
  await page.evaluate((withHistory) => {
    const manager = window.GameAppInstance!.registry.campaignManager;
    manager.startNewCampaign({ seed: 7, difficulty: "Clone", overrides: { skipPrologue: true } });
    const state = manager.getState()!;
    if (withHistory) {
      Object.assign(state.roster[0], {
        name: "Thrace", hp: 70, maxHp: 100, xp: 100, level: 2,
        status: "Wounded", recoveryTime: 1, woundCause: "Mission",
      });
      for (const node of state.nodes.slice(0, 2)) {
        state.history.push({
          nodeId: node.id, seed: node.mapSeed, result: "Won", aliensKilled: 0,
          scrapGained: 0, intelGained: 0, timeSpent: 1000, soldierResults: [],
        });
      }
    }
  }, late);
  await pressOn(page, "#btn-menu-campaign", phone);
  await page.waitForSelector(".campaign-node", { visible: true });
  const advisor = ".advisor-modal-backdrop .advisor-btn";
  if (await page.$(advisor)) {
    await pressOn(page, advisor, phone);
    await page.waitForSelector(advisor, { hidden: true });
  }
  await pressOn(page, ".shell-tab[data-id='ready-room']", phone);
  await page.waitForSelector(".equipment-screen", { visible: true });
}

it("alvfz: promoted injury uses current HP", async () => {
  const page = await open();
  await readyRoom(page, false, true);
  expect(await page.$eval(".equipment-screen", (room) => room.textContent))
    .toContain("Current integrity: 70/100");
  await capture(page, "alvfz-desktop-ready-room");
});

it("0upv0: bypassing the prologue skips the late roster lesson", async () => {
  const page = await open();
  await readyRoom(page, false, true);
  expect(await page.$(".advisor-modal-backdrop")).toBeNull();
  await capture(page, "0upv0-desktop-ready-room-bypassed");
});

it("ccpeb: touching a stat opens its tooltip and swiping clears it", async () => {
  const page = await open(true);
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Ignored attempt to cancel a touchstart")) errors.push(message.text());
  });
  await readyRoom(page, true);
  const stat = await page.waitForSelector(".equipment-screen .stat-display[data-tooltip]", { visible: true });
  await stat!.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const box = (await stat!.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.touchscreen.tap(x, y);
  await page.waitForSelector(".inspect-popover", { visible: true });
  for (let i = 0; i < 2; i++) {
    await page.touchscreen.touchStart(x, y);
    await page.touchscreen.touchMove(x, y - 140);
    await page.touchscreen.touchEnd();
  }
  expect(await page.$(".inspect-popover")).toBeNull();
  expect(errors).toEqual([]);
  await capture(page, "ccpeb-phone-ready-room-after-swipe");
});

it("fdlsa: the successful contract names the whole roster", async () => {
  const page = await open();
  await page.evaluate(() => {
    const { campaignManager } = window.GameAppInstance!.registry;
    campaignManager.startNewCampaign({ seed: 7, difficulty: "Standard", overrides: { skipPrologue: true } });
    const state = campaignManager.getState()!;
    state.status = "Victory";
    state.roster[0].status = "Dead";
  });
  await pressOn(page, "#btn-menu-campaign", false);
  await page.waitForSelector(".campaign-summary-screen", { visible: true });
  expect(await page.$eval(".campaign-summary-screen", (screen) => screen.textContent))
    .toContain("Contract Roster");
  expect(await page.$eval(".campaign-summary-screen", (screen) => screen.textContent))
    .toContain("Deceased");
  await capture(page, "fdlsa-desktop-victory");
});
