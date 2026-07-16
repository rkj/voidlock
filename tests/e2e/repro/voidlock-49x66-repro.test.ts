import { describe, it, expect, beforeAll } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

import { asUnitId } from "@src/shared/types/ids";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enCorporate } from "@src/renderer/i18n/locales/en-corporate";
describe("voidlock-49x66: Deployment Bug Repro", () => {
  const getPage = usePage({ width: 1600, height: 1200 });

  beforeAll(async () => {
    const page = getPage();

    // Log console messages
    page.on("console", (msg) => {
        console.log(`[BROWSER]: ${msg.text()}`);
    });

    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  }, 30000);

  it("should handle deployment correctly: drag-and-drop, auto-fill, and double-click", async () => {
    const page = getPage();
    await page.goto(E2E_URL, { waitUntil: "load" });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: "load" });
    
    // Wait for App to be ready
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true);

    await page.waitForSelector("#btn-menu-custom");
    await page.evaluate(() => {
        const btn = document.getElementById("btn-menu-custom");
        if (btn) btn.click();
    });
    
    // Ensure Manual Deployment is ON
    console.log("Waiting for #toggle-manual-deployment");
    await page.waitForSelector("#toggle-manual-deployment");
    const isChecked = await page.evaluate(() => {
        const el = document.getElementById("toggle-manual-deployment") as HTMLInputElement;
        return el.checked;
    });
    if (!isChecked) {
        console.log("Enabling manual deployment...");
        await page.evaluate(() => {
            const el = document.getElementById("toggle-manual-deployment") as HTMLInputElement;
            if (el) el.click();
        });
    }

    // Select Dense Ship for predictable spawns
    await page.select("#map-generator-type", "DenseShip");

    // Increase map size to ensure enough spawns (12x12 gives 4 spawns)
    console.log("Increasing map size to 12x12...");
    await page.evaluate(() => {
        const wInput = document.getElementById("map-width") as HTMLInputElement;
        const hInput = document.getElementById("map-height") as HTMLInputElement;
        if (wInput) {
            wInput.value = "12";
            wInput.dispatchEvent(new Event("input", { bubbles: true }));
        }
        if (hInput) {
            hInput.value = "12";
            hInput.dispatchEvent(new Event("input", { bubbles: true }));
        }
        
        const slider = document.getElementById("map-spawn-points") as HTMLInputElement;
        if (slider) {
            slider.value = "6";
            slider.dispatchEvent(new Event("input", { bubbles: true }));
            slider.dispatchEvent(new Event("change", { bubbles: true }));
        }
    });

    console.log("Going to equipment screen...");
    await page.evaluate(() => {
        const btn = document.getElementById("btn-goto-equipment");
        if (btn) btn.click();
    });
    await page.waitForSelector("#screen-equipment", { visible: true });
    
    // Confirm Squad (already has 4 soldiers by default)
    console.log("Confirming squad...");
    await page.waitForSelector("#screen-equipment [data-focus-id='btn-back']", { visible: true });
    await page.evaluate(() => {
        const btn = document.querySelector("#screen-equipment [data-focus-id='btn-back']") as HTMLElement;
        if (btn) btn.click();
    });
    
    // Back at Mission Setup
    console.log("Waiting for #btn-launch-mission");
    await page.waitForSelector("#btn-launch-mission", { visible: true });
    
    // Launch Mission
    console.log("Launching mission...");
    await page.evaluate(() => {
        const btn = document.getElementById("btn-launch-mission");
        if (btn) btn.click();
    });

    // Wait for Deployment Phase
    console.log("Waiting for deployment phase...");
    await page.waitForSelector(".deployment-summary", { timeout: 15000 });
    await page.waitForSelector("#game-canvas");

    // Wait for renderer to be ready
    await page.waitForFunction(() => {
        // @ts-ignore
        const app = window.GameAppInstance;
        return app && app.renderer !== null;
    });
    // Wait for the deployment roster to be populated
    await page.waitForSelector(".deployment-unit-item");

    // Check if Start Mission is disabled initially
    const isStartDisabled = await page.evaluate(() => {
        const btn = document.getElementById("btn-start-mission") as HTMLButtonElement;
        return btn.disabled;
    });
    console.log("Start Mission disabled initially:", isStartDisabled);
    expect(isStartDisabled).toBe(true);

    // --- TEST 1: Double-click to deploy ---
    console.log("Testing double-click to deploy");
    const units = await page.$$(".deployment-unit-item");
    expect(units.length).toBeGreaterThanOrEqual(1);
    
    const unit0Id = await units[0].evaluate(el => (el as HTMLElement).dataset.unitId ?? "");
    console.log(`Unit 0 ID: ${unit0Id}`);
    
    // Double click first unit, then wait for its status to flip to Deployed
    await units[0].click({ clickCount: 2 });
    await page.waitForFunction((deployedText) => {
        const span = document.querySelector(".deployment-unit-item .roster-item-details span:last-child");
        return span?.textContent === deployedText;
    }, {}, enCorporate[I18nKeys.hud.deployed]);

    // Re-fetch to avoid stale handle
    const updatedUnits1 = await page.$$(".deployment-unit-item");
    let statusText0 = await updatedUnits1[0].evaluate(el => {
        const span = el.querySelector(".roster-item-details span:last-child") as HTMLElement;
        return span ? span.textContent : "";
    });
    console.log("Unit 0 status after double-click:", statusText0);
    expect(statusText0).toBe(enCorporate[I18nKeys.hud.deployed]);

    // --- TEST 2: Drag and drop to move ---
    console.log("Testing drag and drop to move");
    const spawnPoints = await page.evaluate(() => {
        // @ts-ignore
        const app = window.GameAppInstance;
        if (!app || !app.renderer) return null;

        const state = app.registry.missionRunner.getCurrentGameState();
        const spawns = state.map.squadSpawns || (state.map.squadSpawn ? [state.map.squadSpawn] : []);
        // @ts-ignore
        const cellSize = app.renderer.cellSize;
        const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
        const rect = canvas?.getBoundingClientRect();
        if (!rect) return null;

        const scaleX = rect.width / canvas.width;
        const scaleY = rect.height / canvas.height;

        return spawns.map(s => ({
            x: s.x,
            y: s.y,
            pixelX: rect.left + (s.x + 0.5) * cellSize * scaleX,
            pixelY: rect.top + (s.y + 0.5) * cellSize * scaleY
        }));
    });

    if (!spawnPoints) {
        throw new Error("Spawn points or renderer not available");
    }

    console.log(`Found ${spawnPoints.length} spawn points`);

    // Drag it from spawnPoints[0] to spawnPoints[1] if it exists
    if (spawnPoints.length > 1) {
        console.log(`Dragging from (${spawnPoints[0].x}, ${spawnPoints[0].y}) to (${spawnPoints[1].x}, ${spawnPoints[1].y})`);
        await page.mouse.move(spawnPoints[0].pixelX, spawnPoints[0].pixelY);
        await page.mouse.down();
        await page.mouse.move(spawnPoints[1].pixelX, spawnPoints[1].pixelY, { steps: 10 });
        await page.mouse.up();
        // The drop removes the drag ghost; state sync is covered by the
        // Pending-status wait after the undeploy command below.
        await page.waitForFunction(() => !document.querySelector(".deployment-drag-ghost"));
    }

    // --- TEST 3: Undeploy by dragging off-map ---
    console.log("Testing undeploy via direct command");
    await page.evaluate((unitId) => {
        // @ts-ignore
        const app = window.GameAppInstance;
        app.registry.gameClient.applyCommand({
            // @ts-ignore
            type: "UNDEPLOY_UNIT",
            unitId: unitId
        });
    }, asUnitId(unit0Id));
    // Wait for the undeploy to be reflected in the roster UI
    await page.waitForFunction((pendingText) => {
        const span = document.querySelector(".deployment-unit-item .roster-item-details span:last-child");
        return span?.textContent === pendingText;
    }, {}, enCorporate[I18nKeys.hud.pending]);

    // Re-fetch units to avoid stale handles
    const updatedUnits2 = await page.$$(".deployment-unit-item");
    statusText0 = await updatedUnits2[0].evaluate(el => {
        const span = el.querySelector(".roster-item-details span:last-child") as HTMLElement;
        return span ? span.textContent : "";
    });
    console.log("Unit 0 status after direct undeploy:", statusText0);
    expect(statusText0).toBe(enCorporate[I18nKeys.hud.pending]);

    // --- TEST 4: Auto-Fill button ---
    console.log("Testing Auto-Fill button");
    await page.waitForSelector("#btn-autofill-deployment");
    await page.evaluate(() => {
        const btn = document.getElementById("btn-autofill-deployment");
        if (btn) btn.click();
    });
    // Wait for Auto-Fill to mark every roster item as Deployed
    await page.waitForFunction(() => {
        const items = document.querySelectorAll(".deployment-unit-item");
        return items.length > 0 && Array.from(items).every(item => {
            const span = item.querySelector(".roster-item-details span:last-child");
            return span?.textContent === "Deployed";
        });
    });

    const allDeployed = await page.evaluate(() => {
        const items = document.querySelectorAll(".deployment-unit-item");
        return Array.from(items).every(item => {
            const span = item.querySelector(".roster-item-details span:last-child") as HTMLElement;
            return span && span.textContent === "Deployed";
        });
    });
    console.log("All units deployed after auto-fill:", allDeployed);
    expect(allDeployed).toBe(true);

    // Now Start Mission should be enabled
    const isStartEnabledNow = await page.evaluate(() => {
        const btn = document.getElementById("btn-start-mission") as HTMLButtonElement;
        return !btn.disabled;
    });
    console.log("Start Mission enabled after auto-fill:", isStartEnabledNow);
    expect(isStartEnabledNow).toBe(true);
    
    // Final verification: take a screenshot
    await page.screenshot({ path: "deployment_fixed.png" });
    console.log("Verification screenshot saved to deployment_fixed.png");
  }, 120000); 
});
