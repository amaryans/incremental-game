// npm run perf [-- --slow-ms 20]
// Prints tick timings for the 2,000-marble fixture and exits non-zero when the
// p95 tick is over budget (after the allowed retries, since CI runners are noisy).
// In GitHub Actions the results are also written to the job summary.
import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { runBench } from "./bench.js";
import type { Fixture } from "./bench.js";
import { gate, markdownSummary } from "./stats.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const budget = JSON.parse(readFileSync(`${root}budget.json`, "utf8")) as {
  warmupTicks: number;
  measureTicks: number;
  minActiveMarbles: number;
  p95Ms: number;
  retries: number;
};
const fixture = JSON.parse(readFileSync(`${root}fixtures/2000-marbles.json`, "utf8")) as Fixture;

const { values } = parseArgs({
  options: {
    "slow-ms": { type: "string" },
    "p95-ms": { type: "string" },
  },
});
const slowMs = Number(values["slow-ms"] ?? process.env["RUBE_PERF_SLOW_MS"] ?? 0);
if (values["p95-ms"]) budget.p95Ms = Number(values["p95-ms"]);

let failed = true;
for (let attempt = 1; attempt <= 1 + budget.retries; attempt++) {
  const r = await runBench(fixture, { warmupTicks: budget.warmupTicks, measureTicks: budget.measureTicks, slowMs });
  const problems = gate(r.stats, r.activeMarbles, budget);
  const s = r.stats;
  console.log(
    `attempt ${attempt}: ${r.activeMarbles} marbles, ${s.ticks} ticks: mean ${s.meanMs.toFixed(2)} ms, ` +
      `p50 ${s.p50Ms.toFixed(2)} ms, p95 ${s.p95Ms.toFixed(2)} ms (budget ${budget.p95Ms}), max ${s.maxMs.toFixed(2)} ms` +
      ` [warm-up ${(r.warmupMs / 1000).toFixed(1)} s${slowMs ? `, slowed by ${slowMs} ms/tick` : ""}]`,
  );
  const summaryFile = process.env["GITHUB_STEP_SUMMARY"];
  if (summaryFile) appendFileSync(summaryFile, markdownSummary(s, r.activeMarbles, budget, problems, attempt));
  if (problems.length === 0) {
    failed = false;
    break;
  }
  for (const p of problems) console.error(`  over budget: ${p}`);
}
if (failed) {
  console.error("Performance check failed.");
  process.exitCode = 1;
} else {
  console.log("Performance check passed.");
}
