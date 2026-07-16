import { describe, it, expect } from "vitest";
import type { Page } from "puppeteer";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enCorporate } from "@src/renderer/i18n/locales/en-corporate";

describe("Weapon Removal Verification", () => {
  const getPage = usePage();

  async function navigateToEquipment(page: Page) {
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.goto(E2E_URL);

    // Navigate to Custom Mission
    await page.waitForSelector("#btn-menu-custom", { visible: true });
    await page.click("#btn-menu-custom");

    // Navigate to Equipment Screen
    await page.waitForSelector("#btn-goto-equipment", { visible: true });
    await page.click("#btn-goto-equipment");

    // Wait for Equipment Screen
    await page.waitForSelector("#screen-equipment", { visible: true });
  }

  it("should not have a remove button for the primary weapon (Right Hand)", async () => {
    const page = getPage();
    await page.setViewport({ width: 1024, height: 768 });
    await navigateToEquipment(page);

    // Select the first soldier slot to ensure the inspector is populated
    await page.waitForSelector("[data-focus-id^=\"soldier-slot-\"]", { visible: true });
    await page.click("[data-focus-id^=\"soldier-slot-\"]");

    // Check for the Right Hand slot remove button
    const rhLabel = enCorporate[I18nKeys.screen.inspector.primary_rh];
    const removeBtnStatus = await page.evaluate((label) => {
      // Find the slot labeled "Right Hand"
      const slots = Array.from(document.querySelectorAll(".paper-doll-slot"));
      const rhSlot = slots.find(s => s.querySelector(".slot-title")?.textContent === label);
      
      if (!rhSlot) return { error: "Right Hand slot not found" };
      
      const removeBtn = rhSlot.querySelector(".slot-remove-btn");
      if (!removeBtn) return { found: false };

      // Check if it's hidden or disabled (though it's a div, so disabled attribute might not apply unless we use it)
      const style = window.getComputedStyle(removeBtn);
      const isHidden = style.display === "none" || style.visibility === "hidden" || style.opacity === "0";
      
      return { 
        found: true, 
        isHidden,
        className: removeBtn.className
      };
    }, rhLabel);

    console.log("Remove Button Status (RH):", removeBtnStatus);
    
    expect(removeBtnStatus.error).toBeUndefined();
    // We expect the button to NOT be found or be hidden
    expect(removeBtnStatus.found === false || removeBtnStatus.isHidden === true).toBe(true);

    // Check for the Left Hand slot remove button
    const lhLabel = enCorporate[I18nKeys.screen.inspector.secondary_lh];
    const removeBtnStatusLH = await page.evaluate((label) => {
      // Find the slot labeled "Left Hand"
      const slots = Array.from(document.querySelectorAll(".paper-doll-slot"));
      const lhSlot = slots.find(s => s.querySelector(".slot-title")?.textContent === label);
      
      if (!lhSlot) return { error: "Left Hand slot not found" };
      
      const removeBtn = lhSlot.querySelector(".slot-remove-btn");
      if (!removeBtn) return { found: false };

      const style = window.getComputedStyle(removeBtn);
      const isHidden = style.display === "none" || style.visibility === "hidden" || style.opacity === "0";
      
      return { 
        found: true, 
        isHidden,
        className: removeBtn.className
      };
    }, lhLabel);

    console.log("Remove Button Status (LH):", removeBtnStatusLH);
    expect(removeBtnStatusLH.error).toBeUndefined();
    expect(removeBtnStatusLH.found === false || removeBtnStatusLH.isHidden === true).toBe(true);

    // Equip a Body item to verify its remove button
    await page.waitForSelector(".armory-item", { visible: true });
    await page.evaluate(() => {
      const armoryItems = Array.from(document.querySelectorAll(".armory-item")) as HTMLElement[];
      const armorItem = armoryItems.find(i => i.textContent?.includes("Light Recon") || i.textContent?.includes("Plate"));
      if (armorItem) armorItem.click();
    });
    // Wait for the equipped Body item to render (its remove button appears)
    const bodyLabel = enCorporate[I18nKeys.screen.inspector.slot_body];
    await page.waitForFunction((label) => {
      const slots = Array.from(document.querySelectorAll(".paper-doll-slot"));
      const bodySlot = slots.find(s => s.querySelector(".slot-title")?.textContent === label);
      return !!bodySlot?.querySelector(".slot-remove-btn");
    }, {}, bodyLabel);

    // Verify that Body slot STILL has a remove button
    const removeBtnStatusBody = await page.evaluate((label) => {
      // Find the slot labeled "Body"
      const slots = Array.from(document.querySelectorAll(".paper-doll-slot"));
      const bodySlot = slots.find(s => s.querySelector(".slot-title")?.textContent === label);
      
      if (!bodySlot) return { error: "Body slot not found" };
      
      const removeBtn = bodySlot.querySelector(".slot-remove-btn");
      if (!removeBtn) return { found: false };

      const style = window.getComputedStyle(removeBtn);
      const isVisible = style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
      
      return { 
        found: true, 
        isVisible,
        className: removeBtn.className
      };
    }, bodyLabel);

    console.log("Remove Button Status (Body):", removeBtnStatusBody);
    expect(removeBtnStatusBody.error).toBeUndefined();
    expect(removeBtnStatusBody.found).toBe(true);
    expect(removeBtnStatusBody.isVisible).toBe(true);
  });
});
