import { describe, expect, it } from "vitest";
import { Rng } from "../src/rng.js";

describe("mulberry32 Rng", () => {
  it("matches the reference mulberry32 sequence", () => {
    // Reference values from the canonical mulberry32 (seed 1).
    const r = new Rng(1);
    expect([r.nextU32(), r.nextU32(), r.nextU32()]).toEqual([2693262067, 11749833, 2265367787]);
  });

  it("gives the same sequence for the same seed", () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });

  it("gives floats in [0, 1) and ints in range", () => {
    const r = new Rng(7);
    for (let i = 0; i < 1000; i++) {
      const f = r.next();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      const n = r.int(3, 6);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(6);
    }
  });

  it("can save and restore its state", () => {
    const r = new Rng(9);
    r.next();
    const saved = r.state;
    const x = r.next();
    expect(Rng.fromState(saved).next()).toBe(x);
  });
});
