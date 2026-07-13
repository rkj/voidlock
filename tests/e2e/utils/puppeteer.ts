import puppeteer, { Browser, Page } from "puppeteer";
import { E2E_PORT } from "../config";
import * as fs from "fs";
import * as path from "path";

let browser: Browser | null = null;

export async function getBrowser(): Promise<Browser> {
  if (browser) return browser;

  browser = await puppeteer.launch({
    // @ts-ignore
    headless: "new",
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-accelerated-2d-canvas",
      "--disable-gpu",
      "--window-size=1280,800",
    ],
  });

  return browser;
}

export async function closeBrowser() {
  if (browser) {
    await browser.close();
    browser = null;
  }
}

export async function getNewPage(): Promise<Page> {
  const browser = await getBrowser();
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  
  // Set viewport
  await page.setViewport({ width: 1024, height: 768 });

  // Add E2E flag
  await page.evaluateOnNewDocument(() => {
    (window as any).isE2E = true;
  });

  await page.emulateMediaFeatures([
    { name: "prefers-reduced-motion", value: "reduce" },
  ]);

  // Wrap page.screenshot to intercept stray root PNGs and route them to screenshots/
  const originalScreenshot = page.screenshot.bind(page);
  page.screenshot = async function (options: any = {}) {
    if (options && typeof options.path === "string") {
      const originalPath = options.path;
      if (!originalPath.includes("__baselines__") && !originalPath.includes("__snapshots__")) {
        const filename = path.basename(originalPath);
        const targetDir = path.resolve("/home/rkj/voidlock/screenshots");
        if (!fs.existsSync(targetDir)) {
          fs.mkdirSync(targetDir, { recursive: true });
        }
        options.path = path.join(targetDir, filename);
      }
    }
    return originalScreenshot(options);
  };
  
  return page;
}

export async function closePage(page: Page) {
  await page.close();
}
