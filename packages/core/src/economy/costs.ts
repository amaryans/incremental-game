// Costs, tiers and grid expansion (docs/SPEC.md, "Formulas"). Growth rates live
// in data/economy.json; per-part bases in data/parts/*.json. Powers are taken
// by repeated multiplication (no Math.pow in core), so every platform agrees.
import economyJson from "../../../../data/economy.json" with { type: "json" };
import { PART_DEFS, partDef } from "../parts/catalog.js";
import type { Machine, PartDef, PartId, Tier } from "../types.js";
import type { WorkshopDef } from "./workshop.js";

export interface EconomyConfig {
  /** cost(n) = base x partCostGrowth^n, n = copies already placed. */
  partCostGrowth: number;
  /** tierCost(t) = base x tierCostGrowth^(t-1). */
  tierCostGrowth: number;
  /** Each grid expansion costs gridBase x gridExpansionGrowth^k. */
  gridExpansionGrowth: number;
}

export const ECONOMY: EconomyConfig = economyJson;

/** base x rate^n for whole n >= 0. */
export function grow(base: number, rate: number, n: number): number {
  let v = base;
  for (let i = 0; i < n; i++) v *= rate;
  return v;
}

/** Price of placing one more copy when `placed` copies are already in the machine. Whole coins. */
export function partCost(def: PartDef, placed: number): number {
  return Math.round(grow(def.baseCost, ECONOMY.partCostGrowth, placed));
}

/** Price of buying tier `t` of a part (tier 1 is owned from the start). Whole coins. */
export function tierCost(def: PartDef, t: Tier): number {
  return Math.round(grow(def.tierCostBase ?? def.baseCost, ECONOMY.tierCostGrowth, t - 1));
}

/** Price of the next tier above `owned`, or null at tier 3. */
export function nextTierCost(part: PartId, owned: Tier): number | null {
  return owned >= 3 ? null : tierCost(partDef(part), (owned + 1) as Tier);
}

/**
 * Coins sunk into a machine's parts: for each part type, cost(0) + cost(1) +
 * ... for its copies. Editing a machine charges or refunds the difference, so
 * deleting a part in build mode refunds 100% of what the last copy cost.
 */
export function machineCost(machine: Machine): number {
  const counts = new Map<PartId, number>();
  for (const p of machine.parts) counts.set(p.part, (counts.get(p.part) ?? 0) + 1);
  let total = 0;
  for (const [id, n] of counts) {
    const def = PART_DEFS.get(id);
    if (!def) continue;
    for (let i = 0; i < n; i++) total += partCost(def, i);
  }
  return total;
}

/** Price of placing one more `part` into `machine`. */
export function nextPartCost(machine: Machine, part: PartId): number {
  return partCost(partDef(part), machine.parts.filter((p) => p.part === part).length);
}

/** Price of grid expansion number k+1 (k already bought), or null past the workshop's limit. */
export function expansionCost(workshop: WorkshopDef, bought: number): number | null {
  const e = workshop.gridExpansion;
  if (bought >= e.max) return null;
  return Math.round(grow(e.baseCost, ECONOMY.gridExpansionGrowth, bought));
}

/** Grid size after `bought` expansions: each adds columns on the right. */
export function gridSize(workshop: WorkshopDef, bought: number): { w: number; h: number } {
  return { w: workshop.grid.w + workshop.gridExpansion.columns * bought, h: workshop.grid.h };
}
