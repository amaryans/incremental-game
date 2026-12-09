import { describe, expect, it } from "vitest";
import solutionsJson from "./challenges/solutions.json" with { type: "json" };
import {
  ChallengeTracker,
  blueprintsFor,
  challengeEditProblem,
  challengeMachine,
  describeTarget,
  parseChallengeDef,
  playerParts,
  runChallenge,
  solutionCost,
  starsFor,
  trayLeft,
} from "../src/challenge/challenge.js";
import type { ChallengeDef, ChallengeResult } from "../src/challenge/challenge.js";
import { CHALLENGES, challengeDef, workshopChallenges } from "../src/challenge/catalog.js";
import { recordRun } from "../src/challenge/progress.js";
import { beatsShare, histogram, placeholderScores } from "../src/challenge/scores.js";
import { RapierBackend } from "../src/sim/physics/rapier/RapierBackend.js";
import { readSave } from "../src/persistence/save.js";
import type { PlacedPart, SimEvent } from "../src/types.js";

const solutions = solutionsJson.solutions as Record<string, PlacedPart[]>;
const backend = () => new RapierBackend();
const p = (part: string, x: number, y: number, config?: Record<string, number>): PlacedPart => (config ? { part, x, y, rot: 0, config } : { part, x, y, rot: 0 });

/** A small valid challenge file to break in tests. */
function sample(): Record<string, unknown> {
  return {
    id: "test-01",
    workshop: 1,
    title: "Test",
    grid: { w: 12, h: 10 },
    fixed: [p("source", 5, 0), p("bin", 2, 9), p("bin", 8, 9)],
    tray: { ramp: 4, splitter: 1 },
    target: { type: "allBinsHit", windowTicks: 1800 },
    stars: { partsCostMax: 60, footprintMax: 40 },
    rewards: { blueprints: [1, 1, 1] },
  };
}

describe("challenge files", () => {
  it("ships the 8 Garage challenges in play order", () => {
    const garage = workshopChallenges(1);
    expect(garage.map((c) => c.id)).toEqual(["garage-01", "garage-02", "garage-03", "garage-04", "garage-05", "garage-06", "garage-07", "garage-08"]);
    expect(new Set(CHALLENGES.map((c) => c.title)).size).toBe(CHALLENGES.length);
    expect(challengeDef("garage-03").title).toBe("Every Bin Counts");
  });

  it("uses every target type", () => {
    expect(new Set(CHALLENGES.map((c) => c.target.type))).toEqual(new Set(["coinsInWindow", "allBinsHit", "comboAtLeast"]));
    expect(describeTarget({ type: "coinsInWindow", coins: 20, windowTicks: 1800 })).toBe("Earn 20 coins in 30 seconds.");
    expect(describeTarget({ type: "allBinsHit", windowTicks: 900 })).toBe("Get a marble into every Bin within 15 seconds.");
    expect(describeTarget({ type: "comboAtLeast", combo: 6, windowTicks: 1800 })).toBe("Make a 6-step combo within 30 seconds.");
  });

  it("refuses broken files with a reason", () => {
    const broken = (change: (j: Record<string, unknown>) => void) => {
      const j = sample();
      change(j);
      return () => parseChallengeDef(j);
    };
    expect(() => parseChallengeDef(sample())).not.toThrow();
    expect(broken((j) => (j["fixed"] = [p("bin", 2, 9)]))).toThrow(/exactly one Marble Source/);
    expect(broken((j) => (j["fixed"] = [p("source", 5, 0), p("bin", 5, 0)]))).toThrow(/overlaps/);
    expect(broken((j) => (j["fixed"] = [p("source", 50, 0)]))).toThrow(/outside the grid/);
    expect(broken((j) => (j["tray"] = { ramp: 0 }))).toThrow(/positive whole number/);
    expect(broken((j) => (j["tray"] = { source: 1 }))).toThrow(/not a placeable part/);
    expect(broken((j) => (j["tray"] = { rocket: 1 }))).toThrow(/not a placeable part/);
    expect(broken((j) => (j["target"] = { type: "fastest", windowTicks: 60 }))).toThrow(/target.type/);
    expect(broken((j) => (j["target"] = { type: "coinsInWindow", windowTicks: 60 }))).toThrow(/target.coins/);
    expect(broken((j) => (j["rewards"] = { blueprints: [1, 1] }))).toThrow(/three whole numbers/);
  });
});

describe("reference solutions", () => {
  it("has one for every challenge", () => {
    expect(Object.keys(solutions).sort()).toEqual(CHALLENGES.map((c) => c.id).sort());
  });

  it.each(CHALLENGES.map((c) => [c.id, c] as const))("%s: the reference solution earns all three stars", async (id, def) => {
    const sol = solutions[id] ?? [];
    expect(challengeEditProblem(def, challengeMachine(def, sol))).toBeNull();
    const r = await runChallenge(def, sol, backend);
    expect(r.met).toBe(true);
    expect(r.stars).toBe(3);
  });

  it.each(CHALLENGES.map((c) => [c.id, c] as const))("%s: an empty tray does not meet the target", async (_id, def) => {
    const r = await runChallenge(def, [], backend);
    expect(r.met).toBe(false);
    expect(r.stars).toBe(0);
  });

  // Downhill's stars are each reachable, and the tiers sit where a new player meets them:
  // a three-ramp staircase solves it, two ramps are cheap enough, and two long ramps
  // flush with each other (the marble flies the rest) are small enough.
  it.each([
    [1, [p("ramp", 1, 2, { length: 2, flip: 0 }), p("ramp", 3, 4, { length: 2, flip: 0 }), p("ramp", 5, 5, { length: 2, flip: 0 })]],
    [2, [p("ramp", 1, 2, { length: 2, flip: 0 }), p("ramp", 3, 4, { length: 4, flip: 0 })]],
    [3, [p("ramp", 1, 3, { length: 3, flip: 0 }), p("ramp", 4, 4, { length: 3, flip: 0 })]],
  ] as const)("garage-01: a %i-star solution earns exactly that", async (stars, sol) => {
    const r = await runChallenge(challengeDef("garage-01"), sol, backend);
    expect(r.met).toBe(true);
    expect(r.stars).toBe(stars);
  });

  it("gives the same result every run", async () => {
    const def = challengeDef("garage-08");
    const a = await runChallenge(def, solutions["garage-08"] ?? [], backend);
    const b = await runChallenge(def, solutions["garage-08"] ?? [], backend);
    expect(b).toEqual(a);
  });
});

describe("challenge rules", () => {
  const def = parseChallengeDef(sample());

  it("puts fixed parts first and the player's after", () => {
    const m = challengeMachine(def, [p("ramp", 1, 3)]);
    expect(m.parts.map((x) => x.part)).toEqual(["source", "bin", "bin", "ramp"]);
    expect(playerParts(def, m)).toEqual([p("ramp", 1, 3)]);
  });

  it("keeps fixed parts where they are", () => {
    const m = challengeMachine(def, []);
    const moved = { ...m, parts: [p("source", 4, 0), ...m.parts.slice(1)] };
    expect(challengeEditProblem(def, moved)).toBe("That part is fixed in this challenge");
    expect(challengeEditProblem(def, { ...m, parts: m.parts.slice(1) })).toBe("That part is fixed in this challenge");
  });

  it("limits the player to the tray", () => {
    expect(trayLeft(def, [p("ramp", 0, 3), p("ramp", 0, 5)])).toEqual({ ramp: 2, splitter: 1 });
    const twoSplitters = challengeMachine(def, [p("splitter", 1, 3), p("splitter", 3, 3)]);
    expect(challengeEditProblem(def, twoSplitters)).toBe("The tray only has 1 Splitter");
    expect(challengeEditProblem(def, challengeMachine(def, [p("bumper", 1, 3)]))).toBe("This challenge has no Bumper");
    expect(challengeEditProblem(def, challengeMachine(def, [p("ramp", 1, 3), p("splitter", 3, 3)]))).toBeNull();
  });

  it("prices Parts like the Bench and measures Footprint as the placed parts' bounding box", () => {
    expect(solutionCost([])).toEqual({ parts: 0, footprint: 0 });
    // Two ramps: 5 + round(5 x 1.15) = 11. Bounding box (1,2)-(7,4) = 6 x 2.
    expect(solutionCost([p("ramp", 1, 2, { length: 2 }), p("ramp", 3, 3, { length: 4 })])).toEqual({ parts: 11, footprint: 12 });
    expect(solutionCost([p("funnel", 4, 3)])).toEqual({ parts: 15, footprint: 6 });
  });

  it("gives one star for the target, then one each for Parts and Footprint", () => {
    expect(starsFor(def, false, { parts: 1, footprint: 1 })).toBe(0);
    expect(starsFor(def, true, { parts: 61, footprint: 41 })).toBe(1);
    expect(starsFor(def, true, { parts: 60, footprint: 41 })).toBe(2);
    expect(starsFor(def, true, { parts: 61, footprint: 40 })).toBe(2);
    expect(starsFor(def, true, { parts: 60, footprint: 40 })).toBe(3);
  });

  it("pays blueprints only for stars earned for the first time", () => {
    const rich: ChallengeDef = { ...def, rewards: { blueprints: [1, 2, 3] } };
    expect(blueprintsFor(rich, 0, 3)).toBe(6);
    expect(blueprintsFor(rich, 1, 2)).toBe(2);
    expect(blueprintsFor(rich, 2, 2)).toBe(0);
    expect(blueprintsFor(rich, 3, 1)).toBe(0);
  });

  it("tracks targets from events and ignores anything after the window", () => {
    const m = challengeMachine(def, []);
    const t = new ChallengeTracker(def, m);
    const pay = (tick: number, part: number, combo = 1): SimEvent => ({ type: "payout", tick, part, marble: 1, amount: 1, combo, multiplier: 1 });
    t.observe([pay(10, 1)]);
    expect(t.met).toBe(false);
    expect(t.progress()).toEqual({ value: 1, goal: 2 });
    t.observe([pay(1800, 2)]); // the window is ticks 0..1799
    expect(t.met).toBe(false);
    t.observe([pay(1799, 2, 4), { type: "lost", tick: 1799, marble: 2 }]);
    expect(t.met).toBe(true);
    expect(t.coins).toBe(2);
    expect(t.maxCombo).toBe(4);

    const combo = new ChallengeTracker({ ...def, target: { type: "comboAtLeast", combo: 3, windowTicks: 600 } }, m);
    combo.observe([pay(5, 1, 2)]);
    expect(combo.met).toBe(false);
    combo.observe([pay(6, 1, 3)]);
    expect(combo.met).toBe(true);
    const coins = new ChallengeTracker({ ...def, target: { type: "coinsInWindow", coins: 2, windowTicks: 600 } }, m);
    coins.observe([pay(5, 1), pay(6, 1)]);
    expect(coins.result([]).met).toBe(true);
  });
});

describe("challenge records", () => {
  const def = parseChallengeDef(sample());
  const result = (r: Partial<ChallengeResult>): ChallengeResult => ({ met: true, stars: 1, output: 10, parts: 50, footprint: 50, maxCombo: 1, binsHit: 2, binsTotal: 2, ...r });
  const sol = [p("splitter", 5, 2)];

  it("records a first solve and pays its blueprints", () => {
    const r = recordRun(def, undefined, result({ stars: 2, parts: 40 }), sol);
    expect(r.best).toEqual({ stars: 2, output: 10, parts: 40, footprint: 50, solution: sol, draft: sol });
    expect(r.blueprints).toBe(2);
    expect(r.improved).toEqual({ stars: true, output: true, parts: true, footprint: true });
  });

  it("keeps the best of each metric separately and pays only new stars", () => {
    const first = recordRun(def, undefined, result({ stars: 2, output: 10, parts: 40, footprint: 50 }), sol).best;
    const r = recordRun(def, first, result({ stars: 3, output: 8, parts: 45, footprint: 30 }), []);
    expect(r.best).toMatchObject({ stars: 3, output: 10, parts: 40, footprint: 30, solution: [], draft: [] });
    expect(r.blueprints).toBe(1);
    expect(r.improved).toEqual({ stars: true, output: false, parts: false, footprint: true });
  });

  it("only remembers the draft of a run that misses", () => {
    const first = recordRun(def, undefined, result({ stars: 1 }), sol).best;
    const r = recordRun(def, first, result({ met: false, stars: 0, output: 99 }), []);
    expect(r.best).toEqual({ ...first, draft: [] });
    expect(r.blueprints).toBe(0);
  });

  it("survives a save round trip and repairs bad records", () => {
    const save = readSave({
      saveVersion: 1,
      challenges: {
        "garage-01": { stars: 2, output: 28, parts: 11, footprint: 12, solution: [p("ramp", 1, 2)], draft: "oops" },
        "garage-02": { stars: 9, output: -4 },
        "no-such-challenge": { stars: 3 },
      },
    });
    expect(save.challenges).toEqual({
      "garage-01": { stars: 2, output: 28, parts: 11, footprint: 12, solution: [p("ramp", 1, 2)] },
      "garage-02": { stars: 3, output: 0, parts: 0, footprint: 0 },
    });
  });
});

describe("placeholder score histograms", () => {
  const def = challengeDef("garage-01");

  it("makes the same crowd every time, scaled from the challenge", () => {
    const a = placeholderScores(def, "parts");
    expect(a).toEqual(placeholderScores(def, "parts"));
    expect(a).not.toEqual(placeholderScores(def, "footprint"));
    expect(a).toHaveLength(240);
    expect(Math.min(...a)).toBeGreaterThan(0);
    expect(Math.max(...placeholderScores(def, "output"))).toBeGreaterThan(20);
  });

  it("buckets values, always placing the player's mark on the chart", () => {
    const h = histogram([1, 2, 2, 3, 9], 4, 12);
    expect(h.counts.reduce((s, n) => s + n, 0)).toBe(5);
    expect(h.min).toBe(1);
    expect(h.max).toBe(12);
    expect(h.markBin).toBe(3);
    expect(histogram([], 5).counts).toEqual([0, 0, 0, 0, 0]);
    expect(histogram([4, 4], 2, 4).markBin).toBe(0);
  });

  it("says what share of players a result beats", () => {
    expect(beatsShare([1, 2, 3, 4], 3, "output")).toBe(0.625);
    expect(beatsShare([1, 2, 3, 4], 3, "parts")).toBe(0.375);
    expect(beatsShare([], 3, "footprint")).toBe(1);
  });
});
