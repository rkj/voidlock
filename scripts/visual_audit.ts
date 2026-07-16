/**
 * Deterministic visual-audit harness (voidlock-iivdg).
 *
 * Captures a fixed set of screens at desktop + mobile viewports into a
 * directory, or pixel-compares two capture directories:
 *
 *   npx tsx scripts/visual_audit.ts --out /tmp/base --port 5401
 *   npx tsx scripts/visual_audit.ts --compare /tmp/base /tmp/after
 *
 * Determinism measures: seeded campaign state injected via localStorage,
 * fixed custom-mission seed, and all CSS animations/transitions disabled
 * during capture. Validate with a double-run against unchanged CSS first.
 */
import { parseArgs } from "node:util";
import * as fs from "node:fs";
import * as path from "node:path";
import { createServer, type ViteDevServer } from "vite";
import puppeteer, { type Browser, type Page } from "puppeteer";
import sharp from "sharp";

const FREEZE_CSS = `
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
    caret-color: transparent !important;
  }
`;

const MOCK_CAMPAIGN = {
  version: "0.153.0",
  saveVersion: 1,
  seed: 123,
  status: "Active",
  rules: {
    mode: "Custom", difficulty: "Clone", deathRule: "Clone",
    allowTacticalPause: true, mapGeneratorType: "DenseShip",
    difficultyScaling: 1, resourceScarcity: 1, startingScrap: 500,
    mapGrowthRate: 1, baseEnemyCount: 3, enemyGrowthPerMission: 1,
    economyMode: "Open", skipPrologue: true,
  },
  scrap: 500,
  intel: 25,
  currentSector: 1,
  currentNodeId: "node-0",
  nodes: [
    { id: "node-0", type: "Combat", status: "Cleared", difficulty: 1, rank: 0, mapSeed: 123, connections: ["node-1", "node-2"], position: { x: 0, y: 0 }, bonusLootCount: 0 },
    { id: "node-1", type: "Combat", status: "Accessible", difficulty: 1, rank: 1, mapSeed: 124, connections: ["node-3"], position: { x: 100, y: -50 }, bonusLootCount: 1 },
    { id: "node-2", type: "Shop", status: "Accessible", difficulty: 1, rank: 1, mapSeed: 125, connections: ["node-3"], position: { x: 100, y: 50 }, bonusLootCount: 0 },
    { id: "node-3", type: "Boss", status: "Revealed", difficulty: 2, rank: 2, mapSeed: 126, connections: [], position: { x: 200, y: 0 }, bonusLootCount: 2 },
  ],
  roster: [
    { id: "soldier_0", name: "Alpha One", archetypeId: "assault", hp: 12, maxHp: 12, soldierAim: 65, xp: 0, level: 1, kills: 0, missions: 0, status: "Healthy", recoveryTime: 0, equipment: { rightHand: "rifle", body: "basic_armor" } },
    { id: "soldier_1", name: "Bravo Two", archetypeId: "medic", hp: 10, maxHp: 10, soldierAim: 60, xp: 0, level: 1, kills: 0, missions: 0, status: "Healthy", recoveryTime: 0, equipment: { rightHand: "smg" } },
    { id: "soldier_2", name: "Charlie Three", archetypeId: "scout", hp: 9, maxHp: 9, soldierAim: 70, xp: 0, level: 1, kills: 0, missions: 0, status: "Wounded", recoveryTime: 1, equipment: {} },
    { id: "soldier_3", name: "Delta Four", archetypeId: "assault", hp: 12, maxHp: 12, soldierAim: 65, xp: 0, level: 1, kills: 0, missions: 0, status: "Healthy", recoveryTime: 0, equipment: {} },
  ],
  history: [],
  unlockedArchetypes: ["assault", "medic", "scout"],
  unlockedItems: [],
  lastModifiedAt: 1752500000000,
};

const GLOBAL_CONFIG = {
  unitStyle: "TacticalIcons", themeId: "default", logLevel: "INFO",
  debugSnapshots: false, debugSnapshotInterval: 0, debugOverlayEnabled: false,
  cloudSyncEnabled: false, locale: "en-corporate",
};

const DESKTOP = { width: 1024, height: 768 };
const MOBILE = { width: 390, height: 844, isMobile: true, hasTouch: true };

async function freeze(page: Page): Promise<void> {
  await page.addStyleTag({ content: FREEZE_CSS });
}

async function seedStorage(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(
    (campaign, config) => {
      localStorage.clear();
      localStorage.setItem("voidlock_campaign_v1", JSON.stringify(campaign));
      localStorage.setItem("voidlock_global_config", JSON.stringify(config));
    },
    MOCK_CAMPAIGN,
    GLOBAL_CONFIG,
  );
}

async function shoot(page: Page, outDir: string, name: string): Promise<void> {
  await freeze(page);
  await new Promise((r) => setTimeout(r, 400));
  await page.screenshot({ path: path.join(outDir, `${name}.png`) as `${string}.png` });
  console.log(`  captured ${name}`);
}

async function captureAll(outDir: string, port: number): Promise<void> {
  fs.mkdirSync(outDir, { recursive: true });
  const url = `http://localhost:${port}`;

  const server: ViteDevServer = await (async () => {
    const s = await createServer({ configFile: "vite.config.ts", server: { port, strictPort: true } });
    await s.listen();
    return s;
  })();

  const browser: Browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-gpu", "--font-render-hinting=none"],
  });

  try {
    for (const [tag, viewport] of [["desktop", DESKTOP], ["mobile", MOBILE]] as const) {
      const page = await browser.newPage();
      await page.setViewport(viewport);

      // 1. Main menu
      await seedStorage(page, url);
      await page.reload({ waitUntil: "load" });
      await page.waitForSelector("#screen-main-menu.title-splash-complete", { timeout: 15000 });
      await shoot(page, outDir, `${tag}_main_menu`);

      // 2. Sector map (campaign shell + nodes + footer)
      await page.evaluate(() => { window.location.hash = "#campaign"; });
      await page.reload({ waitUntil: "load" });
      await page.waitForSelector(".campaign-node", { visible: true, timeout: 15000 });
      await shoot(page, outDir, `${tag}_sector_map`);

      // 3. Equipment screen (campaign node -> equipment)
      await page.evaluate(() => {
        const node = document.querySelector('.campaign-node[data-id="node-1"]');
        if (node instanceof HTMLElement) node.click();
      });
      await page.waitForSelector("#screen-equipment", { visible: true, timeout: 15000 });
      await shoot(page, outDir, `${tag}_equipment`);

      // 4. Mission deployment (fixed seed custom mission)
      await seedStorage(page, url);
      await page.reload({ waitUntil: "load" });
      await page.waitForSelector("#btn-menu-custom", { visible: true, timeout: 15000 });
      await page.evaluate(() => (document.getElementById("btn-menu-custom") as HTMLElement).click());
      await page.waitForSelector("#map-seed", { visible: true, timeout: 15000 });
      await page.evaluate(() => {
        const seed = document.getElementById("map-seed");
        if (seed instanceof HTMLInputElement) {
          seed.value = "4242";
          seed.dispatchEvent(new Event("input", { bubbles: true }));
        }
      });
      await page.waitForSelector("#btn-launch-mission", { visible: true, timeout: 15000 });
      await page.evaluate(() => (document.getElementById("btn-launch-mission") as HTMLElement).click());
      await page.waitForSelector(".deployment-unit-item", { visible: true, timeout: 20000 });
      await shoot(page, outDir, `${tag}_mission_deployment`);

      // 5. Settings screen
      await seedStorage(page, url);
      await page.evaluate(() => { window.location.hash = "#settings"; });
      await page.reload({ waitUntil: "load" });
      await page.waitForSelector("#screen-settings", { visible: true, timeout: 15000 });
      await shoot(page, outDir, `${tag}_settings`);

      await page.close();
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

async function compareDirs(dirA: string, dirB: string): Promise<number> {
  const names = fs.readdirSync(dirA).filter((f) => f.endsWith(".png")).sort();
  let failures = 0;
  for (const name of names) {
    const a = path.join(dirA, name);
    const b = path.join(dirB, name);
    if (!fs.existsSync(b)) {
      console.log(`MISSING in ${dirB}: ${name}`);
      failures++;
      continue;
    }
    const imgA = await sharp(a).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const imgB = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (imgA.info.width !== imgB.info.width || imgA.info.height !== imgB.info.height) {
      console.log(`DIMENSION MISMATCH: ${name}`);
      failures++;
      continue;
    }
    let diff = 0;
    for (let i = 0; i < imgA.data.length; i += 4) {
      if (
        Math.abs(imgA.data[i] - imgB.data[i]) > 8 ||
        Math.abs(imgA.data[i + 1] - imgB.data[i + 1]) > 8 ||
        Math.abs(imgA.data[i + 2] - imgB.data[i + 2]) > 8
      ) {
        diff++;
      }
    }
    const pct = (diff / (imgA.info.width * imgA.info.height)) * 100;
    const ok = pct <= 0.02;
    console.log(`${ok ? "OK  " : "DIFF"} ${name}: ${pct.toFixed(4)}% pixels differ`);
    if (!ok) failures++;
  }
  return failures;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      out: { type: "string" },
      port: { type: "string" },
      compare: { type: "string", multiple: true },
    },
    allowPositionals: true,
  });

  if (values.compare && values.compare.length >= 1) {
    const [a, b] = [values.compare[0], process.argv[process.argv.length - 1]];
    const failures = await compareDirs(a, b);
    process.exit(failures > 0 ? 1 : 0);
  }

  if (!values.out) throw new Error("Usage: --out <dir> [--port N] | --compare <dirA> <dirB>");
  await captureAll(values.out, Number(values.port ?? 5401));
}

void main();
