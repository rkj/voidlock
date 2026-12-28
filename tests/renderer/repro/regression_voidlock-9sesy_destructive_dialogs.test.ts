// @vitest-environment jsdom
/**
 * A confirmation of something irreversible opened on OK, so Escape followed by
 * Space aborted the mission (voidlock-9sesy).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { ModalService } from "@src/renderer/ui/ModalService";
import { InputDispatcher } from "@src/renderer/InputDispatcher";

let dispatcher: InputDispatcher;
let modals: ModalService;

const button = (i: number) =>
  document.querySelectorAll<HTMLButtonElement>(".modal-buttons button")[i];
const press = (key: string) =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

beforeEach(() => {
  document.body.innerHTML = "";
  dispatcher?.destroy();
  dispatcher = new InputDispatcher();
  modals = new ModalService(dispatcher);
});

describe("voidlock-9sesy: a destructive confirmation", () => {
  it("opens on Cancel, which Enter presses", async () => {
    const answer = modals.confirm("Abort?");
    expect(document.activeElement).toBe(button(0));
    press("Enter");
    await expect(answer).resolves.toBe(false);
  });

  it("does nothing on Enter when no button has focus", () => {
    void modals.confirm("Abort?");
    (document.activeElement as HTMLElement).blur();
    press("Enter");
    expect(document.querySelector(".modal-window")).not.toBeNull();
  });

  it("is confirmed by Enter on OK once it has focus", async () => {
    const answer = modals.confirm("Abort?");
    button(1).focus();
    press("Enter");
    await expect(answer).resolves.toBe(true);
  });
});
