import { InputDispatcher } from "@src/renderer/InputDispatcher";
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { EquipmentScreen } from "@src/renderer/screens/EquipmentScreen";
import { SquadConfig } from "@src/shared/types";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";

describe("EquipmentScreen Stats and Tooltips", () => {
  let mockInputDispatcher: any;
  let container: HTMLElement;
  let initialConfig: SquadConfig;
  let onSave: any;
  let onBack: any;
  let mockManager: any;
  let mockModalService: any;

  beforeEach(() => {
    mockInputDispatcher = {
      pushContext: vi.fn(),
      popContext: vi.fn(),
    };
    document.body.innerHTML = '<div id="screen-equipment"></div>';
    container = document.getElementById("screen-equipment")!;

    initialConfig = {
      soldiers: [{ archetypeId: "assault" }],
      inventory: {},
    };

    mockModalService = {
      alert: vi.fn().mockResolvedValue(undefined),
      confirm: vi.fn().mockResolvedValue(true),
      show: vi.fn().mockResolvedValue(undefined),
    };

    mockManager = {
      canSpend: vi.fn(function (this: { getState(): { scrap: number } }, amount: number) {
        return this.getState().scrap >= amount;
      }),
      hasRosterSpace: vi.fn(function (this: { getState(): { roster: { status: string }[] } }) {
        return this.getState().roster.filter((s) => s.status !== "Dead").length < 12;
      }),
      getLoadResult: vi.fn(() => ({ status: "empty" })),
      getState: vi.fn().mockReturnValue({
        unlockedItems: ["heavy_plate"],
        roster: [],
        scrap: 1000,
        rules: { economyMode: "Open" },
        unlockedArchetypes: ["assault", "medic", "heavy", "scout"],
      }),
      addChangeListener: vi.fn(),
      removeChangeListener: vi.fn(),
      spendScrap: vi.fn(),
      assignEquipment: vi.fn(),
    };

    onSave = vi.fn();
    onBack = vi.fn();
  });

  it("should display compact stats for weapons in the armory", () => {
    const screen = new EquipmentScreen({
      inputDispatcher: mockInputDispatcher as any,
      containerId: "screen-equipment",
      campaignManager: mockManager,
      modalService: mockModalService as any,
      currentSquad: initialConfig,
      onBack: onSave,
      onUpdate: onBack,
      onLaunch: undefined,
      isShop: false,
      isCampaign: true // isCampaign
    });
    screen.show();

    // With the refactor, armory items are in .armory-panel
    const armoryItems = Array.from(
      container.querySelectorAll(".armory-panel .menu-item.clickable"),
    );
    const pulseRifle = armoryItems.find((el) =>
      el.textContent?.includes("Pulse Rifle"),
    );

    expect(pulseRifle).toBeDefined();
    // Pulse Rifle stats: damage 20, range 10, fireRate 600
    // Now using StatDisplay (Icons + Values). TextContent will contain values.
    // The rate is this soldier's, as in Equipment Performance and the mission
    // (voidlock-ygaxa): an assault soldier fires the rifle 1.1 times a second.
    expect(pulseRifle?.textContent).toContain("20");
    expect(pulseRifle?.textContent).toContain("1.1");
    expect(container.querySelector(".weapon-performance-panel")?.textContent).toContain("1.1");
    expect(pulseRifle?.textContent).toContain("10");
  });

  it("should display compact stats for items (armor/boots) in the armory", () => {
    const screen = new EquipmentScreen({
      inputDispatcher: mockInputDispatcher as any,
      containerId: "screen-equipment",
      campaignManager: mockManager,
      modalService: mockModalService as any,
      currentSquad: initialConfig,
      onBack: onSave,
      onUpdate: onBack,
      onLaunch: undefined,
      isShop: false,
      isCampaign: true // isCampaign
    });
    screen.show();

    const armoryItems = Array.from(
      container.querySelectorAll(".armory-panel .menu-item.clickable"),
    );
    const heavyPlate = armoryItems.find((el) =>
      el.textContent?.includes("Heavy Plate Armor"),
    );

    expect(heavyPlate).toBeDefined();
    // Heavy Plate: hpBonus 100, speedBonus -5, accuracyBonus -10
    // Speed bonus is now shown as raw value
    expect(heavyPlate?.textContent).toContain("100");
    expect(heavyPlate?.textContent).toContain("-5");
    expect(heavyPlate?.textContent).toContain("-10");
  });

  it("should have tooltips with descriptions and full stats for armory items", () => {
    const screen = new EquipmentScreen({
      inputDispatcher: mockInputDispatcher as any,
      containerId: "screen-equipment",
      campaignManager: mockManager,
      modalService: mockModalService as any,
      currentSquad: initialConfig,
      onBack: onSave,
      onUpdate: onBack,
      onLaunch: undefined,
      isShop: false,
      isCampaign: true // isCampaign
    });
    screen.show();

    const armoryItems = Array.from(
      container.querySelectorAll(".armory-panel .menu-item.clickable"),
    ) as HTMLElement[];
    const pulseRifle = armoryItems.find((el) =>
      el.textContent?.includes("Pulse Rifle"),
    ) as HTMLElement;

    expect(pulseRifle).toBeDefined();
    expect(pulseRifle.title).toContain(t(I18nKeys.units.item.pulse_rifle));
    expect(pulseRifle.title).toContain(t(I18nKeys.units.item.desc.pulse_rifle));
    expect(pulseRifle.title).toContain(`${t(I18nKeys.hud.stat.damage)}: 20`);
    expect(pulseRifle.title).toContain(`${t(I18nKeys.hud.stat.range)}: 10`);
    expect(pulseRifle.title).toContain(`${t(I18nKeys.hud.stat.rate)}: 1.1/s`);
  });

  it("should have tooltips for global supply items", () => {
    const screen = new EquipmentScreen({
      inputDispatcher: mockInputDispatcher as any,
      containerId: "screen-equipment",
      campaignManager: mockManager,
      modalService: mockModalService as any,
      currentSquad: initialConfig,
      onBack: onSave,
      onUpdate: onBack,
      onLaunch: undefined,
      isShop: false,
      isCampaign: true // isCampaign
    });
    screen.show();

    // Global supplies are in rows with class 'card' in .armory-panel
    const supplyRows = Array.from(
      container.querySelectorAll(".armory-panel .card"),
    ).filter((el) => el.textContent?.includes("Medkit")) as HTMLElement[];

    expect(supplyRows.length).toBeGreaterThan(0);
    const medkitRow = supplyRows[0];
    expect(medkitRow.title).toContain(t(I18nKeys.units.item.medkit));
    expect(medkitRow.title).toContain(t(I18nKeys.units.item.desc.medkit));
  });
});
