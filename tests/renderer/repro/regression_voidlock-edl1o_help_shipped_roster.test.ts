// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { DIRECTOR_EXPANSION_ROSTER, DIRECTOR_STANDARD_ROSTER } from "@src/content/libraries";
import type { GameApp } from "@src/renderer/app/GameApp";
import { enemyName } from "@src/renderer/i18n/enemyName";
import { EnemyType } from "@src/shared/types";
import { closeApp, newApp, press } from "../navigation/harness";

let app: GameApp;
afterEach(() => closeApp(app));

it("voidlock-edl1o: Help lists the Director roster and mission-placed enemies", async () => {
  app = await newApp();
  press("?");
  const guide = document.querySelector("#keyboard-help-overlay .help-enemy-guide")!;
  const names = Array.from(guide.querySelectorAll("dt"), (entry) => entry.textContent);
  const shipped = [...DIRECTOR_STANDARD_ROSTER, ...DIRECTOR_EXPANSION_ROSTER, EnemyType.Hive, EnemyType.Tutorial];
  expect(names).toHaveLength(shipped.length);
  expect(names).toEqual(expect.arrayContaining(shipped.map(enemyName)));
});
