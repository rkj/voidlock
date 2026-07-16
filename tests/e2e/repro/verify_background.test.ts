import { test, expect } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

const getPage = usePage({ width: 1024, height: 768 });

test("Verify Campaign Screen Background and Effects", async () => {
  const page = getPage();
  await page.goto(E2E_URL, { waitUntil: "networkidle2" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle2" });

  await page.waitForSelector("#btn-menu-campaign", { visible: true });
  // Bypassing splash screen pointer-events:none
  await page.evaluate(() => {
    const btn = document.getElementById("btn-menu-campaign");
    if (btn) btn.click();
  });

  await page.waitForSelector(".campaign-setup-wizard", { visible: true });

  const skipCheckbox = await page.$("#campaign-skip-prologue");
  if (skipCheckbox) {
    await skipCheckbox.click();
  }

  await page.click('[data-focus-id="btn-start-campaign"]');
  await page.waitForSelector(".campaign-map-viewport", { visible: true, timeout: 5000 });

  const result = await page.evaluate(() => {
    const viewport = document.querySelector(".campaign-map-viewport") as HTMLElement;
    if (!viewport) return { error: "No viewport found" };

    const styles = window.getComputedStyle(viewport);
    const bgImage = styles.backgroundImage;

    const grain = viewport.querySelector(".grain");
    const scanline = viewport.querySelector(".scanline");

    return {
      bgImage,
      hasGrain: !!grain,
      hasScanline: !!scanline,
    };
  });

  expect(result.bgImage).toContain("station.jpg");
  expect(result.hasGrain).toBe(true);
  expect(result.hasScanline).toBe(true);
});
