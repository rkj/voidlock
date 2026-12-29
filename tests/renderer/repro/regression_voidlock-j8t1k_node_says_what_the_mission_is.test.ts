// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CampaignScreen } from "@src/renderer/screens/CampaignScreen";
import { EquipmentScreen } from "@src/renderer/screens/EquipmentScreen";
import { missionBriefing } from "@src/renderer/i18n/missionBriefing";
import type { CampaignNode } from "@src/shared/campaign_types";
import { MissionType } from "@src/shared/types";
import { t, I18nKeys } from "@src/renderer/i18n";
import { useStandardLocale } from "../i18n/test_helpers";

const node = (over: Partial<CampaignNode> = {}): CampaignNode => ({
  id: "node-1",
  type: "Combat",
  status: "Accessible",
  difficulty: 1,
  rank: 1,
  mapSeed: 1,
  connections: [],
  position: { x: 0, y: 0 },
  bonusLootCount: 0,
  missionType: MissionType.EscortVIP,
  ...over,
});

/** Nothing named the mission before the map was on screen (voidlock-j8t1k). */
describe("what the mission at a node is", () => {
  beforeEach(() => {
    useStandardLocale();
    document.body.innerHTML = '<div id="screen"></div>';
  });
  afterEach(() => {
    document.documentElement.classList.remove("mobile-touch");
  });

  it("names the type, says an escort has a VIP and is silent for a depot", () => {
    expect(missionBriefing(node())).toBe(
      `${t(I18nKeys.mission.type.escort_vip)}. ${t(I18nKeys.mission.type.escort_vip_brief)}`,
    );
    expect(missionBriefing(node({ missionType: MissionType.DestroyHive }))).toBe(
      t(I18nKeys.mission.type.destroy_hive),
    );
    expect(missionBriefing(node({ type: "Shop" }))).toBe("");
    expect(missionBriefing(node({ missionType: undefined }))).toBe("");
  });

  /** A sector map with the one node; returns its element and the two spies. */
  function sectorMap(answer: boolean) {
    const onNodeSelect = vi.fn();
    const show = vi.fn().mockResolvedValue(answer);
    const screen = new CampaignScreen({
      containerId: "screen",
      modalService: { show },
      onNodeSelect,
    } as any);
    const element = (screen as any).createNodeElement(
      node(),
      { currentNodeId: null, nodes: [node()] },
      1,
      1,
      0,
      0,
    ) as HTMLElement;
    return { element, onNodeSelect, show };
  }

  const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("is in the node's tooltip, and a mouse click opens the node at once", async () => {
    const { element, onNodeSelect, show } = sectorMap(false);
    expect(element.title).toContain(t(I18nKeys.mission.type.escort_vip_brief));

    element.click();
    await settled();

    expect(show).not.toHaveBeenCalled();
    expect(onNodeSelect).toHaveBeenCalled();
  });

  it.each([false, true])(
    "is shown to a finger before the node opens (answer %s)",
    async (answer) => {
      document.documentElement.classList.add("mobile-touch");
      const { element, onNodeSelect, show } = sectorMap(answer);

      element.click();
      await settled();

      expect(show.mock.calls[0][0].message).toBe(element.title);
      expect(onNodeSelect).toHaveBeenCalledTimes(answer ? 1 : 0);
    },
  );

  it("heads the ready room", () => {
    const screen = new EquipmentScreen({
      inputDispatcher: { pushContext: vi.fn(), popContext: vi.fn() },
      containerId: "screen",
      campaignManager: {
        canSpend: () => true,
        hasRosterSpace: () => true,
        getLoadResult: () => ({ status: "empty" }),
        getState: () => ({ scrap: 0, rules: { economyMode: "Open" }, roster: [] }),
        addChangeListener: vi.fn(),
        removeChangeListener: vi.fn(),
      },
      modalService: {},
      currentSquad: { soldiers: [], inventory: {} },
      onBack: vi.fn(),
      onUpdate: vi.fn(),
      isShop: false,
      isCampaign: true,
    } as any);
    screen.setBriefing(missionBriefing(node()));
    screen.show();

    expect(document.querySelector(".mission-briefing")?.textContent).toContain(
      t(I18nKeys.mission.type.escort_vip),
    );
  });
});
