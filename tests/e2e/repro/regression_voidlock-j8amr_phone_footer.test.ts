/**
 * On a phone the storage status at the end of the footer was cut off on the
 * new-campaign screen (voidlock-j8amr).
 */
import { describe, it, expect } from "vitest";
import { E2E_URL } from "../config";
import { usePage } from "../utils/pageFixture";

describe("voidlock-j8amr: the footer on a 390 px screen", () => {
  const getPage = usePage({ width: 390, height: 844, isMobile: true, hasTouch: true });

  it.each(["en-corporate", "en-standard", "pl-corporate", "pl"])(
    "shows every counter and the storage status in %s",
    async (locale) => {
      const page = getPage();
      await page.goto(E2E_URL);
      await page.evaluate((id) => {
        localStorage.clear();
        localStorage.setItem(
          "voidlock_global_config",
          JSON.stringify({
            unitStyle: "TacticalIcons",
            themeId: "default",
            logLevel: "ERROR",
            debugSnapshots: false,
            debugSnapshotInterval: 0,
            debugOverlayEnabled: false,
            cloudSyncEnabled: false,
            locale: id,
          }),
        );
      }, locale);
      await page.reload({ waitUntil: "load" });
      await page.waitForSelector("#screen-main-menu.title-splash-complete");
      await page.click("#btn-menu-campaign");
      await page.waitForSelector("#campaign-shell-footer #sync-status-indicator", {
        visible: true,
      });
      const cut = await page.evaluate(() => {
        const footer = document.getElementById("campaign-shell-footer")!;
        const edge = footer.getBoundingClientRect();
        return Array.from(footer.querySelectorAll<HTMLElement>(".footer-stat, .sync-status"))
          .filter((part) => {
            const box = part.getBoundingClientRect();
            return (
              box.right > Math.min(edge.right, window.innerWidth) + 1 ||
              box.bottom > Math.min(edge.bottom, window.innerHeight) + 1
            );
          })
          .map((part) => part.textContent);
      });
      expect(cut).toEqual([]);
    },
  );
});
