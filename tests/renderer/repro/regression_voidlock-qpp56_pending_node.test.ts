// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { CampaignScreen } from "@src/renderer/screens/CampaignScreen";
import { CampaignManager } from "@src/renderer/campaign/CampaignManager";
import { MetaManager } from "@src/renderer/campaign/MetaManager";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { stubCanvasGetContext } from "@tests/helpers/CanvasStub";

/** After a failed mission nothing said it could be played again (voidlock-qpp56). */
describe("voidlock-qpp56: a mission chosen and not done", () => {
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

    stubCanvasGetContext();
  });

  it("is marked as still to play, and the player stands on the one before", () => {
    manager.startNewCampaign(12345, "Simulation");
    const state = manager.getState()!;
    const [done, pending] = state.nodes;
    done.status = "Cleared";
    pending.status = "Accessible";
    state.currentNodeId = pending.id;
    state.history = [{ nodeId: done.id } as never];

    new CampaignScreen({
      metaManager: new MetaManager(new MockStorageProvider()),
      containerId: "screen-campaign",
      campaignManager: manager,
      themeManager: mockTheme as any,
      inputDispatcher: mockInput as any,
      modalService: mockModalService as any,
      onNodeSelect: onNodeSelect,
      onMainMenu: onBack
    }).show();

    const node = (id: string) => container.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
    expect(node(pending.id).querySelector(".node-caption")?.textContent).toBe(
      "Incomplete: select to deploy",
    );
    expect(node(pending.id).classList.contains("current")).toBe(false);
    expect(node(done.id).classList.contains("current")).toBe(true);
    node(pending.id).click();
    expect(onNodeSelect).toHaveBeenCalled();
  });
});
