// @vitest-environment jsdom
/**
 * A campaign save that cannot be loaded is explained, and replaced only when
 * the player says so (voidlock-ph82z).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  newApp,
  closeApp,
  reload,
  campaign,
  nav,
  click,
  modalCount,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

const KEY = CAMPAIGN_DEFAULTS.STORAGE_KEY;
const screenText = () => document.getElementById("screen-campaign")?.textContent ?? "";
const start = () => click("[data-focus-id='btn-start-campaign']");

async function openWithSave(stored: string) {
  app = await newApp();
  await closeApp(app);
  localStorage.setItem(KEY, stored);
  app = await reload();
  nav(app).switchScreen("campaign", true);
}

describe("voidlock-ph82z: a refused save is explained and not silently replaced", () => {
  it("says that an unreadable save could not be loaded", async () => {
    await openWithSave("{not json");

    expect(screenText()).toContain("could not be loaded");
    expect(screenText()).toContain("damaged");
  });

  it("says when the save is from a newer version", async () => {
    await openWithSave(JSON.stringify({ version: "99.0.0", seed: 1 }));

    expect(screenText()).toContain("newer version");
  });

  it("keeps the save unless the player confirms replacing it", async () => {
    await openWithSave("{not json");

    start();
    await vi.waitFor(() => expect(modalCount()).toBe(1));
    click(".modal-backdrop button:not(.primary-button)");
    await vi.waitFor(() => expect(modalCount()).toBe(0));
    expect(localStorage.getItem(KEY)).toBe("{not json");
    expect(app.registry.campaignManager.getState()).toBeNull();

    start();
    await vi.waitFor(() => expect(modalCount()).toBe(1));
    click(".modal-backdrop .primary-button");
    await vi.waitFor(() => expect(campaign(app).status).toBe("Active"));
    expect(app.registry.campaignManager.getLoadResult().status).not.toBe("refused");
  });

  it("asks nothing when there was no save", async () => {
    app = await newApp();
    nav(app).switchScreen("campaign", true);

    start();

    expect(modalCount()).toBe(0);
    expect(campaign(app).status).toBe("Active");
    expect(screenText()).not.toContain("could not be loaded");
  });
});
