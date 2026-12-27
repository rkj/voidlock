/**
 * The message about a save that would not load sat straight on the background
 * art and could not be read (voidlock-jyi4f). It gets the opaque panel of the
 * form under it.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("voidlock-jyi4f: the refused-save message", () => {
  it("has an opaque panel behind it", () => {
    const css = readFileSync(resolve(process.cwd(), "src/styles/campaign-map.css"), "utf8");
    const rule =
      css.match(/\n\.campaign-setup-wizard \.campaign-load-notice \{([^}]*)\}/)?.[1] ?? "";

    expect(rule).toContain("background: var(--color-surface-elevated)");
    expect(rule).toContain("box-sizing: border-box");
  });
});
