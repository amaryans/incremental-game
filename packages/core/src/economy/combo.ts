// The payout rule (docs/SPEC.md, "Payout rule"): every payout is
// bin value x marble value x combo multiplier. A combo is a chain of payouts
// from one marble's path, continued while each lands within windowTicks of the
// last. Multiplier = 1 + stepBonus per step, capped at maxMultiplier.
import type { ComboConfig } from "../parts/catalog.js";

/** Multiplier for the `count`-th payout of a chain (count >= 1). */
export function comboMultiplier(count: number, combo: ComboConfig): number {
  return Math.min(combo.maxMultiplier, 1 + combo.stepBonus * (count - 1));
}
