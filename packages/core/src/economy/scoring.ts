// Player-facing view of the payout rule (docs/SPEC.md, "Payout rule"): what
// each part pays, how combos multiply it, and where a run's coins came from.
// Read-only and derived from data; nothing here feeds the simulation.
import { SIM_CONFIG, partDef } from "../parts/catalog.js";
import { comboMultiplier } from "./combo.js";
import type { Machine, PartId, PayoutUnit, SimEvent, Tier } from "../types.js";
import { TICKS_PER_SECOND } from "../types.js";

export interface PartScoring {
  /** What one payout is counted per, or null for parts that pay nothing. */
  per: PayoutUnit | null;
  /** Base payout at tiers 1, 2 and 3 (before marble value and combo), or null. */
  payouts: [number, number, number] | null;
  /** Plain sentences from the part's data file. */
  about: string;
}

/** How a part earns coins, from its data file. */
export function partScoring(id: PartId): PartScoring {
  const def = partDef(id);
  const per = def.scoring.per ?? null;
  const pay = (t: 0 | 1 | 2) => def.tiers[t]["payout"] ?? 0;
  return { per, payouts: per ? [pay(0), pay(1), pay(2)] : null, about: def.scoring.about };
}

/** Short tray label: "+3 per hit", or "no coins" for parts that pay nothing. */
export function payoutLabel(id: PartId, tier: Tier = 1): string {
  const s = partScoring(id);
  if (!s.per || !s.payouts) return "no coins";
  return `+${s.payouts[tier - 1]} per ${s.per}`;
}

/** The combo rule's numbers, for explaining it. */
export interface ComboRule {
  windowSeconds: number;
  stepBonus: number;
  maxMultiplier: number;
  /** Payout count at which the multiplier stops growing. */
  maxStep: number;
}

export function comboRule(): ComboRule {
  const c = SIM_CONFIG.combo;
  let maxStep = 1;
  while (comboMultiplier(maxStep, c) < c.maxMultiplier && maxStep < 1000) maxStep++;
  return { windowSeconds: c.windowTicks / TICKS_PER_SECOND, stepBonus: c.stepBonus, maxMultiplier: c.maxMultiplier, maxStep };
}

/** Coins one part type made in a run, split into its base payouts and the extra from combos. */
export interface PartTally {
  part: PartId;
  payouts: number;
  /** Sum of payouts before the combo multiplier (base payout x marble value). */
  base: number;
  /** What combos added on top of base. */
  bonus: number;
}

/**
 * Adds a batch of sim events to a per-part-type tally (in place) and returns it.
 * Display only: base is recovered as amount / multiplier.
 */
export function tallyPayouts(tally: Map<PartId, PartTally>, machine: Machine, events: readonly SimEvent[]): Map<PartId, PartTally> {
  for (const e of events) {
    if (e.type !== "payout") continue;
    const part = machine.parts[e.part]?.part;
    if (part === undefined) continue;
    let t = tally.get(part);
    if (!t) {
      t = { part, payouts: 0, base: 0, bonus: 0 };
      tally.set(part, t);
    }
    const base = e.amount / e.multiplier;
    t.payouts++;
    t.base += base;
    t.bonus += e.amount - base;
  }
  return tally;
}
