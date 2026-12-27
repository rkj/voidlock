/**
 * @vitest-environment jsdom
 *
 * voidlock-ggdir: every "reset data" cleared all of localStorage, including the
 * record of a campaign deletion the cloud had not confirmed yet. Turning sync
 * on again could then bring the abandoned campaign back.
 */
import { newApp, closeApp, nav } from "../navigation/harness";
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { GameApp } from "@src/renderer/app/GameApp";

const PENDING = "voidlock_campaign_pending_delete";
const record = JSON.stringify({ deletedAt: 1000 });

const plant = () => {
  localStorage.setItem(PENDING, record);
  localStorage.setItem("voidlock_meta", "{}");
};

async function expectReset() {
  await vi.waitFor(() => expect(localStorage.getItem("voidlock_meta")).toBeNull());
  expect(localStorage.getItem(PENDING)).toBe(record);
}

const dialogButton = () => {
  const buttons = document.querySelectorAll<HTMLButtonElement>(".modal-backdrop button");
  const confirm = buttons[buttons.length - 1];
  if (!confirm) throw new Error("No dialog");
  return confirm;
};

describe("Reset data", () => {
  let app: GameApp | undefined;
  afterEach(async () => {
    if (app) await closeApp(app);
    app = undefined;
  });

  it("from Settings keeps the deletion the cloud still owes", async () => {
    app = await newApp();
    nav(app).switchScreen("settings");
    plant();

    const reset = Array.from(
      document.querySelectorAll<HTMLButtonElement>("#screen-settings button.danger-button"),
    )[0];
    reset.click();
    await vi.waitFor(() => dialogButton());
    dialogButton().click();

    await expectReset();
  });

  // The page's own script, which works when the game does not start.
  const runPageScript = () => {
    const page = readFileSync(resolve(process.cwd(), "src/index.html"), "utf8");
    const script = page.slice(page.indexOf("<script>") + 8, page.indexOf("</script>"));
    window.matchMedia = vi.fn().mockReturnValue({ matches: false });
    new Function(script)();
  };

  it("from the crash dialog keeps it", async () => {
    Reflect.deleteProperty(window, "__VOIDLOCK_PANIC__");
    runPageScript();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.spyOn(console, "error").mockImplementation(() => {});
    plant();

    window.dispatchEvent(new ErrorEvent("error", { error: new Error("boom") }));

    await expectReset();
  });
});
