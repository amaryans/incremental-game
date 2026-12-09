// Pure timing statistics and the pass/fail gate, kept apart from the clock so
// they can be unit tested.

export interface TickStats {
  ticks: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
}

/** Nearest-rank percentile of already-sorted samples. */
function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1] ?? NaN;
}

export function summarize(samplesMs: readonly number[]): TickStats {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const sum = sorted.reduce((s, x) => s + x, 0);
  return {
    ticks: sorted.length,
    meanMs: sorted.length ? sum / sorted.length : NaN,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    maxMs: sorted.at(-1) ?? NaN,
  };
}

export interface Budget {
  p95Ms: number;
  minActiveMarbles: number;
}

/** Reasons the run failed the budget; empty means it passed. */
export function gate(stats: TickStats, activeMarbles: number, budget: Budget): string[] {
  const problems: string[] = [];
  if (!(stats.p95Ms <= budget.p95Ms)) {
    problems.push(`p95 tick ${stats.p95Ms.toFixed(2)} ms is over the ${budget.p95Ms} ms budget`);
  }
  if (activeMarbles < budget.minActiveMarbles) {
    problems.push(`only ${activeMarbles} active marbles; the fixture must keep at least ${budget.minActiveMarbles} in play`);
  }
  return problems;
}

export function markdownSummary(stats: TickStats, activeMarbles: number, budget: Budget, problems: string[], attempt: number): string {
  const f = (x: number) => x.toFixed(2);
  return [
    `### Sim performance: 2,000-marble fixture`,
    ``,
    `| Active marbles | Ticks timed | Mean | p50 | p95 (budget ${budget.p95Ms} ms) | Max | Result |`,
    `| --- | --- | --- | --- | --- | --- | --- |`,
    `| ${activeMarbles} | ${stats.ticks} | ${f(stats.meanMs)} ms | ${f(stats.p50Ms)} ms | ${f(stats.p95Ms)} ms | ${f(stats.maxMs)} ms | ${problems.length ? "❌ fail" : "✅ pass"} (attempt ${attempt}) |`,
    ...problems.map((p) => `\n- ${p}`),
    ``,
  ].join("\n");
}
