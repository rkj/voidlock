import { describe, it, expect } from "vitest";
import { parseCase, runCase } from "@src/harness/SimulationAudit";

describe("voidlock-dv2w6: a soldier ordered to hold fire is not a stand-off", () => {
  it("reports no stand-off for the soldier told to ignore enemies", () => {
    // assault-1 is on IGNORE and sees elite-hive from t=9 s to past t=19 s
    const result = runCase(
      parseCase(
        "mission=Default,node=Elite,gen=Procedural,size=10,squad=2,seed=22524,player=orders",
      ),
      { maxSimMs: 24_000 },
    );

    expect(result.violations.filter((v) => v.kind === "standoff")).toEqual([]);
  });
});
