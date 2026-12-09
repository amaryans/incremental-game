// The M3 Garage parts: Funnel, Bumper, Splitter, Domino Row, Seesaw, and the
// payout rule with combos.
import { describe, expect, it } from "vitest";
import { createSim } from "../src/sim/sim.js";
import { RapierBackend } from "../src/sim/physics/rapier/RapierBackend.js";
import { comboMultiplier } from "../src/economy/combo.js";
import { SIM_CONFIG } from "../src/parts/catalog.js";
import { partGeometry, canFlip, canRotate, defaultConfig } from "../src/parts/describe.js";
import { checkPart } from "../src/parts/placement.js";
import type { LoadOptions, Machine, PlacedPart, SimEvent, Snapshot } from "../src/types.js";

const backend = () => new RapierBackend();
type Payout = Extract<SimEvent, { type: "payout" }>;

function machine(parts: PlacedPart[], w = 16, h = 12): Machine {
  return { version: 1, grid: { w, h }, parts };
}

async function run(m: Machine, ticks: number, options: LoadOptions = {}, every?: (s: Snapshot) => void) {
  const sim = createSim(backend);
  await sim.load(m, 1, options);
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.step();
    events.push(...sim.drainEvents());
    every?.(sim.snapshot());
  }
  const result = sim.result();
  const snap = sim.snapshot();
  sim.dispose();
  const payouts = events.filter((e): e is Payout => e.type === "payout");
  return { events, payouts, result, snap };
}

const p = (part: string, x: number, y: number, config?: Record<string, number>): PlacedPart => ({ part, x, y, rot: 0, ...(config ? { config } : {}) });

describe("payout rule", () => {
  it("adds 0.25 per combo step and caps at 5x", () => {
    const c = SIM_CONFIG.combo;
    expect([1, 2, 3, 5, 17, 40].map((n) => comboMultiplier(n, c))).toEqual([1, 1.25, 1.5, 2, 5, 5]);
  });

  it("keeps a chain going only while payouts land within 2 seconds", async () => {
    // A row of dominoes pays 5 times, 6 ticks apart, on the hitting marble's chain.
    const { payouts } = await run(machine([p("source", 0, 0), p("ramp", 0, 2, { length: 2, flip: 0 }), p("domino", 2, 3)]), 200);
    const first = payouts.slice(0, 5);
    expect(first.map((e) => e.combo)).toEqual([1, 2, 3, 4, 5]);
    expect(first.map((e) => e.amount)).toEqual([1, 1.25, 1.5, 1.75, 2]);
    expect(new Set(first.map((e) => e.marble))).toEqual(new Set([1]));
  });
});

describe("Funnel", () => {
  it("gathers marbles from across its mouth into one exit", async () => {
    for (const x of [0, 1, 2]) {
      const { payouts } = await run(machine([p("source", x, 0), p("funnel", 0, 3), p("bin", 1, 5)]), 120);
      expect(payouts.length, `source above column ${x}`).toBe(2);
    }
  });
});

describe("Bumper", () => {
  it("kicks marbles hard and pays once per cooldown", async () => {
    const speeds: number[] = [];
    const { payouts } = await run(machine([p("source", 2, 0), p("bumper", 2, 3)]), 75, {}, (s) => {
      const m = s.marbles.find((q) => q.id === 1);
      if (m) speeds.push(Math.sqrt(m.vx * m.vx + m.vy * m.vy));
    });
    expect(payouts).toHaveLength(1);
    expect(payouts[0]).toMatchObject({ part: 1, amount: 1, marble: 1 });
    // A dead-centre hit still leans sideways, so nothing balances on top.
    const { snap } = await run(machine([p("source", 2, 0), p("bumper", 2, 3)]), 600);
    expect(snap.marbles.filter((m) => Math.abs(m.x - 2.5) < 0.05 && m.y < 3.5)).toEqual([]);
    expect(Math.max(...speeds)).toBeGreaterThanOrEqual(6);
  });

  it("pays more at higher tiers", async () => {
    const { payouts } = await run(machine([p("source", 2, 0), p("bumper", 2, 3)]), 75, { tiers: { bumper: 3 } });
    expect(payouts[0]?.amount).toBe(5);
  });
});

describe("Splitter", () => {
  const sides = async (config: Record<string, number>) => {
    const { payouts } = await run(machine([p("source", 7, 0), p("funnel", 6, 1), p("splitter", 7, 3, config), p("bin", 5, 5), p("bin", 9, 5)]), 6 * 60 + 30, { tiers: { splitter: 2 } });
    return payouts.map((e) => (e.part === 3 ? "L" : "R")).join("");
  };

  it("sends marbles left, right, left, right", async () => {
    expect(await sides({ pattern: 0, flip: 0 })).toBe("LRLRLR");
  });

  it("follows the L/L/R pattern, mirrored by flip", async () => {
    expect(await sides({ pattern: 1, flip: 0 })).toBe("LLRLLR");
    expect(await sides({ pattern: 1, flip: 1 })).toBe("RRLRRL");
  });

  it("rejects unknown patterns", () => {
    expect(() => checkPart({ w: 8, h: 8 }, p("splitter", 1, 1, { pattern: 2 }))).toThrow(/pattern/);
  });
});

describe("Domino Row", () => {
  const row = [p("source", 0, 0), p("ramp", 0, 2, { length: 2, flip: 0 })];

  it("falls one domino at a time and the last one triggers the next part", async () => {
    const { payouts, snap } = await run(machine([...row, p("domino", 2, 3), p("domino", 7, 3)]), 160);
    const domino = payouts.filter((e) => e.part === 2 || e.part === 3);
    expect(domino.map((e) => e.part)).toEqual([2, 2, 2, 2, 2, 3, 3, 3, 3, 3]);
    expect(domino.map((e) => e.combo)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(domino.slice(1).map((e, i) => e.tick - (domino[i]?.tick ?? 0))).toEqual([6, 6, 6, 6, 10, 6, 6, 6, 6]);
    // Every domino of both rows lies flat (a quarter turn, clockwise).
    expect(snap.bodies).toHaveLength(10);
    for (const b of snap.bodies) expect(b.angle).toBeCloseTo(Math.PI / 2, 6);
  });

  it("stands back up after 3 seconds once no marble is on it", async () => {
    let upAgain = -1;
    await run(machine([p("source", 0, 0), p("ramp", 0, 2, { length: 2, flip: 0 }), p("domino", 2, 3), p("bin", 7, 4)]), 420, {}, (s) => {
      if (upAgain < 0 && s.tick > 120 && s.bodies.every((b) => b.angle === 0)) upAgain = s.tick;
    });
    expect(upAgain).toBeGreaterThan(100 + 180);
  });

  it("falls left when flipped", async () => {
    const { snap } = await run(machine([p("source", 7, 0), p("ramp", 6, 2, { length: 2, flip: 1 }), p("domino", 1, 3, { flip: 1 })]), 140);
    // Engines store angles as 32-bit floats.
    for (const b of snap.bodies) expect(b.angle).toBeCloseTo(-Math.PI / 2, 6);
  });

  it("can't be rotated", () => {
    expect(() => checkPart({ w: 8, h: 8 }, { ...p("domino", 0, 0), rot: 1 })).toThrow(/can't be rotated/);
    expect(canRotate("domino")).toBe(false);
    expect(canFlip("domino")).toBe(true);
    expect(canRotate("ramp")).toBe(true);
  });
});

describe("Seesaw", () => {
  it("rests tilted, tips when a marble lands on the raised end, and launches the marble waiting on the low end", async () => {
    const angles: number[] = [];
    let launched = 0;
    await run(machine([p("source", 3, 0), p("seesaw", 2, 4)]), 240, {}, (s) => {
      angles.push(s.bodies[0]?.angle ?? NaN);
      const m1 = s.marbles.find((m) => m.id === 1);
      if (m1 && m1.vy < -6) launched++;
    });
    expect(angles[5]).toBeCloseTo(-0.3, 6); // left end down at rest
    expect(angles.some((a) => Math.abs(a - 0.3) < 1e-6)).toBe(true); // tipped right
    expect(launched).toBeGreaterThan(0); // marble 1 was thrown up by a later landing
  });

  it("tips when the last domino of a row triggers it", async () => {
    const angles: number[] = [];
    await run(machine([p("source", 0, 0), p("ramp", 0, 2, { length: 2, flip: 0 }), p("domino", 2, 3), p("seesaw", 7, 2)]), 130, {}, (s) => {
      const plank = s.bodies.find((b) => b.part === 3);
      if (plank) angles.push(plank.angle);
    });
    expect(angles.at(-1)).toBeCloseTo(0.3, 6);
  });
});

describe("partGeometry", () => {
  it("separates static colliders from moving bodies", () => {
    const d = partGeometry(p("domino", 0, 0));
    expect(d.statics).toHaveLength(1);
    expect(d.moving).toHaveLength(5);
    const s = partGeometry(p("seesaw", 0, 0));
    expect(s.statics).toHaveLength(1);
    expect(s.moving).toHaveLength(1);
    expect(s.moving[0]?.shapes.filter((x) => x.sensor)).toHaveLength(2);
    expect(partGeometry(p("bumper", 0, 0)).moving).toEqual([]);
  });

  it("gives each part its default tool config", () => {
    expect(defaultConfig("ramp")).toEqual({ length: 2, flip: 0 });
    expect(defaultConfig("splitter")).toEqual({ pattern: 0, flip: 0 });
    expect(defaultConfig("bin")).toEqual({});
  });
});
