import { describe, it, expect, vi, beforeEach } from "vitest";
import { AppServiceRegistry } from "@src/renderer/app/AppServiceRegistry";

describe("AppServiceRegistry", () => {
  let registry: AppServiceRegistry;

  beforeEach(() => {
    registry = new AppServiceRegistry();
  });

  it("should start with uninitialized properties", () => {
    expect(registry.gameClient).toBeUndefined();
    expect(registry.campaignManager).toBeUndefined();
    expect(registry.themeManager).toBeUndefined();
  });

  it("should cleanup registered inputDispatcher and tooltipManager on destroy", () => {
    const mockInputDispatcher = { destroy: vi.fn() };
    const mockTooltipManager = { destroy: vi.fn() };
    const mockMissionRunner = { stop: vi.fn() };

    registry.inputDispatcher = mockInputDispatcher as any;
    registry.tooltipManager = mockTooltipManager as any;
    registry.missionRunner = mockMissionRunner as any;

    registry.destroy();

    expect(mockInputDispatcher.destroy).toHaveBeenCalled();
    expect(mockTooltipManager.destroy).toHaveBeenCalled();
    expect(mockMissionRunner.stop).toHaveBeenCalled();
  });
});
