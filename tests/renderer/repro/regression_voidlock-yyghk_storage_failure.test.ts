/**
 * @vitest-environment jsdom
 */
import {
  reload,
  closeApp,
  pause,
  press,
  click,
  nav,
  expectOn,
} from "../navigation/harness";
import { describe, it, expect, afterEach, vi } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp | undefined;
const broken: { mockRestore(): void }[] = [];
afterEach(async () => {
  // Only the storage spies: restoring every mock would undo the harness.
  broken.splice(0).forEach((spy) => spy.mockRestore());
  if (app) await closeApp(app);
  app = undefined;
  localStorage.clear();
});

function fail(method: "getItem" | "setItem" | "removeItem" | "clear", name: string) {
  broken.push(
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new DOMException("storage unavailable", name);
    }),
  );
}

describe("regression voidlock-yyghk: storage failure broke navigation", () => {
  it.each([
    ["denied", () => {
      fail("getItem", "SecurityError");
      fail("setItem", "SecurityError");
      fail("removeItem", "SecurityError");
    }],
    ["full", () => fail("setItem", "QuotaExceededError")],
    // A browser with site data blocked throws on the property itself.
    ["blocked", () => {
      broken.push(
        vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
          throw new DOMException("storage unavailable", "SecurityError");
        }),
      );
      expect(() => localStorage).toThrow();
    }],
  ])("stays navigable when storage is %s", async (_name, breakStorage) => {
    window.history.pushState(null, "", "/");
    breakStorage();
    app = await reload();
    await expectOn(app, "main-menu");

    click("#btn-menu-custom");
    await expectOn(app, "mission-setup");
    click("#btn-goto-equipment");
    await expectOn(app, "equipment");
    press("Escape");
    await pause();
    press("Escape");
    await pause();
    await expectOn(app, "main-menu");

    click("#btn-menu-statistics");
    await expectOn(app, "statistics");
    press("Escape");
    await pause();

    click("#btn-menu-campaign");
    await expectOn(app, "campaign");
    click(".campaign-setup-wizard .primary-button");
    await pause();
    expect(app.registry.campaignManager.getState()).not.toBeNull();

    nav(app).onShellTabChange("settings");
    await expectOn(app, "settings");
    press("Escape");
    await pause();
    nav(app).onShellTabChange("main-menu");
    await expectOn(app, "main-menu");
  });
});
