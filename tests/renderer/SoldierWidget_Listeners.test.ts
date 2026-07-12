// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { SoldierWidget } from "@src/renderer/ui/SoldierWidget";
import type { CampaignSoldier } from "@src/shared/campaign_types";

describe("SoldierWidget Event Listener Stacking", () => {
  it("should not duplicate click listeners on subsequent updates, and should execute the latest callback", () => {
    const container = document.createElement("div");
    const soldier: Partial<CampaignSoldier> = {
      id: "test-soldier",
      name: "Tinkleberry",
      archetypeId: "assault",
      status: "Healthy",
      level: 1,
      xp: 0,
      hp: 100,
      maxHp: 100,
      // @ts-ignore
      equipment: { weapon: null, armor: null, utility: [] },
      perks: [],
    };

    const firstOnClick = vi.fn();
    const secondOnClick = vi.fn();

    // 1. Initial render
    SoldierWidget.update(container, soldier as CampaignSoldier, {
      context: "roster",
      onClick: firstOnClick,
    });

    // 2. Multiple updates on the same container
    SoldierWidget.update(container, soldier as CampaignSoldier, {
      context: "roster",
      onClick: firstOnClick,
    });

    SoldierWidget.update(container, soldier as CampaignSoldier, {
      context: "roster",
      onClick: secondOnClick,
    });

    // 3. Trigger click event
    const clickEvent = new MouseEvent("click");
    container.dispatchEvent(clickEvent);

    // Verify firstOnClick was never called (since it was replaced)
    expect(firstOnClick).not.toHaveBeenCalled();

    // Verify secondOnClick was called exactly once (not multiple times)
    expect(secondOnClick).toHaveBeenCalledTimes(1);
  });
});
