import { describe, expect, it } from "vitest";
import { gate, summarize } from "../src/stats.js";

const budget = { p95Ms: 10, minActiveMarbles: 1900 };

describe("perf stats", () => {
  it("summarizes tick samples with nearest-rank percentiles", () => {
    const samples = Array.from({ length: 100 }, (_, i) => i + 1); // 1..100 ms
    expect(summarize(samples)).toEqual({ ticks: 100, meanMs: 50.5, p50Ms: 50, p95Ms: 95, maxMs: 100 });
  });

  it("passes a run inside the budget", () => {
    expect(gate(summarize(Array(300).fill(6)), 2000, budget)).toEqual([]);
  });

  it("fails a deliberately slowed run", () => {
    // What --slow-ms 20 does to every tick.
    expect(gate(summarize(Array(300).fill(6 + 20)), 2000, budget)).toEqual([expect.stringMatching(/p95 tick 26\.00 ms/)]);
  });

  it("fails if the fixture stops holding enough marbles", () => {
    expect(gate(summarize([1]), 1200, budget)).toEqual([expect.stringMatching(/1200 active marbles/)]);
  });
});
