/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  click,
  press,
  pause,
  nav,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-iaayz: the Ready Room reopened in recruit mode", () => {
  it("starts on the soldier view each visit", async () => {
    app = await newApp();
    click("#btn-menu-custom");
    nav(app).handleExternalScreenChange("equipment", false);
    Reflect.set(app.equipmentScreen, "recruitMode", true);
    press("Escape");
    await pause();

    nav(app).handleExternalScreenChange("equipment", false);

    expect(Reflect.get(app.equipmentScreen, "recruitMode")).toBe(false);
  });
});
