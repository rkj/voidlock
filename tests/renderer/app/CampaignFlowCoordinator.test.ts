import { describe, it, expect, vi, beforeEach } from "vitest";
import { CampaignFlowCoordinator } from "@src/renderer/app/CampaignFlowCoordinator";
import type { CampaignNode, CampaignState } from "@src/shared/campaign_types";
import type { ScreenManager } from "@src/renderer/ScreenManager";
import type { CampaignShell } from "@src/renderer/ui/CampaignShell";
import type { ModalService } from "@src/renderer/ui/ModalService";
import type { CampaignManager } from "@src/renderer/campaign/CampaignManager";

describe("CampaignFlowCoordinator", () => {
  let coordinator: CampaignFlowCoordinator;
  let mockCampaignManager: CampaignManager;
  let mockScreenManager: ScreenManager;
  let mockCampaignShell: CampaignShell;
  let mockModalService: ModalService;

  beforeEach(() => {
    mockCampaignManager = {
      getState: vi.fn(),
      advanceCampaignWithoutMission: vi.fn(),
      applyEventChoice: vi.fn(),
    } as unknown as CampaignManager;

    mockScreenManager = {
      show: vi.fn(),
    } as unknown as ScreenManager;

    mockCampaignShell = {
      show: vi.fn(),
      hide: vi.fn(),
    } as unknown as CampaignShell;

    mockModalService = {
      alert: vi.fn().mockResolvedValue(undefined),
      confirm: vi.fn().mockResolvedValue(true),
    } as unknown as ModalService;

    coordinator = new CampaignFlowCoordinator(
      mockCampaignManager,
      mockScreenManager,
      mockCampaignShell,
      mockModalService
    );
  });

  describe("onCampaignMenu", () => {
    it("should show campaign-summary if campaign status is Victory", () => {
      const mockState = { status: "Victory" } as CampaignState;
      vi.spyOn(mockCampaignManager, "getState").mockReturnValue(mockState);

      const applyTheme = vi.fn();
      const showSummary = vi.fn();
      const showCampaign = vi.fn();

      coordinator.onCampaignMenu(applyTheme, showSummary, showCampaign);

      expect(applyTheme).toHaveBeenCalled();
      expect(showSummary).toHaveBeenCalledWith(mockState);
      expect(mockScreenManager.show).toHaveBeenCalledWith("campaign-summary", true, true);
      expect(mockCampaignShell.hide).toHaveBeenCalled();
    });

    it("should show campaign screen if status is active", () => {
      const mockState = { status: "Active" } as CampaignState;
      vi.spyOn(mockCampaignManager, "getState").mockReturnValue(mockState);

      const applyTheme = vi.fn();
      const showSummary = vi.fn();
      const showCampaign = vi.fn();

      coordinator.onCampaignMenu(applyTheme, showSummary, showCampaign);

      expect(applyTheme).toHaveBeenCalled();
      expect(showCampaign).toHaveBeenCalled();
      expect(mockScreenManager.show).toHaveBeenCalledWith("campaign", true, true);
      expect(mockCampaignShell.show).toHaveBeenCalledWith("campaign", "sector-map");
    });
  });

  describe("onCampaignNodeSelected", () => {
    it("should handle Shop node type and advance campaign", async () => {
      const node = { id: "node-shop", type: "Shop" } as CampaignNode;
      const showCampaign = vi.fn();
      const prepareMission = vi.fn();

      await coordinator.onCampaignNodeSelected(node, showCampaign, prepareMission);

      expect(mockModalService.alert).toHaveBeenCalled();
      expect(mockCampaignManager.advanceCampaignWithoutMission).toHaveBeenCalledWith("node-shop", 100, 0);
      expect(showCampaign).toHaveBeenCalled();
    });

    it("should prepare normal mission setup for Combat node type", async () => {
      const node = { id: "node-combat", type: "Combat", rank: 1, mapSeed: 123 } as CampaignNode;
      const mockState = { rules: { mapGrowthRate: 0.5 } } as CampaignState;
      vi.spyOn(mockCampaignManager, "getState").mockReturnValue(mockState);

      const showCampaign = vi.fn();
      const prepareMission = vi.fn();

      await coordinator.onCampaignNodeSelected(node, showCampaign, prepareMission);

      expect(prepareMission).toHaveBeenCalled();
    });
  });
});
