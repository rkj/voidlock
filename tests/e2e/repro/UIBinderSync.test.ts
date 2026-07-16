import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enCorporate } from "@src/renderer/i18n/locales/en-corporate";

describe("UIBinder Synchronization", () => {
  const getPage = usePage({ width: 1024, height: 768 });

  beforeAll(() => {
    const page = getPage();

    page.on("console", msg => {
      console.log(`BROWSER CONSOLE: [${msg.type()}] ${msg.text()}`);
    });

    page.on("pageerror", err => {
      // @ts-ignore
      console.log(`BROWSER PAGE ERROR: ${err.message}`);
    });
  });

  beforeEach(async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    await page.evaluate(() => {
        localStorage.clear();
        window.location.hash = "";
    });
    await page.goto(E2E_URL);
  });

  async function startCustomMission() {
    const page = getPage();
    await page.waitForSelector("#screen-main-menu", { visible: true });

    // 1. Start a custom mission
    console.log("Clicking Custom Mission...");
    await page.waitForSelector("#btn-menu-custom", { visible: true });

    await page.evaluate(() => {
      const el = document.getElementById("btn-menu-custom");
      if (el) el.click();
    });

    console.log("Waiting for Campaign Shell and Mission Setup screen...");

    await page.waitForSelector("#screen-mission-setup", { visible: true, timeout: 15000 });

    // Disable deployment for faster start
    console.log("Disabling manual deployment...");
    await page.evaluate(() => {
      const el = document.getElementById("toggle-manual-deployment") as HTMLInputElement;
      if (el && el.checked) el.click();

      // Ensure tactical pause is allowed for these tests
      const pauseEl = document.getElementById("toggle-pause-allowed") as HTMLInputElement;
      if (pauseEl && !pauseEl.checked) pauseEl.click();
    });

    await new Promise(r => setTimeout(r, 500));

    console.log("Clicking Launch Mission...");
    await page.evaluate(() => {
      const btn = document.getElementById("btn-launch-mission");
      if (btn) btn.click();
    });

    console.log("Waiting for Game Canvas...");
    await page.waitForSelector("#game-canvas", { visible: true, timeout: 30000 });
    // Wait for the HUD controls to exist and the sim to be running
    await page.waitForFunction(() => {
      const app = (window as any).GameAppInstance;
      const state = app?.registry?.missionRunner?.getCurrentGameState();
      return (
        state?.status === "Playing" &&
        !!document.getElementById("btn-pause-toggle") &&
        !!document.getElementById("game-speed")
      );
    }, { timeout: 30000 });
  }

  const getSliderValue = async () => {
    return await getPage().evaluate(() => {
      const slider = document.getElementById("game-speed") as HTMLInputElement;
      return slider ? slider.value : null;
    });
  };

  const getPauseButtonText = async () => {
    return await getPage().evaluate(() => {
      const btn = document.getElementById("btn-pause-toggle");
      return btn ? btn.textContent?.trim() : null;
    });
  };

  const getSpeedValueText = async () => {
    return await getPage().evaluate(() => {
      const el = document.getElementById("speed-value");
      return el ? el.textContent?.trim() : null;
    });
  };

  // UIBinder syncs the HUD every frame; instead of sleeping, capture the pause
  // button label, click it, and wait for the label to flip (copy-agnostic).
  const clickPauseToggleAndWaitForSync = async () => {
    const page = getPage();
    const before = await getPauseButtonText();
    await page.click("#btn-pause-toggle");
    await page.waitForFunction(
      (prev) => document.getElementById("btn-pause-toggle")?.textContent?.trim() !== prev,
      {},
      before,
    );
  };

  // Wait for the speed readout to change from its captured value.
  const waitForSpeedValueChangeFrom = async (before: string | null | undefined) => {
    await getPage().waitForFunction(
      (prev) => document.getElementById("speed-value")?.textContent?.trim() !== prev,
      {},
      before,
    );
  };

  it("should synchronize speed slider and pause button via UIBinder", async () => {
    const page = getPage();
    await startCustomMission();

    const initialSlider = await getSliderValue();
    const initialBtn = await getPauseButtonText();

    console.log(`Initial: Slider=${initialSlider}, Button=${initialBtn}`);

    // Click Pause toggle and wait for the HUD to sync
    console.log("Clicking Pause toggle...");
    await clickPauseToggleAndWaitForSync();

    const afterClickSlider = await getSliderValue();
    const afterClickBtn = await getPauseButtonText();

    console.log(`After Click: Slider=${afterClickSlider}, Button=${afterClickBtn}`);

    expect(afterClickBtn).toBe(enCorporate[I18nKeys.hud.resume]);
    expect(afterClickSlider).toBe("50"); // ADR 0048: Slider MUST remain at targetTimeScale during pause

    // Test changing the slider via keyboard to simulate real interaction
    console.log("Changing slider to 10.0x via keyboard...");
    const btnBeforeSpeedChange = await getPauseButtonText();
    await page.focus("#game-speed");
    await page.keyboard.press("End");
    // CRITICAL: Blur to allow UIBinder to take control again
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());

    // Changing the speed unpauses; wait for the pause button label to flip back
    await page.waitForFunction(
      (prev) => document.getElementById("btn-pause-toggle")?.textContent?.trim() !== prev,
      {},
      btnBeforeSpeedChange,
    );
    const finalSlider = await getSliderValue();
    const finalBtn = await getPauseButtonText();
    console.log(`Final Slider: ${finalSlider}, Button: ${finalBtn}`);

    expect(finalSlider).toBe("100");
    expect(finalBtn).toBe("|| Pause"); // Should have unpaused
  });

  it("should verify two-way loop between Pause and Slider", async () => {
    const page = getPage();
    await startCustomMission();

    // 1. Initial State: Playing at 1.0x (Slider 50)
    expect(await getSliderValue()).toBe("50");
    expect(await getPauseButtonText()).toBe("|| Pause");
    expect(await getSpeedValueText()).toBe("1.0x");

    // 2. Pause the game via button
    console.log("Pausing via button...");
    await clickPauseToggleAndWaitForSync();

    expect(await getPauseButtonText()).toBe(enCorporate[I18nKeys.hud.resume]);
    expect(await getSliderValue()).toBe("50"); // ADR 0048: Slider MUST remain at targetTimeScale during pause
    expect(await getSpeedValueText()).toContain(
      enCorporate[I18nKeys.hud.active_pause_label].replace("{scale}x", "").trim(),
    );

    // 3. Resume the game via button
    console.log("Resuming via button...");
    await clickPauseToggleAndWaitForSync();

    expect(await getPauseButtonText()).toBe("|| Pause");
    expect(await getSliderValue()).toBe("50"); // Should restore to 1.0x
    expect(await getSpeedValueText()).toBe("1.0x");

    // 4. Set slider to 10.0x via keyboard
    console.log("Setting slider to 10.0x via keyboard...");
    const speedBefore = await getSpeedValueText();
    await page.focus("#game-speed");
    await page.keyboard.press("End");
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await waitForSpeedValueChangeFrom(speedBefore);
    expect(await getSpeedValueText()).toBe("10.0x");

    // 5. Pause again
    console.log("Pausing again...");
    await clickPauseToggleAndWaitForSync();
    expect(await getSliderValue()).toBe("100"); // ADR 0048: MUST NOT snap to 0

    // 6. Resume again - should restore to 10.0x
    console.log("Resuming again...");
    await clickPauseToggleAndWaitForSync();
    expect(await getSliderValue()).toBe("100");
    expect(await getSpeedValueText()).toBe("10.0x");

    // 7. Move slider while paused - should unpause
    console.log("Pausing...");
    await clickPauseToggleAndWaitForSync();
    expect(await getSliderValue()).toBe("100"); // ADR 0048: MUST NOT snap to 0

    console.log("Moving slider via evaluate while paused...");
    const btnBeforeSliderMove = await getPauseButtonText();
    await page.evaluate(() => {
      const slider = document.getElementById("game-speed") as HTMLInputElement;
      if (slider) {
        slider.value = "75";
        slider.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    // Moving the slider while paused should unpause; wait for the label to flip
    await page.waitForFunction(
      (prev) => document.getElementById("btn-pause-toggle")?.textContent?.trim() !== prev,
      {},
      btnBeforeSliderMove,
    );

    expect(await getPauseButtonText()).toBe("|| Pause");
    const val = await getSliderValue();
    expect(parseInt(val || "0")).toBeGreaterThan(0);
  });
});
