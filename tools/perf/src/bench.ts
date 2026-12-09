// Runs the Sim headless on the fixture, warms up until the marble cap is full,
// then times individual ticks.
import { performance } from "node:perf_hooks";
import { createSim, RapierBackend } from "@rube/core";
import type { LoadOptions, Machine } from "@rube/core";
import { summarize } from "./stats.js";
import type { TickStats } from "./stats.js";

export interface Fixture {
  description: string;
  maxSources: number;
  tiers: LoadOptions["tiers"];
  machine: Machine;
}

export interface BenchOptions {
  warmupTicks: number;
  measureTicks: number;
  /** Test flag: busy-wait this long inside every timed tick, to prove the gate fails. */
  slowMs?: number;
}

export interface BenchResult {
  stats: TickStats;
  activeMarbles: number; // smallest live count seen while timing
  warmupMs: number;
}

function busyWait(ms: number): void {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // spin
  }
}

export async function runBench(fixture: Fixture, opts: BenchOptions): Promise<BenchResult> {
  const sim = createSim(() => new RapierBackend());
  try {
    const load: LoadOptions = { maxSources: fixture.maxSources };
    if (fixture.tiers) load.tiers = fixture.tiers;
    await sim.load(fixture.machine, 1, load);
    const w0 = performance.now();
    for (let i = 0; i < opts.warmupTicks; i++) {
      sim.step();
      sim.drainEvents();
    }
    const warmupMs = performance.now() - w0;
    const samples: number[] = [];
    let activeMarbles = Infinity;
    for (let i = 0; i < opts.measureTicks; i++) {
      const t = performance.now();
      sim.step();
      if (opts.slowMs) busyWait(opts.slowMs);
      samples.push(performance.now() - t);
      sim.drainEvents();
      // Counting marbles is outside the timed section.
      if (i % 30 === 0) activeMarbles = Math.min(activeMarbles, sim.snapshot().marbles.length);
    }
    return { stats: summarize(samples), activeMarbles, warmupMs };
  } finally {
    sim.dispose();
  }
}
