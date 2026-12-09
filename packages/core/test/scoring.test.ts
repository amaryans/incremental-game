import { describe, expect, it } from "vitest";
import { PART_DEFS, parsePartDef } from "../src/parts/catalog.js";
import { comboRule, partScoring, payoutLabel, tallyPayouts } from "../src/economy/scoring.js";
import type { PartTally } from "../src/economy/scoring.js";
import { createSim } from "../src/sim/sim.js";
import { RapierBackend } from "../src/sim/physics/rapier/RapierBackend.js";
import binJson from "../../../data/parts/bin.json" with { type: "json" };
import rampJson from "../../../data/parts/ramp.json" with { type: "json" };
import type { Machine, PartId, SimEvent } from "../src/types.js";

describe("part scoring info", () => {
  it("says what each Garage part pays, straight from its data file", () => {
    expect(partScoring("bin")).toMatchObject({ per: "marble", payouts: [1, 3, 10] });
    expect(partScoring("bumper")).toMatchObject({ per: "hit", payouts: [1, 2, 5] });
    expect(partScoring("domino")).toMatchObject({ per: "domino", payouts: [1, 2, 4] });
    for (const id of ["source", "ramp", "funnel", "splitter", "seesaw"]) {
      expect(partScoring(id)).toMatchObject({ per: null, payouts: null });
    }
    for (const id of PART_DEFS.keys()) expect(partScoring(id).about.length).toBeGreaterThan(10);
  });

  it("labels tray parts with their payout at the owned tier", () => {
    expect(payoutLabel("bin")).toBe("+1 per marble");
    expect(payoutLabel("bin", 3)).toBe("+10 per marble");
    expect(payoutLabel("bumper", 2)).toBe("+2 per hit");
    expect(payoutLabel("ramp", 3)).toBe("no coins");
  });

  it("explains the combo rule with the numbers in data/sim.json", () => {
    expect(comboRule()).toEqual({ windowSeconds: 2, stepBonus: 0.25, maxMultiplier: 5, maxStep: 17 });
  });

  it("refuses part files whose scoring doesn't match their tiers", () => {
    expect(() => parsePartDef({ ...binJson, scoring: undefined })).toThrow(/scoring must be an object/);
    expect(() => parsePartDef({ ...binJson, scoring: { about: "Pays." } })).toThrow(/scoring.per/);
    expect(() => parsePartDef({ ...binJson, scoring: { per: "bounce", about: "Pays." } })).toThrow(/one of marble, hit, domino/);
    expect(() => parsePartDef({ ...rampJson, scoring: { per: "hit", about: "Pays." } })).toThrow(/payout on every tier/);
  });
});

describe("run tally", () => {
  const machine: Machine = {
    version: 1,
    grid: { w: 6, h: 8 },
    parts: [
      { part: "source", x: 2, y: 0, rot: 0 },
      { part: "bumper", x: 2, y: 3, rot: 0 },
      { part: "bin", x: 0, y: 7, rot: 0 },
    ],
  };

  it("splits payouts per part type into base and combo bonus", () => {
    const events: SimEvent[] = [
      { type: "payout", tick: 1, part: 1, marble: 1, amount: 1, combo: 1, multiplier: 1 },
      { type: "payout", tick: 9, part: 2, marble: 1, amount: 1.25, combo: 2, multiplier: 1.25 },
      { type: "payout", tick: 9, part: 2, marble: 2, amount: 3, combo: 1, multiplier: 1 },
      { type: "spawn", tick: 0, part: 0, marble: 1 },
    ];
    const tally = tallyPayouts(new Map(), machine, events);
    expect(tally.get("bumper")).toEqual({ part: "bumper", payouts: 1, base: 1, bonus: 0 });
    expect(tally.get("bin")).toEqual({ part: "bin", payouts: 2, base: 4, bonus: 0.25 });
    expect(tally.has("source")).toBe(false);
  });

  it("adds up to the run's coins on a real machine", async () => {
    const sim = createSim(() => new RapierBackend());
    const m: Machine = { ...machine, parts: [...machine.parts, ...[1, 3, 4].map((x) => ({ part: "bin", x, y: 7, rot: 0 as const }))] };
    await sim.load(m, 1);
    const tally = new Map<PartId, PartTally>();
    for (let i = 0; i < 900; i++) {
      sim.step();
      tallyPayouts(tally, m, sim.drainEvents());
    }
    const result = sim.result();
    sim.dispose();
    let total = 0;
    for (const t of tally.values()) total += t.base + t.bonus;
    expect(result.coins).toBeGreaterThan(0);
    expect(tally.get("bumper")?.payouts).toBeGreaterThan(0);
    expect(total).toBeCloseTo(result.coins, 9);
  });
});
