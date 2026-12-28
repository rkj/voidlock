import { describe, it, expect } from "vitest";
import {
  FIRST_NAMES,
  LAST_NAMES,
  NameGenerator,
} from "@src/shared/utils/NameGenerator";
import { PRNG } from "@src/shared/PRNG";

describe("voidlock-6dvt7: a generated name never repeats a word", () => {
  it("has no name in both lists", () => {
    expect(FIRST_NAMES.filter((n) => LAST_NAMES.includes(n))).toEqual([]);
  });

  it("never draws the same word twice", () => {
    for (let seed = 0; seed < 5000; seed++) {
      const [first, last] = NameGenerator.generate(new PRNG(seed)).split(" ");
      expect(first).not.toBe(last);
    }
  });
});
