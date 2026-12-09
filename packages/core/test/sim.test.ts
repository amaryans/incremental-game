import { describe, expect, it } from "vitest";
import { createSim, runMachine } from "../src/sim/sim.js";
import { RapierBackend } from "../src/sim/physics/rapier/RapierBackend.js";
import type { LoadOptions, Machine, PlacedPart, SimEvent } from "../src/types.js";

const backend = () => new RapierBackend();

function machine(parts: PlacedPart[], w = 12, h = 10): Machine {
  return { version: 1, grid: { w, h }, parts };
}

async function run(m: Machine, ticks: number, options: LoadOptions = {}) {
  const sim = createSim(backend);
  await sim.load(m, 1, options);
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.step();
    events.push(...sim.drainEvents());
  }
  const result = sim.result();
  const snap = sim.snapshot();
  sim.dispose();
  return { events, result, snap };
}

const source = (x: number, y: number): PlacedPart => ({ part: "source", x, y, rot: 0 });
const bin = (x: number, y: number): PlacedPart => ({ part: "bin", x, y, rot: 0 });
const ramp = (x: number, y: number, length: number, flip = 0): PlacedPart => ({
  part: "ramp",
  x,
  y,
  rot: 0,
  config: { length, flip },
});

describe("Sim.load validation", () => {
  it.each([
    ["an unknown part", [{ part: "teapot", x: 0, y: 0, rot: 0 }]],
    ["a part outside the grid", [source(12, 0)]],
    ["overlapping parts", [source(1, 1), ramp(0, 1, 2)]],
    ["two sources", [source(0, 0), source(5, 0)]],
    ["a ramp that is too long", [ramp(0, 3, 5)]],
    ["a non-integer position", [source(0.5, 0)]],
  ] as [string, PlacedPart[]][])("rejects %s", async (_label, parts) => {
    const sim = createSim(backend);
    await expect(sim.load(machine(parts), 1)).rejects.toThrow();
    sim.dispose();
  });
});

describe("Marble Source", () => {
  it("drops one marble per second at tier 1, starting on tick 0", async () => {
    const { events } = await run(machine([source(1, 0)]), 121);
    const spawns = events.filter((e) => e.type === "spawn");
    expect(spawns.map((e) => e.tick)).toEqual([0, 60, 120]);
  });

  it("drops four per second at tier 3", async () => {
    const { events } = await run(machine([source(1, 0)]), 60, { tiers: { source: 3 } });
    expect(events.filter((e) => e.type === "spawn")).toHaveLength(4);
  });

  it("loses marbles that fall out of the grid", async () => {
    const { events, snap } = await run(machine([source(1, 0)]), 120);
    expect(events.some((e) => e.type === "lost")).toBe(true);
    expect(snap.marbles.every((m) => m.y < 10 + 2)).toBe(true);
  });
});

describe("Bin", () => {
  it("pays out and removes a marble that drops in", async () => {
    const { events, result, snap } = await run(machine([source(2, 0), bin(2, 6)]), 59);
    const payouts = events.filter((e) => e.type === "payout");
    expect(payouts).toHaveLength(1);
    expect(payouts[0]).toMatchObject({ part: 1, amount: 1, marble: 1 });
    expect(result.coins).toBe(1);
    expect(result.payouts).toBe(1);
    expect(snap.marbles).toEqual([]);
  });

  it("pays its tier value", async () => {
    const { result } = await run(machine([source(2, 0), bin(2, 6)]), 59, { tiers: { bin: 2 } });
    expect(result.coins).toBe(3);
  });
});

describe("Ramp", () => {
  const firstMarble = (snap: { marbles: { id: number; x: number; y: number }[] }) => snap.marbles.find((m) => m.id === 1) ?? { id: 0, x: NaN, y: NaN };

  it("rolls a marble down and off its low end to the right", async () => {
    // Ramp spans x 1-4. The marble lands near x 1.5 and leaves past x 4.
    const { snap } = await run(machine([source(1, 0), ramp(1, 2, 3)]), 110);
    expect(firstMarble(snap).x).toBeGreaterThan(5);
    expect(firstMarble(snap).y).toBeGreaterThan(3);
  });

  it("rolls to the left when flipped, as an exact mirror image", async () => {
    const right = firstMarble((await run(machine([source(1, 0), ramp(1, 2, 3)]), 110)).snap);
    const left = firstMarble((await run(machine([source(5, 0), ramp(3, 2, 3, 1)]), 110)).snap);
    // Mirror line between the two layouts is x = 3.5.
    expect(left.x).toBeCloseTo(7 - right.x, 3);
    expect(left.y).toBeCloseTo(right.y, 3);
  });

  it("rotates a quarter turn into a steep chute", async () => {
    // rot 1 turns the 2 x 1 ramp into a 1 x 2 chute sloping down to the left.
    const { snap } = await run(machine([source(1, 0), { part: "ramp", x: 1, y: 2, rot: 1, config: { length: 2 } }]), 50);
    expect(firstMarble(snap).x).toBeLessThan(1.5);
  });
});

describe("determinism", () => {
  const m = machine([source(1, 0), ramp(1, 2, 3), ramp(4, 5, 3, 1), bin(2, 9), bin(3, 9)]);

  it("gives the same hash when the same machine runs twice in one process", async () => {
    const a = await runMachine(m, 1, 600, backend);
    const b = await runMachine(m, 1, 600, backend);
    expect(a).toEqual(b);
  });

  it("does not depend on the order parts are listed in", async () => {
    const reversed: Machine = { ...m, parts: [...m.parts].reverse() };
    const a = await runMachine(m, 1, 600, backend);
    const b = await runMachine(reversed, 1, 600, backend);
    expect(b.hash).toBe(a.hash);
    expect(b.coins).toBe(a.coins);
  });

  it("changes the hash when the machine changes", async () => {
    const other: Machine = { ...m, parts: m.parts.slice(0, 3) };
    const a = await runMachine(m, 1, 600, backend);
    const b = await runMachine(other, 1, 600, backend);
    expect(b.hash).not.toBe(a.hash);
  });

  it("can reload a sim and repeat the run", async () => {
    const sim = createSim(backend);
    await sim.load(m, 1);
    for (let i = 0; i < 300; i++) sim.step();
    const first = sim.result();
    await sim.load(m, 1);
    for (let i = 0; i < 300; i++) sim.step();
    expect(sim.result()).toEqual(first);
    sim.dispose();
  });
});

describe("LoadOptions.maxSources", () => {
  it("allows several Sources for benchmarks and test rigs", async () => {
    const m = machine([source(1, 0), source(5, 0)]);
    const { events } = await run(m, 1, { maxSources: 2 });
    expect(events.filter((e) => e.type === "spawn")).toHaveLength(2);
  });
});
