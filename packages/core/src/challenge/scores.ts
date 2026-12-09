// Score histograms (docs/SPEC.md, "Metrics per challenge"): after a solve the
// player sees where they rank on Output, Parts and Footprint. Real scores come
// from Steam leaderboards in M6; until then every challenge gets a seeded,
// made-up crowd so the screens can be built and tested. Placeholder data is
// deterministic (the same challenge always shows the same crowd).
import { Rng } from "../rng.js";
import type { ChallengeDef } from "./challenge.js";

export type Metric = "output" | "parts" | "footprint";
export const METRICS: readonly Metric[] = ["output", "parts", "footprint"];

/** Which way is better for a metric. */
export function higherIsBetter(metric: Metric): boolean {
  return metric === "output";
}

/** Somewhere to read other players' scores from. Steam leaderboards implement it in M6. */
export interface ScoreSource {
  scores(challenge: ChallengeDef, metric: Metric): readonly number[];
}

function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A bell-ish number in [0, 1): the mean of three uniforms (no transcendental functions). */
function bell(rng: Rng): number {
  return (rng.next() + rng.next() + rng.next()) / 3;
}

/**
 * A made-up crowd of `count` results for one metric, scaled from the
 * challenge's own numbers: most players land a little worse than the star
 * thresholds, a few beat them.
 */
export function placeholderScores(def: ChallengeDef, metric: Metric, count = 240): number[] {
  const rng = new Rng(seedOf(`${def.id}/${metric}`));
  const out: number[] = [];
  const t = def.target;
  const seconds = t.windowTicks / 60;
  for (let i = 0; i < count; i++) {
    const b = bell(rng);
    switch (metric) {
      case "output": {
        // Coin targets: most solves land near the target. Other targets: about a coin a second, more with combos.
        out.push(t.type === "coinsInWindow" ? Math.round(t.coins * (0.7 + 1.1 * b)) : Math.round(seconds * (0.3 + 2 * b)));
        break;
      }
      case "parts":
        out.push(Math.max(1, Math.round(def.stars.partsCostMax * (0.6 + 2.4 * b))));
        break;
      case "footprint":
        out.push(Math.max(1, Math.round(def.stars.footprintMax * (0.5 + 3 * b))));
        break;
    }
  }
  return out;
}

export const PLACEHOLDER_SCORES: ScoreSource = { scores: placeholderScores };

export interface Histogram {
  /** Lower edge of the first bin and upper edge of the last. */
  min: number;
  max: number;
  /** Width of every bin. */
  width: number;
  counts: number[];
  /** Index of the bin holding `mark`, if given. */
  markBin: number;
}

/** Buckets `values` (plus `mark`, so it is always on the chart) into `bins` equal ranges. */
export function histogram(values: readonly number[], bins: number, mark?: number): Histogram {
  const all = mark === undefined ? values : [...values, mark];
  let min = Infinity;
  let max = -Infinity;
  for (const v of all) {
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  if (!Number.isFinite(min)) return { min: 0, max: 1, width: 1 / bins, counts: new Array<number>(bins).fill(0), markBin: -1 };
  if (max === min) max = min + 1;
  const width = (max - min) / bins;
  const bin = (v: number) => Math.min(bins - 1, Math.floor((v - min) / width));
  const counts = new Array<number>(bins).fill(0);
  for (const v of values) counts[bin(v)] = (counts[bin(v)] ?? 0) + 1;
  return { min, max, width, counts, markBin: mark === undefined ? -1 : bin(mark) };
}

/** Share of `values` that `mark` beats (0..1), counting ties as half. */
export function beatsShare(values: readonly number[], mark: number, metric: Metric): number {
  if (values.length === 0) return 1;
  let score = 0;
  for (const v of values) {
    if (v === mark) score += 0.5;
    else if (higherIsBetter(metric) ? mark > v : mark < v) score += 1;
  }
  return score / values.length;
}
