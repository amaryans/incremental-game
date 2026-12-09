import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runMachine } from "../src/sim/sim.js";
import { RapierBackend } from "../src/sim/physics/rapier/RapierBackend.js";
import { CODE_PREFIX, decodeMachine, encodeMachine, fromBase64Url, toBase64Url } from "../src/persistence/codec.js";
import { SAVE_VERSION, migrate } from "../src/persistence/migrations.js";
import type { Migration } from "../src/persistence/migrations.js";
import { newSave, readSave, writeSave } from "../src/persistence/save.js";
import type { LoadOptions, Machine } from "../src/types.js";

const goldenDir = fileURLToPath(new URL("./golden/machines/", import.meta.url));
const goldens = readdirSync(goldenDir)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => ({ name: f, ...(JSON.parse(readFileSync(join(goldenDir, f), "utf8")) as { machine: Machine; tiers?: LoadOptions["tiers"] }) }));

describe("base64url", () => {
  it("round-trips every length", () => {
    for (let n = 0; n < 40; n++) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 97 + n) & 255);
      const text = toBase64Url(bytes);
      expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
      expect(fromBase64Url(text)).toEqual(bytes);
    }
    expect(toBase64Url(new TextEncoder().encode("Rube!?"))).toBe(Buffer.from("Rube!?").toString("base64url"));
  });
});

describe("machine codes", () => {
  it.each(goldens.map((g) => [g.name, g] as const))("%s round-trips to an identical RunResult hash", async (_name, g) => {
    const code = encodeMachine(g.machine, g.tiers ?? {});
    expect(code.startsWith(CODE_PREFIX)).toBe(true);
    expect(code.length).toBeLessThan(260);
    const back = decodeMachine(code);
    expect(back.machine).toEqual(g.machine);
    const opts = (tiers: LoadOptions["tiers"]) => (tiers ? { tiers } : {});
    const a = await runMachine(g.machine, 1, 600, () => new RapierBackend(), opts(g.tiers));
    const b = await runMachine(back.machine, 1, 600, () => new RapierBackend(), opts(back.tiers));
    expect(b).toEqual(a);
  });

  it("gives the same code for the same machine", () => {
    const g = goldens[9];
    if (!g) throw new Error("missing golden");
    expect(encodeMachine(g.machine, g.tiers)).toBe(encodeMachine(structuredClone(g.machine), { ...g.tiers }));
  });

  it("explains bad codes", () => {
    expect(() => decodeMachine("hello")).toThrow(/should start with RUBE1:/);
    expect(() => decodeMachine("RUBE2:abc")).toThrow(/newer version/);
    const good = encodeMachine(goldens[0]?.machine ?? { version: 1, grid: { w: 4, h: 4 }, parts: [] });
    expect(() => decodeMachine(good.slice(0, good.length - 8))).toThrow(/damaged/);
    const overlap = encodeMachine({ version: 1, grid: { w: 4, h: 4 }, parts: [{ part: "bin", x: 1, y: 1, rot: 0 }, { part: "bin", x: 1, y: 1, rot: 0 }] });
    expect(() => decodeMachine(overlap)).toThrow(/overlaps/);
  });
});

describe("save format", () => {
  it("starts a fresh save in the Garage", () => {
    const s = readSave(null);
    expect(s).toEqual(newSave());
    expect(s.saveVersion).toBe(SAVE_VERSION);
    expect(s.workshops["garage"]).toMatchObject({ coins: 30, delivered: 0, completed: false });
  });

  it("round-trips through JSON", () => {
    const s = newSave();
    s.tiers = { bin: 2 };
    const garage = s.workshops["garage"];
    if (!garage) throw new Error("no garage");
    garage.coins = 41.25;
    garage.machine = goldens[5]?.machine ?? garage.machine;
    s.lastSeenAt = 1_765_000_000_000;
    expect(readSave(JSON.parse(writeSave(s)))).toEqual(s);
  });

  it("repairs damaged fields instead of failing", () => {
    const s = readSave({
      saveVersion: 1,
      tiers: { bin: 7, ramp: 2, teapot: 3 },
      workshops: { garage: { coins: "lots", delivered: 50, machine: { version: 1, grid: { w: 2, h: 2 }, parts: [{ part: "bin", x: 9, y: 9, rot: 0 }] } } },
      settings: { volume: 4 },
    });
    expect(s.tiers).toEqual({ ramp: 2 });
    expect(s.workshops["garage"]).toMatchObject({ coins: 30, delivered: 50, machine: { parts: [] } });
    expect(s.settings).toEqual({ sound: true, volume: 1, defaultSpeed: 1, showHelp: true });
  });

  it("runs migrations in order and refuses saves from newer builds", () => {
    const migrations: Migration[] = [(s) => ({ ...s, coinsV2: s["coins"] }), (s) => ({ ...s, renamed: s["coinsV2"] })];
    expect(migrate({ saveVersion: 1, coins: 5 }, migrations, 3)).toEqual({ saveVersion: 3, coins: 5, coinsV2: 5, renamed: 5 });
    expect(migrate({ saveVersion: 2, coinsV2: 6 }, migrations, 3)).toEqual({ saveVersion: 3, coinsV2: 6, renamed: 6 });
    expect(() => migrate({ saveVersion: 4 }, migrations, 3)).toThrow(/newer version/);
    expect(() => migrate({ saveVersion: 1 }, [], 2)).toThrow(/No migration from save format 1 to 2/);
    expect(() => readSave({ hello: 1 })).toThrow(/Not a Rube save/);
  });
});
