// Golden replays: hand-made machines run for 1,800 ticks (30 s) must give
// byte-identical results on every run and every OS. 01-05 date from M1 (Source,
// Ramp, Bin); 06-10 add the M3 Garage parts and combos.
//
// To regenerate after an intentional physics change, run
//   RUBE_UPDATE_GOLDEN=1 npx vitest run packages/core/test/golden
// and have a human confirm the machines still behave the same way before
// committing the new expected.json.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { runMachine } from "../../src/sim/sim.js";
import { RapierBackend } from "../../src/sim/physics/rapier/RapierBackend.js";
import type { LoadOptions, Machine, RunResult } from "../../src/types.js";

const TICKS = 1800;
const SEED = 1;
const here = fileURLToPath(new URL(".", import.meta.url));
const machinesDir = join(here, "machines");
const expectedPath = join(here, "expected.json");
const update = process.env["RUBE_UPDATE_GOLDEN"] === "1";

interface GoldenFile {
  description: string;
  tiers?: LoadOptions["tiers"];
  machine: Machine;
}

type Expected = Record<string, Record<string, RunResult>>; // backend name -> machine -> result

const expected = JSON.parse(readFileSync(expectedPath, "utf8")) as Expected;
const backend = new RapierBackend().name;
const names = readdirSync(machinesDir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.replace(/\.json$/, ""))
  .sort();
const actual: Record<string, RunResult> = {};

describe(`golden replays (${backend})`, () => {
  it("has a golden machine for every Garage part", () => {
    expect(names).toHaveLength(10);
    const used = new Set(names.flatMap((n) => (JSON.parse(readFileSync(join(machinesDir, `${n}.json`), "utf8")) as GoldenFile).machine.parts.map((p) => p.part)));
    expect([...used].sort()).toEqual(["bin", "bumper", "domino", "funnel", "ramp", "seesaw", "source", "splitter"]);
  });

  it.each(names)("%s", async (name) => {
    const golden = JSON.parse(readFileSync(join(machinesDir, `${name}.json`), "utf8")) as GoldenFile;
    const options: LoadOptions = golden.tiers ? { tiers: golden.tiers } : {};
    const result = await runMachine(golden.machine, SEED, TICKS, () => new RapierBackend(), options);
    actual[name] = result;
    expect(result.ticks).toBe(TICKS);
    if (!update) expect(result).toEqual(expected[backend]?.[name]);
  });

  afterAll(() => {
    if (!update) return;
    expected[backend] = Object.fromEntries(Object.entries(actual).sort(([a], [b]) => (a < b ? -1 : 1)));
    writeFileSync(expectedPath, `${JSON.stringify(expected, null, 2)}\n`);
  });
});
