/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { EquipmentScreen } from "@src/renderer/screens/EquipmentScreen";

// A new profile has unlocked no archetype, and the panel that offers recruits
// listed only unlocked ones: it was empty.
describe("voidlock-rxw57: hiring on a new profile", () => {
  let state: any;
  let recruit: ReturnType<typeof vi.fn>;

  const soldier = (id: string, archetypeId: string) => ({
    id,
    name: id,
    archetypeId,
    status: "Healthy",
    level: 1,
    xp: 0,
    hp: 80,
    maxHp: 80,
    soldierAim: 80,
    equipment: { rightHand: "pistol" },
  });

  const open = (selector: string) =>
    document.querySelector<HTMLElement>(`[data-focus-id="${selector}"]`);
  const title = () => document.querySelector(".armory-panel h2")?.textContent;

  beforeEach(() => {
    document.body.innerHTML = '<div id="screen-equipment"></div>';
    state = {
      scrap: 390,
      rules: { economyMode: "Open" },
      unlockedArchetypes: [],
      roster: [soldier("s1", "medic"), soldier("s2", "scout")],
    };
    recruit = vi.fn((archetypeId: string) => {
      state.scrap -= 100;
      state.roster.push(soldier("s3", archetypeId));
      return "s3";
    });
    new EquipmentScreen({
      inputDispatcher: { pushContext: vi.fn(), popContext: vi.fn() } as any,
      containerId: "screen-equipment",
      campaignManager: {
        canSpend: () => true,
        hasRosterSpace: () => true,
        recruitSoldier: recruit,
        getLoadResult: () => ({ status: "empty" }),
        getState: () => state,
        addChangeListener: vi.fn(),
        removeChangeListener: vi.fn(),
      } as any,
      modalService: {} as any,
      currentSquad: {
        soldiers: [soldier("s1", "medic"), soldier("s2", "scout")],
        inventory: {},
      } as any,
      onBack: vi.fn(),
      onUpdate: vi.fn(),
      isShop: false,
      isCampaign: true,
    }).show();
  });

  it("offers the starting kinds with their price", () => {
    open("recruit-btn-large")!.click();
    for (const kind of ["assault", "medic", "scout"]) {
      expect(open(`recruit-${kind}`)?.textContent).toContain("100 CR");
    }
  });

  it("hires once and closes the panel", () => {
    open("soldier-slot-2")!.click();
    open("recruit-btn-large")!.click();
    open("recruit-assault")!.click();
    expect(recruit).toHaveBeenCalledTimes(1);
    expect(open("recruit-assault")).toBeNull();
    expect(open("remove-soldier-2")).not.toBeNull();
  });

  it("leaves recruiting when another slot is clicked", () => {
    open("soldier-slot-2")!.click();
    open("recruit-btn-large")!.click();
    const procurement = title();
    open("soldier-slot-3")!.click();
    expect(open("recruit-assault")).toBeNull();
    expect(title()).not.toBe(procurement);
    open("recruit-btn-large")!.click();
    open("soldier-slot-0")!.click();
    expect(open("recruit-assault")).toBeNull();
  });
});
