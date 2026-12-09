// A player's record on one challenge, as kept in the save, and how a finished
// run updates it: best stars, best value of each metric among runs that met
// the target, and blueprints for stars earned for the first time.
import type { PlacedPart } from "../types.js";
import { blueprintsFor } from "./challenge.js";
import type { ChallengeDef, ChallengeResult } from "./challenge.js";

export interface ChallengeBest {
  /** Best stars so far (0 = not solved yet). */
  stars: number;
  /** Best Output, Parts and Footprint among runs that met the target (0 until solved). */
  output: number;
  parts: number;
  footprint: number;
  /** The player's parts in the run that earned the best stars. */
  solution?: PlacedPart[];
  /** The player's parts when they last left the challenge, restored next time. */
  draft?: PlacedPart[];
}

export interface RecordedRun {
  best: ChallengeBest;
  /** Blueprints earned by this run (new stars only). */
  blueprints: number;
  /** Which records this run set. */
  improved: { stars: boolean; output: boolean; parts: boolean; footprint: boolean };
}

export function emptyBest(): ChallengeBest {
  return { stars: 0, output: 0, parts: 0, footprint: 0 };
}

/** Folds one finished run into the player's record. Runs that miss the target change nothing but the draft. */
export function recordRun(def: ChallengeDef, prev: ChallengeBest | undefined, result: ChallengeResult, player: readonly PlacedPart[]): RecordedRun {
  const before = prev ?? emptyBest();
  const best: ChallengeBest = { ...before, draft: structuredClone([...player]) };
  const none = { stars: false, output: false, parts: false, footprint: false };
  if (!result.met) return { best, blueprints: 0, improved: none };
  const first = before.stars === 0;
  const improved = {
    stars: result.stars > before.stars,
    output: first || result.output > before.output,
    parts: first || result.parts < before.parts,
    footprint: first || result.footprint < before.footprint,
  };
  if (improved.output) best.output = result.output;
  if (improved.parts) best.parts = result.parts;
  if (improved.footprint) best.footprint = result.footprint;
  if (improved.stars || first) best.solution = structuredClone([...player]);
  best.stars = Math.max(before.stars, result.stars);
  return { best, blueprints: blueprintsFor(def, before.stars, best.stars), improved };
}
