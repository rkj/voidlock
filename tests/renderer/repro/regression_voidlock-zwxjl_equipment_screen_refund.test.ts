/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { EquipmentScreen } from "@src/renderer/screens/EquipmentScreen";
import { CampaignManager } from "@src/engine/campaign/CampaignManager";
import { MetaManager } from "@src/engine/campaign/MetaManager";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { InputDispatcher } from "@src/renderer/InputDispatcher";
import { ModalService } from "@src/renderer/ui/ModalService";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import { useStandardLocale } from "../i18n/test_helpers";

vi.mock("@package.json", () => ({
  default: { version: "1.0.0" },
}));

describe("EquipmentScreen Refund and Tab-Switch (voidlock-zwxjl)", () => {
  let storage: MockStorageProvider;
  let manager: CampaignManager;
  let inputDispatcher: InputDispatcher;
  let modalService: ModalService;

  beforeEach(() => {
    useStandardLocale();
    storage = new MockStorageProvider();
    manager = new CampaignManager(storage, new MetaManager(storage));
    manager.startNewCampaign(12345, "Standard"); // Starts with 500 scrap (Standard)
    
    inputDispatcher = new InputDispatcher();
    // @ts-ignore
    modalService = new ModalService(document.body);

    document.body.innerHTML = `
      <div id="screen-equipment"></div>
    `;
  });

  it("should spend scrap on '+' and refund scrap on '-' in campaign mode", () => {
    const currentSquad = {
      soldiers: [
        {
          id: "s1",
          name: "Test Soldier",
          archetypeId: "assault",
          hp: 100,
          maxHp: 100,
          soldierAim: 80,
          rightHand: "pistol",
        }
      ],
      inventory: { frag_grenade: 0 },
    };

    let savedConfig: any = null;

    const screen = new EquipmentScreen({
      containerId: "screen-equipment",
      campaignManager: manager,
      inputDispatcher,
      modalService,
      currentSquad,
      isCampaign: true,
      onBack: () => {},
      onSave: (config) => {
        savedConfig = config;
      },
    });

    screen.show();

    // Verify initial scrap is 600
    expect(manager.getState()?.scrap).toBe(600);

    // Find the '+' button for frag_grenade (cost: 15)
    const plusBtn = document.querySelector('[data-focus-id="supply-plus-frag_grenade"]') as HTMLButtonElement;
    expect(plusBtn).toBeTruthy();

    // Click '+'
    plusBtn.click();
    expect(manager.getState()?.scrap).toBe(585); // 600 - 15 cost

    // Find the '-' button
    const minusBtn = document.querySelector('[data-focus-id="supply-minus-frag_grenade"]') as HTMLButtonElement;
    expect(minusBtn).toBeTruthy();

    // Click '-'
    minusBtn.click();
    expect(manager.getState()?.scrap).toBe(600); // Refunded back to 600
  });

  it("should trigger onSave when screen is hidden", () => {
    const currentSquad = {
      soldiers: [
        {
          id: "s1",
          name: "Test Soldier",
          archetypeId: "assault",
          hp: 100,
          maxHp: 100,
          soldierAim: 80,
          rightHand: "pistol",
        }
      ],
      inventory: { frag_grenade: 0 },
    };

    let savedConfig: any = null;

    const screen = new EquipmentScreen({
      containerId: "screen-equipment",
      campaignManager: manager,
      inputDispatcher,
      modalService,
      currentSquad,
      isCampaign: true,
      onBack: () => {},
      onSave: (config) => {
        savedConfig = config;
      },
    });

    screen.show();

    // Modify inventory
    const plusBtn = document.querySelector('[data-focus-id="supply-plus-frag_grenade"]') as HTMLButtonElement;
    expect(plusBtn).toBeTruthy();
    plusBtn.click();

    // Hide screen (which is called during tab-switching)
    screen.hide();

    // Verify onSave was triggered and config was persisted
    expect(savedConfig).toBeTruthy();
    expect(savedConfig.inventory.frag_grenade).toBe(1);
  });
});
