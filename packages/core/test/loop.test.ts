import { describe, expect, it } from "vitest";
import { FixedStepper } from "../src/sim/loop.js";

const TICK = 1 / 60;

describe("FixedStepper", () => {
  it("turns elapsed time into whole ticks and keeps the remainder", () => {
    const s = new FixedStepper();
    expect(s.advance(TICK * 2.5, 1)).toBe(2);
    expect(s.alpha).toBeCloseTo(0.5);
    expect(s.advance(TICK * 0.5, 1)).toBe(1);
    expect(s.alpha).toBeCloseTo(0);
  });

  it("scales by speed", () => {
    const s = new FixedStepper();
    expect(s.advance(TICK, 4)).toBe(4);
    expect(s.advance(TICK, 2)).toBe(2);
  });

  it("runs nothing while paused (speed 0)", () => {
    const s = new FixedStepper();
    expect(s.advance(1, 0)).toBe(0);
  });

  it("caps a long frame instead of spiralling", () => {
    const s = new FixedStepper(8);
    expect(s.advance(10, 1)).toBe(8);
    expect(s.alpha).toBeLessThan(1);
    expect(s.advance(TICK, 1)).toBe(1);
  });

  it("resets", () => {
    const s = new FixedStepper();
    s.advance(TICK * 0.7, 1);
    s.reset();
    expect(s.alpha).toBe(0);
  });
});
