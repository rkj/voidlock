import { describe, it, expect, beforeAll } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

describe("Prologue HUD Regression: Tutorial dimmed state and layout", () => {
  const getPage = usePage();

  beforeAll(async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    // Clearing localStorage here before navigation is most reliable
    await page.evaluate(() => {
        localStorage.clear();
        console.log("LocalStorage cleared for MetaStats reset");
    });
    await page.goto(E2E_URL); // Reload to apply clear
  });

  it("should maintain right-panel class and non-overlapping layout during prologue tutorial", async () => {
    const page = getPage();
    // page.on("console", (msg) => console.log(`[BROWSER] ${msg.text()}`));
    await page.setViewport({ width: 1024, height: 768 });
    
    // Wait for App to be ready
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true, { timeout: 15000 });

    // 1. Navigate to New Campaign
    await page.waitForSelector("#btn-menu-campaign");
    await page.click("#btn-menu-campaign");

    // 2. Setup Campaign (Ensure Tutorial is NOT skipped)
    await page.waitForSelector("[data-focus-id='btn-start-campaign']");
    
    // Double check that "Skip Tutorial Prologue" is UNCHECKED
    const isSkipChecked = await page.evaluate(() => {
        const skipCheck = document.getElementById("campaign-skip-prologue") as HTMLInputElement;
        return skipCheck ? skipCheck.checked : true;
    });
    console.log("Skip Tutorial checked initially:", isSkipChecked);

    if (isSkipChecked) {
        await page.evaluate(() => {
            const skipCheck = document.getElementById("campaign-skip-prologue") as HTMLInputElement;
            if (skipCheck) {
                skipCheck.checked = false;
                skipCheck.dispatchEvent(new Event('change'));
            }
        });
    }

    // 3. Start Expedition
    await page.click("[data-focus-id='btn-start-campaign']");

    // 4. Handle Prologue Launch
    console.log("Waiting for redirection after Start Expedition...");
    
    // Starting the expedition lands on either the Equipment screen or the Sector Map
    await page.waitForFunction(() => {
        const isShown = (el: Element | null) =>
            !!el && (el as HTMLElement).style.display === "flex";
        return (
            isShown(document.getElementById("screen-equipment")) ||
            isShown(document.getElementById("screen-campaign"))
        );
    }, { timeout: 15000 });
    const pageState = await page.evaluate(() => {
        const visibleScreens = Array.from(document.querySelectorAll(".screen"))
            .filter(s => (s as HTMLElement).style.display !== "none")
            .map(s => s.id);
        const hasCampaignShell = !!document.getElementById("campaign-shell");
        const buttons = Array.from(document.querySelectorAll("button"))
            .filter(b => b.offsetParent !== null)
            .map(b => b.id || b.textContent?.trim());
        return { visibleScreens, hasCampaignShell, buttons };
    });
    console.log("Current Page State:", pageState);

    // If we are on Campaign Screen, we might need to select the first node
    if (pageState.visibleScreens.includes("screen-campaign")) {
        console.log("On Campaign Screen, selecting first node...");
        await page.waitForSelector(".node.accessible", { timeout: 5000 });
        await page.click(".node.accessible");
    }

    // Now wait for Equipment screen launch button
    try {
        console.log("Searching for Authorize Operation button by text...");
        // Wait for ANY button that contains "Authorize Operation" and is visible
        const launchBtnSelector = "button"; 
        await page.waitForFunction(() => {
            const btns = Array.from(document.querySelectorAll("button"));
            return btns.some(b => b.textContent?.includes("Authorize Operation") && b.offsetParent !== null);
        }, { timeout: 15000 });

        // The waitForFunction above already guarantees a visible button, and the
        // click is dispatched via evaluate (no hit-testing), so no extra delay needed.
        console.log("Launch button found by text, clicking via evaluate...");
        const clicked = await page.evaluate(() => {
            const btns = Array.from(document.querySelectorAll("button"));
            const launchBtn = btns.find(b => b.textContent?.includes("Authorize Operation") && b.offsetParent !== null);
            if (launchBtn) {
                (launchBtn as HTMLElement).click();
                return true;
            }
            return false;
        });
        if (!clicked) throw new Error("Could not find Launch Mission button to click");
    } catch (err) {
        await page.screenshot({ path: "tests/e2e/__snapshots__/FAIL_EQUIPMENT_LAUNCH.png", fullPage: true });
        const html = await page.content();
        console.log("HTML around failure (Equipment Launch):", html.substring(0, 2000));
        throw err;
    }

    // 5. Deployment Phase (Prologue skips Mission Setup directly to Deployment)
    console.log("Waiting for Mission screen deployment...");
    await page.waitForSelector("#screen-mission", { timeout: 15000 });
    
    // Let's check for the Deployment Panel
    const isDeployment = await page.evaluate(() => !!document.getElementById("btn-autofill-deployment"));
    if (isDeployment) {
        console.log("Performing auto-deployment...");
        await page.click("#btn-autofill-deployment");
        await page.waitForSelector("#btn-start-mission:not([disabled])", { visible: true, timeout: 5000 });
        await new Promise(r => setTimeout(r, 500));
        await page.evaluate(() => {
            const btn = document.getElementById("btn-start-mission");
            if (btn) btn.click();
        });
    }

    // 6. Tutorial HUD state
    // Wait for the tutorial overlay/directive to appear
    try {
        await page.waitForSelector("#tutorial-directive", { timeout: 15000 });
        
        // Handle the initial blocking message "Operation First Light"
        const hasModal = await page.evaluate(() => !!document.getElementById("modal-container"));
        if (hasModal) {
            await page.keyboard.press("Enter"); // Dismiss modal
        }
        
        // Wait for tutorial to progress to where command menu is visible
        console.log("Waiting for command menu to appear...");
        await page.waitForSelector(".command-menu", { timeout: 45000 });
        
    } catch (err) {
        await page.screenshot({ path: "tests/e2e/__snapshots__/FAIL_PROLOGUE_HUD.png", fullPage: true });
        const html = await page.content();
        console.log("Page HTML on failure:", html.substring(0, 1000));
        throw err;
    }
    
    // 7. Verify the right panel RETAINS 'right-panel' class even if 'tutorial-dimmed' is added
    const rightPanelClassName = await page.$eval("#right-panel", (el) => el.className);
    console.log("Right Panel Classes:", rightPanelClassName);
    expect(rightPanelClassName).toContain("right-panel");
    
    // 8. Verify Actions and Objectives are SEPARATE non-overlapping sections
    // Wait for them to be visible
    await page.waitForSelector(".command-menu", { visible: true });
    await page.waitForSelector(".objectives-status", { visible: true });

    const actionsRect = await page.$eval(".command-menu", (el) => {
        const rect = el.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, height: rect.height };
    });

    const objectivesRect = await page.$eval(".objectives-status", (el) => {
        const rect = el.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, height: rect.height };
    });

    // Vertical non-overlap check
    const isNonOverlapping = (actionsRect.bottom <= objectivesRect.top + 1) || (objectivesRect.bottom <= actionsRect.top + 1);
    // @ts-ignore
    expect(isNonOverlapping).toBe(true, `Elements overlap: Actions(bottom:${actionsRect.bottom}) vs Objectives(top:${objectivesRect.top})`);

    // 9. Save screenshot for visual audit
    await page.screenshot({ path: "tests/e2e/__snapshots__/Prologue_HUD_Regression.png" });
  });
});
