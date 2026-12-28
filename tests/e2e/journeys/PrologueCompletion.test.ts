// @vitest-environment node
/**
 * The whole prologue as a person plays it, from an empty profile to the sector
 * map (voidlock-e95ef). Input is mouse, keyboard and touch only; the page is read
 * to find what is on screen and is never driven. The journey does what the
 * screen points at, so a step with nothing usable to point at fails it.
 *
 * PROLOGUE_URL runs it against a built or deployed game, and
 * PROLOGUE_CAPTURE_DIR keeps a screenshot of every new screen.
 */
import { describe, it, expect, afterAll } from "vitest";
import * as fs from "fs";
import * as path from "path";
import type { KeyInput, Page, Viewport } from "puppeteer";
import { getBrowser, closeBrowser } from "../utils/puppeteer";
import { E2E_URL } from "../config";

const URL = process.env.PROLOGUE_URL ?? E2E_URL;
const CAPTURES = process.env.PROLOGUE_CAPTURE_DIR;
/** The longest a step may stay up while the journey follows it. */
const STEP_LIMIT_MS = 60000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface Spot {
  x: number;
  y: number;
}
interface Control extends Spot {
  name: string;
  /** The number key that picks a menu entry. */
  key: string | null;
  faded: boolean;
  disabled: boolean;
}
interface Seen {
  screen: string;
  step: string;
  banner: string;
  message: string;
  menu: string;
  /** The element the tutorial highlights. */
  marked: Control | null;
  /** The map cell the tutorial highlights. */
  cell: Spot | null;
  entries: Control[];
  button: Control | null;
}

/** What is on screen. Reads only. */
function read(page: Page): Promise<Seen> {
  return page.evaluate(() => {
    const shown = (e: Element | null | undefined): e is HTMLElement => {
      if (!e) return false;
      const r = e.getBoundingClientRect();
      return (
        r.width > 0 &&
        r.height > 0 &&
        r.right > 0 &&
        r.left < innerWidth &&
        r.bottom > 0 &&
        r.top < innerHeight &&
        getComputedStyle(e).visibility !== "hidden"
      );
    };
    const first = (selector: string) =>
      Array.from(document.querySelectorAll(selector)).find(shown);
    const words = (e: HTMLElement | undefined) =>
      e ? e.innerText.trim().replace(/\s+/g, " ") : "";
    const control = (e: HTMLElement | undefined) => {
      if (!e) return null;
      let opacity = 1;
      for (let n: Element | null = e; n; n = n.parentElement) {
        opacity *= Number(getComputedStyle(n).opacity);
      }
      const r = e.getBoundingClientRect();
      return {
        x: r.x + r.width / 2,
        y: r.y + r.height / 2,
        name: e.id || words(e),
        key: words(e).match(/^([0-9])\./)?.[1] ?? null,
        faded: opacity < 0.9,
        disabled:
          (e as HTMLButtonElement).disabled === true ||
          e.classList.contains("disabled"),
      };
    };
    const directive = document.querySelector("#tutorial-directive.active");
    const cell = first(".tutorial-cell-highlight")?.getBoundingClientRect();
    return {
      screen: Array.from(document.querySelectorAll("[id^=screen-]"))
        .filter(shown)
        .map((e) => e.id)
        .join(","),
      step: directive?.getAttribute("data-step") ?? "",
      banner: words(first("#tutorial-directive.active")),
      message: words(first(".advisor-text")),
      menu: words(first(".menu-title")),
      marked: control(first(".tutorial-highlight")),
      cell: cell
        ? { x: cell.x + cell.width / 2, y: cell.y + cell.height / 2 }
        : null,
      entries: Array.from(document.querySelectorAll(".command-item"))
        .filter(shown)
        .map((e) => control(e)!),
      button: control(first(".primary-button, #screen-debrief button")),
    };
  });
}

/** Steps on which the game plays itself and the player only reads. */
const WATCHING = ["observe", "ui_tour", "doors", "combat"];

async function playPrologue(name: string, viewport: Viewport) {
  const touch = !!viewport.hasTouch;
  const browser = await getBrowser();
  // A context of its own: empty storage, as for somebody new to the game.
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.setViewport(viewport);

  const press = async (spot: Spot) => {
    if (touch) await page.touchscreen.tap(spot.x, spot.y);
    else await page.mouse.click(spot.x, spot.y);
  };
  const pressOn = async (selector: string) => {
    const element = await page.waitForSelector(selector, {
      visible: true,
      timeout: 20000,
    });
    await element!.evaluate((e) => e.scrollIntoView({ block: "nearest" }));
    const box = (await element!.boundingBox())!;
    await press({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    await sleep(400);
  };
  let shots = 0;
  const capture = async (what: string) => {
    if (!CAPTURES) return;
    fs.mkdirSync(CAPTURES, { recursive: true });
    const file = `${name}-${String(++shots).padStart(2, "0")}-${what.replace(/\W+/g, "-").slice(0, 40)}.png`;
    fs.writeFileSync(path.join(CAPTURES, file), await page.screenshot());
  };

  await page.goto(URL, { waitUntil: "load", timeout: 60000 });
  await page.waitForSelector("#screen-main-menu.title-splash-complete", {
    timeout: 30000,
  });
  await pressOn("#btn-menu-campaign");
  await pressOn(".campaign-setup-wizard .primary-button");
  await pressOn('[data-focus-id="btn-launch-mission"]');

  const steps: string[] = [];
  let shown = "";
  let since = Date.now();
  for (;;) {
    const seen = await read(page);
    const view = `${seen.screen}|${seen.step}|${seen.message.slice(0, 40)}`;
    if (view !== shown) {
      shown = view;
      since = Date.now();
      if (seen.step && steps.at(-1) !== seen.step) steps.push(seen.step);
      await capture(seen.step || seen.screen);
    }
    if (/screen-campaign\b/.test(seen.screen) && !seen.message) break;
    const where = `${name}: ${JSON.stringify(seen)}`;
    expect(Date.now() - since, `stuck at ${where}`).toBeLessThan(STEP_LIMIT_MS);

    if (seen.message) {
      await sleep(400);
      await pressOn(".advisor-btn");
    } else if (seen.screen.includes("screen-mission") && seen.step) {
      const control = seen.marked;
      const paused = control?.name === "btn-pause-toggle";
      if (WATCHING.includes(seen.step) && !paused) {
        await sleep(400);
        continue;
      }
      // Whatever it points at has to look usable.
      if (control) {
        expect(control.faded, `faded control at ${where}`).toBe(false);
        expect(control.disabled, `disabled control at ${where}`).toBe(false);
      }
      await sleep(600);
      if (paused) {
        if (touch) await press(control!);
        else {
          // Space has to reach the game wherever the focus is.
          if (seen.step === "pause") await pressOn("#game-speed");
          await page.keyboard.press("Space");
        }
      } else if (control) {
        if (!touch && control.key) await page.keyboard.press(control.key as KeyInput);
        else await press(control);
      } else if (seen.cell) {
        await press(seen.cell);
      } else {
        // A target list, such as the item to pick up.
        const entry = seen.entries.find((e) => !e.disabled && e.key !== "0");
        expect(entry, `nothing to do at ${where}`).toBeDefined();
        if (!touch && entry!.key) await page.keyboard.press(entry!.key as KeyInput);
        else await press(entry!);
      }
      await sleep(1200);
    } else if (!seen.screen.includes("screen-mission") && seen.button) {
      await sleep(1500);
      await press(seen.button);
      await sleep(1000);
    } else {
      await sleep(400);
    }
  }
  await capture("sector map");
  await context.close();
  return { steps, errors };
}

describe("the prologue can be finished", () => {
  afterAll(async () => {
    await closeBrowser();
  });

  it.each([
    ["desktop", { width: 2000, height: 990 }],
    [
      "phone",
      { width: 393, height: 873, isMobile: true, hasTouch: true },
    ],
  ] as const)(
    "with real input on %s, from a clean profile to the sector map",
    async (name, viewport) => {
      const { steps, errors } = await playPrologue(name, viewport);

      for (const step of ["pause", "engagement_ignore", "move", "pickup", "extract"]) {
        expect(steps, steps.join(" > ")).toContain(step);
      }
      expect(errors).toEqual([]);
    },
    300000,
  );
});
