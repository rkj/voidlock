/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  press,
  click,
  modalCount,
} from "../navigation/harness";
import { describe, it, expect, afterEach, vi } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { OutcomeModal } from "@src/renderer/ui/EventModal";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-9kyh1: Escape dropped the event outcome", () => {
  it.each([
    ["Escape", () => press("Escape")],
    ["the Continue button", () => click(".modal-buttons button")],
  ])("continues once when closed with %s", async (_name, close) => {
    app = await newApp();
    const onConfirm = vi.fn();
    void new OutcomeModal(app.registry.modalService, onConfirm).show("t", "t");

    close();

    expect(modalCount()).toBe(0);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
