// @vitest-environment node
import { afterAll, expect, it } from "vitest";
import puppeteer, { type Browser, type Page } from "puppeteer";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { E2E_URL } from "../config";

let browser: Browser | undefined;
const url = process.env.VOIDLOCK_E2_URL ?? E2E_URL;
const captures = process.env.VOIDLOCK_E2_CAPTURE;

afterAll(async () => { await browser?.close(); });

async function openPage(phone: boolean) {
  browser ??= await puppeteer.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({
    width: phone ? 393 : 1280,
    height: phone ? 873 : 800,
    isMobile: phone,
    hasTouch: phone,
  });
  await page.goto(url);
  await page.waitForSelector("#btn-menu-campaign", { visible: true });
  return { context, page };
}

async function capture(page: Page, name: string) {
  if (!captures) return;
  await mkdir(captures, { recursive: true });
  await page.evaluate(async () => {
    const screen = Array.from(document.querySelectorAll(".screen-fade-in"))
      .find((element) => element.getBoundingClientRect().width > 0);
    await Promise.all((screen?.getAnimations() ?? []).map((animation) => animation.finished));
  });
  await page.screenshot({ path: join(captures, `${name}.png`) });
}

async function showSummary(page: Page, variant: "Victory" | "Defeat") {
  await page.evaluate((result) => {
    const app = window.GameAppInstance;
    if (!app) throw new Error("Game did not start");
    const { campaignManager, navigationOrchestrator } = app.registry;
    campaignManager.startNewCampaign({ seed: 7, difficulty: "Ironman", overrides: { skipPrologue: true } });
    const state = campaignManager.getState();
    if (!state) throw new Error("No campaign");
    state.status = result;
    state.defeatReason = result === "Defeat" ? "MissionFailed" : undefined;
    state.roster[0].name = "Leonard Wierzbowski";
    state.roster[0].status = result === "Defeat" ? "Dead" : "Healthy";
    navigationOrchestrator.switchScreenWithArgs({
      id: "campaign-summary", force: true, showArgs: [state],
    });
  }, variant);
  await page.waitForSelector(".summary-button", { visible: true });
}

it.each(["en-corporate", "en-standard", "pl", "pl-corporate"])(
  "voidlock-b2lmt: both campaign results fit the phone in %s",
  async (locale) => {
    const { context, page } = await openPage(true);
    try {
      await page.click("#btn-menu-settings");
      await page.select("#settings-language", locale);
      for (const result of ["Victory", "Defeat"] as const) {
        await showSummary(page, result);
        const layout = await page.evaluate(() => {
          const frame = document.querySelector(".campaign-summary-screen")?.getBoundingClientRect();
          if (!frame) throw new Error("No summary frame");
          const panels = Array.from(document.querySelectorAll(".summary-panel"));
          const [stats, roster] = panels.map((panel) => panel.getBoundingClientRect());
          const footer = document.querySelector(".summary-button")?.getBoundingClientRect();
          const heading = document.querySelector(".summary-header")?.getBoundingClientRect();
          const content = document.querySelector(".campaign-summary-screen .scroll-content")
            ?.getBoundingClientRect();
          if (!footer || !heading || !content) throw new Error("Summary markup incomplete");
          const selectors = [".summary-header", ".summary-subheader", ".summary-panel", ".summary-button"];
          const contentFits = Array.from(document.querySelectorAll<HTMLElement>(selectors.join(",")))
            .every((element) => {
              const box = element.getBoundingClientRect();
              return box.left >= frame.left && box.right <= frame.right
                && element.scrollWidth <= element.clientWidth + 1;
            });
          return {
            contentFits,
            oneColumn: stats.bottom <= roster.top && stats.left === roster.left,
            footerVisible: footer.top >= content.bottom && footer.bottom <= innerHeight,
          };
        });
        expect(layout).toEqual({ contentFits: true, oneColumn: true, footerVisible: true });
        if (locale === "en-corporate") await capture(page, `phone-summary-${result.toLowerCase()}`);
      }
    } finally {
      await context.close();
    }
  },
);

it("voidlock-b2lmt: captures both desktop campaign results", async () => {
  const { context, page } = await openPage(false);
  try {
    for (const result of ["Victory", "Defeat"] as const) {
      await showSummary(page, result);
      await capture(page, `desktop-summary-${result.toLowerCase()}`);
    }
  } finally {
    await context.close();
  }
});

it.each([false, true])("voidlock-rmx9m and voidlock-p4sx4: sector labels and footer at both sizes (phone=%s)", async (phone) => {
  const { context, page } = await openPage(phone);
  const size = phone ? "phone" : "desktop";
  try {
    await page.click("#btn-menu-custom");
    const gaps = await page.evaluate(() => {
      const box = (id: string) => document.getElementById(id)?.getBoundingClientRect();
      const back = box("btn-setup-back");
      const supplies = box("btn-goto-equipment");
      const launch = box("btn-launch-mission");
      if (!back || !supplies || !launch) throw new Error("Setup controls missing");
      return [supplies.left - back.right, launch.left - supplies.right];
    });
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(8);
    expect(await page.$eval("#map-enemy-growth", (slider) => (slider as HTMLInputElement).value))
      .toBe("0.5");
    if (captures) {
      await page.$eval("#map-enemy-growth", (slider) => slider.scrollIntoView({ block: "center" }));
      await capture(page, `${size}-custom-setup`);
    }

    await page.click(".shell-menu-button");
    await page.click("#btn-menu-campaign");
    const durations = await page.$eval("#campaign-duration", (select) => Array.from(
      select.querySelectorAll("option"), (option) => option.textContent?.trim(),
    ));
    expect(durations).toEqual(["Long-Term (13 Sectors)", "Short-Term (7 Sectors)"]);
    if (captures) {
      await page.$eval("#campaign-duration", (select) => select.scrollIntoView({ block: "center" }));
      await capture(page, `${size}-wizard`);
    }

    const count = phone ? 7 : 13;
    await page.select("#campaign-duration", phone ? "1.0" : "0.5");
    await page.$eval("#campaign-skip-prologue", (checkbox) => {
      if (checkbox instanceof HTMLInputElement && !checkbox.checked) checkbox.click();
    });
    await page.click('[data-focus-id="btn-start-campaign"]');
    await page.waitForSelector(".campaign-node", { visible: true });
    expect(await page.$eval(".shell-mode-value", (el) => el.textContent)).toBe(`Sector 1 of ${count}`);
    expect(await page.$eval(".campaign-node.boss", (node) => node.getAttribute("title")))
      .toContain(`Sector ${count} of ${count}`);
    await capture(page, `${size}-sector-map`);
  } finally {
    await context.close();
  }
});
