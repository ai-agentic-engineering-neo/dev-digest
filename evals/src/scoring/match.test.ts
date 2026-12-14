/** The shared match vectors (also run by the server's scoring tests). */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { anyMatch, type Expectation, type FindingRange } from "./match.js";

interface Vector {
  name: string;
  expectation: Expectation;
  findings: FindingRange[];
  expected_match: boolean;
}

const vectors: Vector[] = JSON.parse(readFileSync(new URL("./match-vectors.json", import.meta.url), "utf8"));

describe("anyMatch against match-vectors.json", () => {
  it("loads a non-empty vector file", () => {
    // an empty file would make the loop below pass vacuously
    expect(vectors.length).toBeGreaterThan(5);
  });

  for (const v of vectors) {
    it(v.name, () => {
      // the evals matcher agrees with the vector's expected verdict
      expect(anyMatch(v.expectation, v.findings)).toBe(v.expected_match);
    });
  }
});
