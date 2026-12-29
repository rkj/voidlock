// @vitest-environment node
/**
 * The whole prologue as a person plays it, from an empty profile, and on through
 * the second mission to the sector map (voidlock-e95ef). Input is mouse, keyboard and touch only; the page is read
 * to find what is on screen and is never driven. The journey plays the steps in
 * the order of docs/spec/tutorial.md, reads each banner, and uses only what the
 * screen highlights, so a step that names one control and points at none, or at
 * one that looks disabled, fails it.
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
/** The second mission plays itself; this is the longest it may take. */
const MISSION_LIMIT_MS = 240000;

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
  /** The banner lies over that cell. */
  covered: boolean;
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
    const box = first("#tutorial-directive.active")?.getBoundingClientRect();
    return {
      screen: Array.from(document.querySelectorAll("[id^=screen-]"))
        .filter(shown)
        .map((e) => e.id)
        .join(","),
      step: directive?.getAttribute("data-step") ?? "",
      banner: words(first("#tutorial-directive.active")),
      message: words(first(".advisor-modal-backdrop .advisor-message")),
      menu: words(first(".menu-title")),
      marked: control(first(".tutorial-highlight")),
      cell: cell
        ? { x: cell.x + cell.width / 2, y: cell.y + cell.height / 2 }
        : null,
      covered:
        !!cell &&
        !!box &&
        box.left < cell.right &&
        cell.left < box.right &&
        box.top < cell.bottom &&
        cell.top < box.bottom,
      entries: Array.from(document.querySelectorAll(".command-item"))
        .filter(shown)
        .map((e) => control(e)!),
      button: control(first(".primary-button, #screen-debrief button")),
    };
  });
}

/** What the banner must say on each step, with a keyboard and on a phone. */
const BANNERS: Record<string, [string, string]> = {
  observe: ["ASSET DEPLOYED", "ASSET DEPLOYED"],
  doors: ["ASSET DEPLOYED", "ASSET DEPLOYED"],
  combat: ["ASSET DEPLOYED", "ASSET DEPLOYED"],
  pause: ["Press [Space] (or click Pause) to slow", "Tap 'Pause' to slow"],
  engagement_ignore: [
    "Press [2] Engagement > [2] Ignore > [1] your asset",
    "Tap 'Engagement' > 'Ignore' > your asset",
  ],
  resume: ["Press [Space] (or click Resume) to resume", "Tap 'Resume'"],
  engagement_engage: [
    "Press [2] Engagement > [1] Engage > [1] your asset",
    "Tap 'Engagement' > 'Engage' > your asset",
  ],
  move: [
    "Press [1] Orders > [1] Move To Room > click the highlighted square (or press the number on it) > [1] your asset",
    "Tap 'Orders' > 'Move To Room' > the highlighted square > your asset",
  ],
  pickup: [
    "Press [4] Pickup > [1] Collect Objective > [1] your asset",
    "Tap 'Pickup' > 'Collect Objective' > your asset",
  ],
  extract: ["Press [5] Extract > [1] your asset", "Tap 'Extract' > your asset"],
};

async function playPrologue(
  name: string,
  viewport: Viewport,
  /** How long the player does nothing when asked to pause. */
  idleAtPauseMs = 0,
) {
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
    const file = `${name}-${String(++shots).padStart(2, "0")}-${what}.png`;
    fs.writeFileSync(path.join(CAPTURES, file), await page.screenshot());
  };

  /** Every step in the order its banner was first seen. */
  const steps: string[] = [];
  /** Reads the screen, noting the step that is up. */
  const look = async () => {
    const seen = await read(page);
    if (seen.step && seen.banner && steps.at(-1) !== seen.step) {
      steps.push(seen.step);
    }
    return seen;
  };
  /** Waits for the screen to show something. */
  const until = async (
    what: string,
    ready: (seen: Seen) => boolean,
    limit = STEP_LIMIT_MS,
  ) => {
    const since = Date.now();
    for (;;) {
      const seen = await look();
      if (ready(seen)) return seen;
      expect(
        Date.now() - since,
        `${name}: waiting for ${what}, saw ${JSON.stringify(seen)}`,
      ).toBeLessThan(limit);
      await sleep(100);
    }
  };
  /** The step is up and its banner says what the player is to do. */
  const banner = async (step: string) => {
    const text = BANNERS[step][touch ? 1 : 0];
    await until(
      `the ${step} banner "${text}"`,
      (seen) => seen.step === step && seen.banner.includes(text),
    );
  };
  /** Reads a message and closes it with Continue. */
  const readMessage = async (words: string, evidence?: string) => {
    await until(`the message "${words}"`, (seen) =>
      seen.message.includes(words),
    );
    await sleep(600);
    // The step behind a message is set up by now, and asks for nothing until
    // the message is closed: whatever it names is out of reach (voidlock-qwhoi).
    const behind = await look();
    await capture("message");
    if (evidence && name === "desktop" && process.env.VOIDLOCK_F_CAPTURE_DIR) {
      fs.writeFileSync(path.join(process.env.VOIDLOCK_F_CAPTURE_DIR, evidence), await page.screenshot());
    }
    expect(
      { banner: behind.banner, marked: behind.marked, cell: behind.cell },
      `${name}: behind the message "${words}"`,
    ).toEqual({ banner: "", marked: null, cell: null });
    await pressOn(".advisor-modal-backdrop .advisor-btn");
  };
  /** The highlighted control, checked to look usable. */
  const highlighted = async (
    what: string,
    is: (control: Control) => boolean,
  ) => {
    await until(
      `${what} highlighted`,
      (seen) => !!seen.marked && is(seen.marked),
    );
    await sleep(500);
    const control = (await read(page)).marked!;
    expect(control.faded, `faded ${what}`).toBe(false);
    expect(control.disabled, `disabled ${what}`).toBe(false);
    return control;
  };
  /** Picks menu entries one by one, each as it is highlighted. */
  const order = async (...keys: string[]) => {
    for (const key of keys) {
      const entry = await highlighted(
        `menu entry ${key}`,
        (c) => c.key === key,
      );
      await capture(`menu-${key}`);
      if (touch) await press(entry);
      else await page.keyboard.press(key as KeyInput);
      await sleep(500);
    }
  };
  const pauseButton = async (key: "Space" | null) => {
    const button = await highlighted(
      "the pause button",
      (c) => c.name === "btn-pause-toggle",
    );
    await capture("pause-button");
    if (touch || !key) await press(button);
    else await page.keyboard.press(key);
  };

  await page.goto(URL, { waitUntil: "load", timeout: 60000 });
  await page.waitForSelector("#screen-main-menu.title-splash-complete", {
    timeout: 30000,
  });
  await pressOn("#btn-menu-campaign");
  await pressOn(".campaign-setup-wizard .primary-button");
  await pressOn('[data-focus-id="btn-launch-mission"]');

  // The campaign's opening, then observe, doors and first contact, which play
  // themselves.
  await readMessage("OPERATION FIRST LIGHT");
  await readMessage("Operator, deployment sequence complete");
  await banner("observe");
  await banner("doors");
  await banner("combat");
  await readMessage("Hostile biological contact detected");

  await banner("pause");
  if (idleAtPauseMs) {
    await sleep(idleAtPauseMs);
    // The soldier has been fighting all along; the lesson must still be asked.
    // By now the banner carries the reminder.
    await until("the pause step, still asked", (seen) => {
      return seen.step === "pause" && seen.banner.includes("Pause");
    });
    await capture("pause-after-waiting");
  }
  // The message is closed and the mission runs: the button still says Pause.
  expect(
    await page.$eval("#btn-pause-toggle", (e) => e.textContent),
  ).not.toContain("Resume");
  // Space has to reach the game wherever the focus is.
  if (!touch) await pressOn("#game-speed");
  await pauseButton("Space");

  await readMessage("Pause slows the mission to 0.1x");
  await readMessage("Operator intervention is now authorized");
  await banner("engagement_ignore");
  await order("2", "2", "1");

  await banner("resume");
  await pauseButton("Space");
  await until("the soldier holding fire", (seen) =>
    seen.banner.includes("holding fire"),
  );
  await capture("holding-fire");

  await banner("engagement_engage");
  await order("2", "1", "1");

  await readMessage("The recovery target is located");
  // The asset stands until ordered, so the order is given with the feed running.
  await banner("move");
  await order("1", "1");
  const target = await until("the target square", (seen) => !!seen.cell);
  await capture("target-square");
  expect((await read(page)).covered, "the banner hides the square").toBe(false);
  // The banner says a number picks it too.
  expect(
    target.entries.map((e) => e.name).join(" | "),
    "the square has a number in the list",
  ).toMatch(/\d\. Objective/);
  // The list marks the same place as the map.
  expect(
    await page.$eval(".command-item[data-lesson-target]", (e) => e.textContent),
  ).toContain("Objective");
  await press(target.cell!);
  await sleep(500);
  await order("1");

  await banner("pickup");
  await order("4", "1", "1");

  await readMessage("Carry it to the retrieval point to complete Asset Recovery", "0738h-disk-collected.png");
  await banner("extract");
  await order("5", "1");

  await until("the debrief", (seen) => seen.screen.includes("screen-debrief"));
  await sleep(1500);
  await capture("debrief");
  const leave = await until(
    "the way out of the debrief",
    (seen) => !!seen.button,
  );
  await press(leave.button!);

  // What comes next is the campaign's own draw: a mission or a shop, both
  // entered through the Ready Room, or an event over the sector map itself.
  // The second mission can be finished by the squad with no orders.
  const next = await until(
    "the Ready Room or the sector map",
    (seen) =>
      seen.message.includes("Unit retrieval complete") ||
      (/screen-campaign\b/.test(seen.screen) && !seen.message),
  );
  if (next.message) {
    await readMessage("Unit retrieval complete");
    await capture("ready-room");
    // Which node comes next is the campaign's own: a mission, or a shop.
    const launch = '[data-focus-id="btn-launch-mission"]';
    if (await page.$(launch)) {
      await pressOn(launch);
      await pressOn("#btn-autofill-deployment");
      await pressOn("#btn-start-mission");
      // The right end of the speed slider: as fast as the game goes.
      const slider = await page.waitForSelector(
        touch ? ".mobile-speed-slider" : "#game-speed",
        { visible: true, timeout: 30000 },
      );
      await slider!.evaluate((e) => e.scrollIntoView({ block: "nearest" }));
      const box = (await slider!.boundingBox())!;
      await press({ x: box.x + box.width - 2, y: box.y + box.height / 2 });
      await until(
        "the end of the second mission",
        (seen) => seen.screen.includes("screen-debrief") && !!seen.button,
        MISSION_LIMIT_MS,
      );
      await capture("second-debrief");
      await sleep(1500);
      await pressOn("#screen-debrief .debrief-footer > button:first-child");
    } else {
      await pressOn('[data-focus-id="btn-back"]');
    }
    await readMessage("sector");
    await until(
      "the sector map",
      (seen) => /screen-campaign\b/.test(seen.screen) && !seen.message,
    );
  }
  await capture("sector-map");
  await context.close();
  return { steps, errors };
}

describe("the prologue can be finished", () => {
  afterAll(async () => {
    await closeBrowser();
  });

  it.each([
    ["desktop", { width: 2000, height: 990 }],
    ["phone", { width: 393, height: 873, isMobile: true, hasTouch: true }],
  ] as const)(
    "with real input on %s, from a clean profile to the sector map",
    async (name, viewport) => {
      const { steps, errors } = await playPrologue(name, viewport);

      expect(steps.join(" > ")).toBe(Object.keys(BANNERS).join(" > "));
      expect(errors).toEqual([]);
    },
    600000,
  );

  // The soldier AI retreats and holds fire on its own while the player reads;
  // that once completed the Ignore lesson and left Engage impossible to finish
  // (voidlock-5qwjj).
  it("by somebody who waits 100 s before pausing", async () => {
    const { steps, errors } = await playPrologue(
      "slow",
      { width: 2000, height: 990 },
      100000,
    );

    expect(steps.join(" > ")).toBe(Object.keys(BANNERS).join(" > "));
    expect(errors).toEqual([]);
  }, 600000);
});
