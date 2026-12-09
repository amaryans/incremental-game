// The save document (docs/SPEC.md, "Save format"): one JSON object with a
// saveVersion, read through migrations and then normalised, so a missing or
// damaged field falls back to its default instead of breaking the game.
// Storage (IndexedDB on web, a file plus Steam Cloud on desktop) lives outside
// core; this module only turns saves into data and back.
import { PART_DEFS } from "../parts/catalog.js";
import { validateMachine } from "../sim/sim.js";
import { WORKSHOPS, newWorkshopState, workshopDef } from "../economy/workshop.js";
import type { Tiers, WorkshopState } from "../economy/workshop.js";
import type { Machine, PartId, PlacedPart, Tier } from "../types.js";
import { CHALLENGES } from "../challenge/catalog.js";
import type { ChallengeBest } from "../challenge/progress.js";
import { SAVE_VERSION, migrate } from "./migrations.js";
import type { Migration } from "./migrations.js";

export type { ChallengeBest };

export interface ProductionLine {
  workshop: string;
  machine: Machine;
  coinsPerMinute: number;
}

export interface Settings {
  sound: boolean;
  /** 0..1 */
  volume: number;
  /** Speed a run starts at. */
  defaultSpeed: 1 | 2 | 4;
  /** Show the keyboard help in the part tray. */
  showHelp: boolean;
}

export interface SaveData {
  saveVersion: typeof SAVE_VERSION;
  /** Coins are per workshop (see workshops); these never reset. */
  currencies: { blueprints: number; patents: number };
  /** Part types unlocked with blueprints (Garage parts need none). */
  unlocks: PartId[];
  /** Owned tier per part type; tiers apply to every copy. */
  tiers: Tiers;
  /** Patent perks owned (M5). */
  patents: string[];
  /** The workshop on screen. */
  current: string;
  workshops: Record<string, WorkshopState>;
  challenges: Record<string, ChallengeBest>;
  productionLines: ProductionLine[];
  settings: Settings;
  /** Wall-clock ms when the game last saved, written by the app (offline earnings, M5). */
  lastSeenAt: number;
}

export function newSave(): SaveData {
  return {
    saveVersion: SAVE_VERSION,
    currencies: { blueprints: 0, patents: 0 },
    unlocks: [],
    tiers: {},
    patents: [],
    current: "garage",
    workshops: { garage: newWorkshopState(workshopDef("garage")) },
    challenges: {},
    productionLines: [],
    settings: { sound: true, volume: 0.6, defaultSpeed: 1, showHelp: true },
    lastSeenAt: 0,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback: number, min = 0): number => (typeof v === "number" && Number.isFinite(v) && v >= min ? v : fallback);

function machineOr(v: unknown, fallback: Machine): Machine {
  if (!isObj(v)) return fallback;
  try {
    validateMachine(v as unknown as Machine);
    return v as unknown as Machine;
  } catch {
    return fallback;
  }
}

function workshopState(id: string, v: unknown): WorkshopState {
  const fresh = newWorkshopState(workshopDef(id));
  if (!isObj(v)) return fresh;
  const def = workshopDef(id);
  const expansions = Math.min(def.gridExpansion.max, Math.floor(num(v["expansions"], 0)));
  return {
    coins: num(v["coins"], fresh.coins, -Infinity),
    delivered: num(v["delivered"], 0),
    expansions,
    machine: machineOr(v["machine"], fresh.machine),
    earned: num(v["earned"], 0),
    bestCombo: num(v["bestCombo"], 0),
    runTicks: num(v["runTicks"], 0),
    completed: v["completed"] === true,
  };
}

function partsOr(v: unknown): PlacedPart[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const ok = v.every((p) => isObj(p) && typeof p["part"] === "string" && PART_DEFS.has(p["part"]) && typeof p["x"] === "number" && typeof p["y"] === "number" && [0, 1, 2, 3].includes(p["rot"] as number));
  return ok ? (v as PlacedPart[]) : undefined;
}

/** Keeps known challenges' records with sane numbers; drops the rest. */
function challengeRecords(v: unknown): Record<string, ChallengeBest> {
  const out: Record<string, ChallengeBest> = {};
  if (!isObj(v)) return out;
  for (const c of CHALLENGES) {
    const r = v[c.id];
    if (!isObj(r)) continue;
    const best: ChallengeBest = {
      stars: Math.min(3, Math.floor(num(r["stars"], 0))),
      output: num(r["output"], 0),
      parts: num(r["parts"], 0),
      footprint: num(r["footprint"], 0),
    };
    const solution = partsOr(r["solution"]);
    const draft = partsOr(r["draft"]);
    if (solution) best.solution = solution;
    if (draft) best.draft = draft;
    out[c.id] = best;
  }
  return out;
}

/** Reads any save this build understands. Throws only for saves from a newer build. */
export function readSave(raw: unknown, migrations?: readonly Migration[], current?: number): SaveData {
  if (raw === null || raw === undefined) return newSave();
  if (!isObj(raw)) throw new Error("Not a Rube save");
  const s = migrate(raw, migrations, current);
  const fresh = newSave();
  const tiers: Tiers = {};
  if (isObj(s["tiers"])) {
    for (const [k, t] of Object.entries(s["tiers"])) if (PART_DEFS.has(k) && (t === 1 || t === 2 || t === 3)) tiers[k] = t as Tier;
  }
  const workshops: Record<string, WorkshopState> = {};
  const rawWorkshops = isObj(s["workshops"]) ? s["workshops"] : {};
  for (const id of WORKSHOPS.keys()) workshops[id] = workshopState(id, rawWorkshops[id]);
  const currencies = isObj(s["currencies"]) ? s["currencies"] : {};
  const settings = isObj(s["settings"]) ? s["settings"] : {};
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return {
    saveVersion: SAVE_VERSION,
    currencies: { blueprints: num(currencies["blueprints"], 0), patents: num(currencies["patents"], 0) },
    unlocks: strings(s["unlocks"]).filter((id) => PART_DEFS.has(id)),
    tiers,
    patents: strings(s["patents"]),
    current: typeof s["current"] === "string" && WORKSHOPS.has(s["current"]) ? s["current"] : fresh.current,
    workshops,
    challenges: challengeRecords(s["challenges"]),
    productionLines: Array.isArray(s["productionLines"]) ? (s["productionLines"] as ProductionLine[]) : [],
    settings: {
      sound: settings["sound"] !== false,
      volume: Math.min(1, num(settings["volume"], fresh.settings.volume)),
      defaultSpeed: settings["defaultSpeed"] === 2 || settings["defaultSpeed"] === 4 ? settings["defaultSpeed"] : 1,
      showHelp: settings["showHelp"] !== false,
    },
    lastSeenAt: num(s["lastSeenAt"], 0),
  };
}

/** The save as a JSON string (what the storage adapters write). */
export function writeSave(save: SaveData): string {
  return JSON.stringify(save);
}
