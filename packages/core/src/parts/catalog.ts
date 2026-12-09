// Part definitions loaded from data/parts/*.json. All tuning lives in data.
import binJson from "../../../../data/parts/bin.json" with { type: "json" };
import bumperJson from "../../../../data/parts/bumper.json" with { type: "json" };
import dominoJson from "../../../../data/parts/domino.json" with { type: "json" };
import funnelJson from "../../../../data/parts/funnel.json" with { type: "json" };
import seesawJson from "../../../../data/parts/seesaw.json" with { type: "json" };
import splitterJson from "../../../../data/parts/splitter.json" with { type: "json" };
import rampJson from "../../../../data/parts/ramp.json" with { type: "json" };
import sourceJson from "../../../../data/parts/source.json" with { type: "json" };
import simJson from "../../../../data/sim.json" with { type: "json" };
import type { PartDef, PartId, PartScoringDef, Tier, TierStats } from "../types.js";
import type { Vec2 } from "../sim/physics/PhysicsBackend.js";

function fail(id: string, msg: string): never {
  throw new Error(`data/parts/${id}.json: ${msg}`);
}

function numbers(id: string, field: string, value: unknown): Record<string, number> {
  if (typeof value !== "object" || value === null) fail(id, `${field} must be an object`);
  for (const [k, v] of Object.entries(value)) {
    if (typeof v !== "number" || !Number.isFinite(v)) fail(id, `${field}.${k} must be a number`);
  }
  return value as Record<string, number>;
}

const PAYOUT_UNITS = ["marble", "hit", "domino"] as const;

function parseScoring(id: string, value: unknown, tiers: readonly TierStats[]): PartScoringDef {
  if (typeof value !== "object" || value === null) fail(id, "scoring must be an object");
  const s = value as Record<string, unknown>;
  if (typeof s["about"] !== "string" || s["about"] === "") fail(id, "scoring.about must be a non-empty string");
  const per = s["per"];
  const pays = tiers.some((t) => t["payout"] !== undefined);
  if (per === undefined) {
    if (pays) fail(id, "tiers have a payout, so scoring.per must say what it is paid per");
    return { about: s["about"] };
  }
  const unit = PAYOUT_UNITS.find((u) => u === per);
  if (!unit) fail(id, `scoring.per must be one of ${PAYOUT_UNITS.join(", ")}`);
  if (!tiers.every((t) => typeof t["payout"] === "number")) fail(id, "scoring.per needs a payout on every tier");
  return { per: unit, about: s["about"] };
}

/** Validates the shape of a part JSON file and returns it as a PartDef. */
export function parsePartDef(json: unknown): PartDef {
  const j = json as Record<string, unknown>;
  const id = typeof j["id"] === "string" ? j["id"] : fail("?", "id must be a string");
  if (typeof j["name"] !== "string") fail(id, "name must be a string");
  const workshop = j["workshop"];
  if (workshop !== 1 && workshop !== 2 && workshop !== 3 && workshop !== 4 && workshop !== 5) {
    fail(id, "workshop must be 1-5");
  }
  const fp = numbers(id, "footprint", j["footprint"]);
  const w = fp["w"];
  const h = fp["h"];
  if (!Number.isInteger(w) || !Number.isInteger(h) || w === undefined || h === undefined || w < 1 || h < 1) {
    fail(id, "footprint must have positive integer w and h");
  }
  if (typeof j["baseCost"] !== "number") fail(id, "baseCost must be a number");
  const tierCostBase = j["tierCostBase"];
  if (tierCostBase !== undefined && typeof tierCostBase !== "number") fail(id, "tierCostBase must be a number");
  if (typeof j["blueprintRequired"] !== "boolean") fail(id, "blueprintRequired must be a boolean");
  const tiers = j["tiers"];
  if (!Array.isArray(tiers) || tiers.length !== 3) fail(id, "tiers must have exactly 3 entries");
  const t = tiers.map((x, i) => numbers(id, `tiers[${i}]`, x)) as [TierStats, TierStats, TierStats];
  const scoring = parseScoring(id, j["scoring"], t);
  return {
    id,
    name: j["name"],
    workshop,
    footprint: { w, h },
    baseCost: j["baseCost"],
    tiers: t,
    stats: numbers(id, "stats", j["stats"]),
    blueprintRequired: j["blueprintRequired"],
    scoring,
    ...(tierCostBase === undefined ? {} : { tierCostBase }),
  };
}

export const PART_DEFS: ReadonlyMap<PartId, PartDef> = new Map(
  [sourceJson, rampJson, binJson, funnelJson, bumperJson, splitterJson, dominoJson, seesawJson].map((j) => {
    const def = parsePartDef(j);
    return [def.id, def] as const;
  }),
);

export function partDef(id: PartId): PartDef {
  const def = PART_DEFS.get(id);
  if (!def) throw new Error(`Unknown part "${id}"`);
  return def;
}

/** A required stat (non-tiered) from a part's data file. */
export function stat(def: PartDef, key: string): number {
  const v = def.stats[key];
  if (v === undefined) throw new Error(`data/parts/${def.id}.json: missing stats.${key}`);
  return v;
}

/** A required per-tier stat from a part's data file. */
export function tierStat(def: PartDef, tier: Tier, key: string): number {
  const v = def.tiers[tier - 1]?.[key];
  if (v === undefined) throw new Error(`data/parts/${def.id}.json: missing tiers[${tier - 1}].${key}`);
  return v;
}

export interface ComboConfig {
  /** A payout continues a chain if it lands within this many ticks of the last. */
  windowTicks: number;
  /** Multiplier added per step of a chain (the first payout is step 0). */
  stepBonus: number;
  maxMultiplier: number;
}

export interface SimConfig {
  gravity: Vec2;
  despawnMarginCells: number;
  maxActiveMarbles: number;
  combo: ComboConfig;
}

export const SIM_CONFIG: SimConfig = simJson;
