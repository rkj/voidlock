import type { Page, Viewport } from "puppeteer";
import { beforeAll, afterAll } from "vitest";
import { getNewPage, closeBrowser } from "./puppeteer";

/**
 * Shared page lifecycle for e2e suites (voidlock-3j3xz): replaces the
 * beforeAll(getNewPage)/afterAll(closeBrowser) boilerplate repeated across
 * files. Returns a getter because the page is created asynchronously.
 *
 *   const getPage = usePage({ width: 390, height: 844, isMobile: true, hasTouch: true });
 *   it("...", async () => { const page = getPage(); ... });
 */
export function usePage(viewport?: Viewport): () => Page {
  let page: Page | null = null;

  beforeAll(async () => {
    page = await getNewPage();
    if (viewport) {
      await page.setViewport(viewport);
    }
  });

  afterAll(async () => {
    await closeBrowser();
  });

  return () => {
    if (!page) throw new Error("usePage: page not initialized yet");
    return page;
  };
}
