import { binBehavior } from "./bin.js";
import { rampBehavior } from "./ramp.js";
import { sourceBehavior } from "./source.js";
import type { PartBehavior } from "./behavior.js";

/** One behavior per part id. A part needs both a data file and a behavior. */
export const PART_BEHAVIORS: ReadonlyMap<string, PartBehavior> = new Map(
  [sourceBehavior, rampBehavior, binBehavior].map((b) => [b.id, b] as const),
);
