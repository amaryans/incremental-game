import { describe, expect, it } from "vitest";
import { TICKS_PER_SECOND } from "../src/index.js";

describe("@rube/core scaffold", () => {
  it("runs the test suite", () => {
    expect(TICKS_PER_SECOND).toBe(60);
  });
});
