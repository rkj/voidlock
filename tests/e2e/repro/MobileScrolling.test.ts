import { describe, it, expect, beforeEach } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

describe("Mobile Scrolling Regression Test", () => {
  const getPage = usePage();

  beforeEach(async () => {
    // Set mobile viewport
    await getPage().setViewport({ width: 375, height: 667, isMobile: true });
  });

  it("should allow scrolling in UI panels on mobile", async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // 1. Navigate to Equipment Screen
    // Start Campaign
    await page.waitForSelector("#btn-menu-campaign");
    await page.click("#btn-menu-campaign");

    const startBtnSelector = ".campaign-setup-wizard .primary-button";
    await page.waitForSelector(startBtnSelector);

    // Skip Prologue
    await page.click("#campaign-skip-prologue");

    await page.click(startBtnSelector);

    await page.waitForSelector(".campaign-node.accessible");
    await page.click(".campaign-node.accessible");

    await page.waitForSelector("#screen-equipment");

    // 2. Find a scrollable container
    const scrollContainer = await page.waitForSelector(
      ".equipment-main-content",
    );

    // Ensure it's scrollable for the test
    await page.evaluate(() => {
      const container = document.querySelector(
        ".equipment-main-content",
      ) as HTMLElement;
      if (container) {
        container.style.height = "400px";
        const filler = document.createElement("div");
        filler.style.height = "2000px";
        container.appendChild(filler);
      }
    });

    const initialScrollTop = await page.evaluate(
      () => document.querySelector(".equipment-main-content")?.scrollTop || 0,
    );

    // 3. Perform a scroll gesture
    const box = await scrollContainer?.boundingBox();
    if (box) {
      const centerX = box.x + box.width / 2;
      const centerY = box.y + box.height / 2;

      await page.touchscreen.touchStart(centerX, centerY + 100);
      await page.touchscreen.touchMove(centerX, centerY - 100);
      await page.touchscreen.touchEnd();
    }

    // Wait for the touch gesture to actually scroll the container
    await page.waitForFunction(
      (initial) =>
        (document.querySelector(".equipment-main-content")?.scrollTop || 0) > initial,
      { timeout: 10000 },
      initialScrollTop,
    );

    const finalScrollTop = await page.evaluate(
      () => document.querySelector(".equipment-main-content")?.scrollTop || 0,
    );

    expect(finalScrollTop).toBeGreaterThan(initialScrollTop);
  });

  it("should still allow panning the mission map via touch", async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // 1. Start a mission
    await page.waitForSelector("#btn-menu-custom", { visible: true });
    await page.click("#btn-menu-custom");

    await page.waitForSelector("#map-generator-type", { visible: true });
    await page.select("#map-generator-type", "DenseShip");
    await page.evaluate(() => {
      const widthInput = document.getElementById(
        "map-width",
      ) as HTMLInputElement;
      const heightInput = document.getElementById(
        "map-height",
      ) as HTMLInputElement;
      if (widthInput) widthInput.value = "30";
      if (heightInput) heightInput.value = "30";
      widthInput?.dispatchEvent(new Event("change"));
      heightInput?.dispatchEvent(new Event("change"));
    });

    await page.waitForSelector("#btn-goto-equipment", { visible: true });
    await page.click("#btn-goto-equipment");

    await page.waitForSelector("[data-focus-id='btn-back']", {
      visible: true,
    });
    await page.click("[data-focus-id='btn-back']");

    // NEW: We are back at Mission Setup, MUST click Launch Mission
    console.log("Launching Mission...");
    await page.waitForSelector("#btn-launch-mission", { visible: true });
    await page.click("#btn-launch-mission");

    // 2. Wait for mission to start
    await page.waitForSelector("#screen-mission", { visible: true });

    // Ensure we are in "Playing" state
    await page.waitForSelector(".deployment-unit-item", {
      visible: true,
      timeout: 10000,
    });

    // Autofill deployment
    await page.waitForSelector("#btn-autofill-deployment", { visible: true });
    await page.click("#btn-autofill-deployment");

    const startMissionBtn = await page.waitForSelector("#btn-start-mission:not([disabled])", {
      visible: true,
      timeout: 10000,
    });

    await startMissionBtn?.click();
    await page.waitForSelector(".command-menu", {
      visible: true,
      timeout: 10000,
    });

    // Since voidlock-9kuuq the initial zoom fits the whole map into the
    // container, so there is nothing to pan yet: zoom in first.
    await page.evaluate(() => {
      const app = (window as any).GameAppInstance;
      const c = document.getElementById("game-container");
      const rect = c!.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      app.registry.inputOrchestrator.zoomMap(4, cx, cy);
    });
    await new Promise((r) => setTimeout(r, 300));
    // Start panning from a scrolled-in position so both axes can move
    // in either direction.
    await page.evaluate(() => {
      const c = document.getElementById("game-container")!;
      c.scrollLeft = 50;
      c.scrollTop = 50;
    });

    const initialScroll = await page.evaluate(() => ({
      x: document.getElementById("game-container")?.scrollLeft || 0,
      y: document.getElementById("game-container")?.scrollTop || 0,
    }));

    // 3. Drag the map
    const container = await page.$("#game-container");
    const box = await container?.boundingBox();
    if (box) {
      const centerX = box.x + box.width / 2;
      const centerY = box.y + box.height / 2;

      await page.touchscreen.touchStart(centerX, centerY);
      await page.touchscreen.touchMove(centerX - 100, centerY - 100);
      await page.touchscreen.touchEnd();
    }

    // Wait for the pan gesture to move the container scroll position on both axes
    await page.waitForFunction(
      (init) => {
        const c = document.getElementById("game-container");
        return !!c && c.scrollLeft !== init.x && c.scrollTop !== init.y;
      },
      { timeout: 10000 },
      initialScroll,
    );

    const finalScroll = await page.evaluate(() => ({
      x: document.getElementById("game-container")?.scrollLeft || 0,
      y: document.getElementById("game-container")?.scrollTop || 0,
    }));

    expect(finalScroll.x).not.toBe(initialScroll.x);
    expect(finalScroll.y).not.toBe(initialScroll.y);
  });
});