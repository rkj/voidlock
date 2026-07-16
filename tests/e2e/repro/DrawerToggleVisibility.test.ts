import { describe, it, expect } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

describe("Drawer Toggle Visibility Regression (voidlock-5k8f)", () => {
  const getPage = usePage({ width: 1024, height: 768 });

  it("should hide OBJ and SQD buttons on desktop even if mobile-touch class is present", async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // 1. Launch a Custom Mission to ensure HUD is present
    await page.click('#btn-menu-custom');
    await page.waitForSelector('#btn-launch-mission');
    await page.click('#btn-launch-mission');
    await page.waitForSelector('#game-canvas');

    // Force mobile-touch class on body
    await page.evaluate(() => {
      document.body.classList.add("mobile-touch");
    });


    // Check visibility of the buttons
    const btnVisibility = await page.evaluate(() => {
      const sqdBtn = document.getElementById("btn-toggle-squad");
      const objBtn = document.getElementById("btn-toggle-right");
      
      const sqdDisplay = sqdBtn ? window.getComputedStyle(sqdBtn).display : "not found";
      const objDisplay = objBtn ? window.getComputedStyle(objBtn).display : "not found";
      
      return { sqdDisplay, objDisplay };
    });

    console.log("Button displays with mobile-touch on desktop:", btnVisibility);

    // Expect them to be hidden on desktop
    // REPRODUCTION EXPECTATION: They might be 'flex' here if the bug is present
    expect(btnVisibility.sqdDisplay).toBe("none");
    expect(btnVisibility.objDisplay).toBe("none");
  });

  it("should show OBJ and SQD buttons on mobile viewport", async () => {
    const page = getPage();
    await page.setViewport({ width: 375, height: 667 });
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // Wait for App to be ready and the mobile layout (display: flex from the
    // media query) to be applied to the toggle buttons
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true);
    await page.waitForFunction(() => {
      const sqd = document.getElementById("btn-toggle-squad");
      const obj = document.getElementById("btn-toggle-right");
      return !!sqd && !!obj &&
        window.getComputedStyle(sqd).display === "flex" &&
        window.getComputedStyle(obj).display === "flex";
    }, { timeout: 10000 });

    // Check visibility of the buttons
    const btnVisibility = await page.evaluate(() => {
      const sqdBtn = document.getElementById("btn-toggle-squad");
      const objBtn = document.getElementById("btn-toggle-right");
      
      const sqdDisplay = sqdBtn ? window.getComputedStyle(sqdBtn).display : "not found";
      const objDisplay = objBtn ? window.getComputedStyle(objBtn).display : "not found";
      
      return { sqdDisplay, objDisplay };
    });

    console.log("Button displays on mobile viewport:", btnVisibility);

    // Expect them to be visible on mobile (display: flex due to !important in media query)
    expect(btnVisibility.sqdDisplay).toBe("flex");
    expect(btnVisibility.objDisplay).toBe("flex");
  });
});
