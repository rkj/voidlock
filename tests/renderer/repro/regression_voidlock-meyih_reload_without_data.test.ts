/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  reload,
  pause,
  expectOn,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-meyih: reload onto a screen with no data", () => {
  it.each(["debrief", "mission"])("#%s falls back to the main menu", async (hash) => {
    app = await newApp();
    app.destroy();
    localStorage.setItem(
      "voidlock_session_state",
      JSON.stringify({ screenId: hash, isCampaign: false }),
    );
    window.history.pushState(null, "", `/#${hash}`);

    app = await reload();
    await pause(60);

    await expectOn(app, "main-menu");
  });
});
