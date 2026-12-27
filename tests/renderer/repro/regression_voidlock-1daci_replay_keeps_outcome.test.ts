// @vitest-environment jsdom
/**
 * An exported replay records the result and duration, and an import without
 * them claims neither (voidlock-1daci).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  newApp,
  closeApp,
  nav,
  report,
  click,
  expectOn,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";
import { MissionType } from "@src/shared/types";
import type { ReplayData } from "@src/shared/types";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

const replay: ReplayData = {
  seed: 5,
  missionType: MissionType.RecoverIntel,
  map: { width: 8, height: 8, cells: [] },
  squadConfig: { soldiers: [{ archetypeId: "assault", name: "Sarge" }], inventory: {} },
  commands: [],
};

const text = () => document.getElementById("screen-debrief")?.textContent ?? "";

/** Imports a replay file the way the file picker does. */
async function importFile(content: object) {
  nav(app).switchScreen("main-menu");
  app.handleReplayImport(JSON.stringify(content));
  await expectOn(app, "debrief");
}

/** What the debrief's export button writes. */
async function exportFile(): Promise<object> {
  const blobs: Blob[] = [];
  URL.createObjectURL = vi.fn((blob: Blob) => {
    blobs.push(blob);
    return "blob:replay";
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  click("#screen-debrief .debrief-button.secondary");
  const written = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blobs[0]);
  });
  return JSON.parse(written);
}

describe("voidlock-1daci: a replay file keeps the outcome", () => {
  it("exports the result and duration, and imports them back", async () => {
    app = await newApp();
    vi.mocked(app.registry.gameClient.getReplayData).mockReturnValue(replay);
    nav(app).switchScreen("mission");
    nav(app).switchScreenWithArgs({
      id: "debrief",
      showArgs: [{ ...report(), result: "Lost", timeSpent: 92_500 }],
    });

    const file = await exportFile();
    expect(file).toMatchObject({ seed: 5, report: { result: "Lost", timeSpent: 92_500 } });

    await importFile(file);
    expect(text()).toContain("OPERATION CLOSED");
    expect(text()).toContain("92.5s");
  });

  it("claims no victory and no duration for a file without them", async () => {
    app = await newApp();

    await importFile(replay);

    expect(text()).toContain("OUTCOME NOT RECORDED");
    expect(text()).not.toContain("0.0s");
    expect(text()).toContain("Sarge");
    expect(document.querySelector("#screen-debrief .debrief-header.success")).toBeNull();
  });
});
