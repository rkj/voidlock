// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { EquipmentScreen } from "@src/renderer/screens/EquipmentScreen";

// The roster card read the squad entry, which keeps the rank and experience the
// soldier had when it was picked; the detail panel read the roster.
describe("voidlock-3bw18: the roster card shows the soldier's current rank", () => {
  it("takes level and experience from the roster", () => {
    document.body.innerHTML = '<div id="screen-equipment"></div>';
    const roster = [
      {
        id: "soldier-1",
        name: "Vance",
        status: "Healthy",
        level: 2,
        xp: 80,
        equipment: { rightHand: "pistol" },
        maxHp: 80,
        soldierAim: 80,
      },
    ];
    const screen = new EquipmentScreen({
      inputDispatcher: { pushContext: vi.fn(), popContext: vi.fn() } as any,
      containerId: "screen-equipment",
      campaignManager: {
        canSpend: () => true,
        hasRosterSpace: () => true,
        getLoadResult: () => ({ status: "empty" }),
        getState: () => ({ scrap: 0, rules: { economyMode: "Open" }, roster }),
        addChangeListener: vi.fn(),
        removeChangeListener: vi.fn(),
      } as any,
      modalService: {} as any,
      currentSquad: {
        soldiers: [
          { id: "soldier-1", archetypeId: "assault", name: "Vance", level: 1, xp: 0 },
        ],
        inventory: {},
      } as any,
      onBack: vi.fn(),
      onUpdate: vi.fn(),
      isShop: false,
      isCampaign: true,
    });
    screen.show();

    const card = document.querySelector(".soldier-widget")!;
    expect(card.querySelector(".badge")!.textContent).toContain("2");
    expect(card.querySelector(".roster-item-stats")!.textContent).toContain(
      "XP: 80",
    );
  });
});
