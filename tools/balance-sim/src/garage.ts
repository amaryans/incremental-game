// Headless Garage pacing estimate: a scripted "reasonable player" follows a
// fixed build order (the golden machines plus tier and grid purchases), earns
// at the rate each stage's machine actually produces in the real Sim, and
// buys the next step as soon as it can afford it. Reports the time to each
// purchase and to the delivery goal. This is the M3 stand-in for M5's full
// balance-sim; tuning lives in data/, so rerun this after changing it.
//
//   npx tsx tools/balance-sim/src/garage.ts
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RUN_SEED, RapierBackend, expansionCost, machineCost, nextTierCost, runMachine, workshopDef } from "@rube/core";
import type { Machine, PartId, Tier, Tiers } from "@rube/core";

const garage = workshopDef("garage");
const golden = (name: string): Machine =>
  (JSON.parse(readFileSync(fileURLToPath(new URL(`../../../packages/core/test/golden/machines/${name}.json`, import.meta.url)), "utf8")) as { machine: Machine }).machine;

type Step = { build: string; machine: Machine } | { tier: PartId } | { expand: true };

/** The build order. Machines are golden replays, so they are known to work. */
export const BUILD_ORDER: Step[] = [
  { build: "Source, Ramp, Bin", machine: golden("02-ramp-to-bin") },
  { build: "bumpers and a funnel", machine: golden("06-bumper-combo") },
  { tier: "bin" },
  { tier: "source" },
  { tier: "bumper" },
  { tier: "bin" },
  { expand: true },
  { expand: true },
  { build: "the whole Garage", machine: golden("10-garage-contraption") },
  { tier: "domino" },
  { tier: "seesaw" },
  { tier: "splitter" },
  { tier: "source" },
  { tier: "bumper" },
  { tier: "domino" },
];

/** Seconds a person spends building each new machine (none for upgrades). */
const BUILD_SECONDS = 60;
const MEASURE_TICKS = 3600;

async function coinsPerSecond(machine: Machine, tiers: Tiers): Promise<number> {
  if (!machine.parts.length) return 0;
  const r = await runMachine({ ...machine, grid: { w: 20, h: 12 } }, RUN_SEED, MEASURE_TICKS, () => new RapierBackend(), { tiers });
  return r.coins / (MEASURE_TICKS / 60);
}

export interface PacingReport {
  lines: string[];
  totalSeconds: number;
  /** Longest wait between purchases, in seconds. */
  longestWait: number;
}

export async function garagePacing(): Promise<PacingReport> {
  let t = 0;
  let coins = garage.startCoins;
  let machine: Machine = { version: 1, grid: garage.grid, parts: [] };
  let tiers: Tiers = {};
  let expansions = 0;
  let rate = 0;
  let longestWait = 0;
  const lines: string[] = [];
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  for (const step of BUILD_ORDER) {
    let price: number;
    let label: string;
    if ("build" in step) {
      price = machineCost(step.machine) - machineCost(machine);
      label = `build ${step.build}`;
    } else if ("tier" in step) {
      const owned = tiers[step.tier] ?? 1;
      price = nextTierCost(step.tier, owned) ?? Infinity;
      label = `${step.tier} tier ${owned + 1}`;
    } else {
      price = expansionCost(garage, expansions) ?? Infinity;
      label = `expand the Bench (+${garage.gridExpansion.columns} columns)`;
    }
    const wait = price > coins ? (rate > 0 ? (price - coins) / rate : Infinity) : 0;
    longestWait = Math.max(longestWait, wait);
    t += wait;
    coins += wait * rate - price;
    if ("build" in step) {
      t += BUILD_SECONDS;
      coins += BUILD_SECONDS * rate * 0.5; // the old machine runs while the next is built, about half the time
      machine = step.machine;
    } else if ("tier" in step) {
      tiers = { ...tiers, [step.tier]: ((tiers[step.tier] ?? 1) + 1) as Tier };
    } else expansions++;
    rate = await coinsPerSecond(machine, tiers);
    lines.push(`${clock(t).padStart(6)}  ${label.padEnd(34)} ${String(price).padStart(5)} coins   then ${(rate * 60).toFixed(0).padStart(5)} coins/min`);
  }
  const deliverWait = Math.max(0, garage.deliveryGoal - coins) / rate;
  longestWait = Math.max(longestWait, deliverWait);
  t += deliverWait;
  lines.push(`${clock(t).padStart(6)}  delivered ${garage.deliveryGoal} coins: the Garage is complete`);
  return { lines, totalSeconds: t, longestWait };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = await garagePacing();
  console.log(r.lines.join("\n"));
  console.log(`\nLongest wait between purchases: ${Math.round(r.longestWait)} s`);
}
