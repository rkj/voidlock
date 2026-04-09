// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { CampaignScreen } from "@src/renderer/screens/CampaignScreen";
import { CampaignManager } from "@src/renderer/campaign/CampaignManager";
import { MetaManager } from "@src/renderer/campaign/MetaManager";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";

describe("CampaignScreen Node Colors", () => {
  let container: HTMLElement;
  let manager: CampaignManager;
  let onNodeSelect: any;
  let onBack: any;
  let mockModalService: any;
  let mockTheme: any;
  let mockInput: any;

  beforeEach(() => {
    document.body.innerHTML = '<div id="screen-campaign"></div>';
    container = document.getElementById("screen-campaign")!;

    // Mock ResizeObserver
    global.ResizeObserver = vi.fn().mockImplementation(() => ({
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    }));

    manager = new CampaignManager(
      new (class {
        save() {}
        load() {
          return null;
        }
        remove() {}
        clear() {}
      })(),
      new MetaManager(new MockStorageProvider())
    );
    onNodeSelect = vi.fn();
    onBack = vi.fn();
    mockModalService = {
      alert: vi.fn().mockResolvedValue(undefined),
      confirm: vi.fn().mockResolvedValue(true),
    };
    mockTheme = {
      getAssetUrl: vi.fn().mockReturnValue("mock-url"),
      getColor: vi.fn().mockReturnValue("#ffffff"),
      getCurrentThemeId: vi.fn().mockReturnValue("default"),
    };
    mockInput = {
      pushContext: vi.fn(),
      popContext: vi.fn(),
    };

    // Mock HTMLCanvasElement.getContext
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
      strokeText: vi.fn(),
      drawImage: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      setLineDash: vi.fn(),
    });
  });

  it("should apply correct CSS classes for each node type", () => {
    manager.startNewCampaign(12345, "Standard");
    const state = manager.getState()!;
    
    // Setup one of each type
    state.nodes[0].type = "Combat";
    state.nodes[1].type = "Elite";
    state.nodes[2].type = "Boss";
    state.nodes[3].type = "Shop";
    state.nodes[4].type = "Event";

    const screen = new CampaignScreen({
      metaManager: new MetaManager(new MockStorageProvider()),
      containerId: "screen-campaign",
      campaignManager: manager,
      themeManager: mockTheme as any,
      inputDispatcher: mockInput as any,
      modalService: mockModalService as any,
      onNodeSelect: onNodeSelect,
      onMainMenu: onBack
    });
    screen.show();

    const node0 = container.querySelector(`[data-id="${state.nodes[0].id}"]`);
    expect(node0?.classList.contains("combat")).toBe(true);

    const node1 = container.querySelector(`[data-id="${state.nodes[1].id}"]`);
    expect(node1?.classList.contains("elite")).toBe(true);

    const node2 = container.querySelector(`[data-id="${state.nodes[2].id}"]`);
    expect(node2?.classList.contains("boss")).toBe(true);

    const node3 = container.querySelector(`[data-id="${state.nodes[3].id}"]`);
    expect(node3?.classList.contains("shop")).toBe(true);

    const node4 = container.querySelector(`[data-id="${state.nodes[4].id}"]`);
    expect(node4?.classList.contains("event")).toBe(true);
  });
});
