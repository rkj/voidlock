/**
 * @vitest-environment jsdom
 */
import { describe, it, expect } from "vitest";
import { isTouchScreen } from "../../../src/renderer/utils/isTouchScreen";

describe("TutorialManager Mobile Detection", () => {
  it("should detect mobile via innerWidth", () => {
    // Desktop size
    window.innerWidth = 1024;
    document.documentElement.classList.remove("mobile-touch");
    expect(isTouchScreen()).toBe(false);

    // Mobile size
    window.innerWidth = 500;
    expect(isTouchScreen()).toBe(true);
  });

  it("should detect mobile via mobile-touch class", () => {
    // Large screen with touch
    window.innerWidth = 1024;
    document.documentElement.classList.add("mobile-touch");
    expect(isTouchScreen()).toBe(true);
  });
});
