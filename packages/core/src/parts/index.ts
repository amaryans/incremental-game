import { binBehavior } from "./bin.js";
import { bumperBehavior } from "./bumper.js";
import { dominoBehavior } from "./domino.js";
import { funnelBehavior } from "./funnel.js";
import { rampBehavior } from "./ramp.js";
import { seesawBehavior } from "./seesaw.js";
import { sourceBehavior } from "./source.js";
import { splitterBehavior } from "./splitter.js";
import type { PartBehavior } from "./behavior.js";

/** One behavior per part id. A part needs both a data file and a behavior. */
export const PART_BEHAVIORS: ReadonlyMap<string, PartBehavior> = new Map(
  [sourceBehavior, rampBehavior, binBehavior, funnelBehavior, bumperBehavior, splitterBehavior, dominoBehavior, seesawBehavior].map(
    (b) => [b.id, b] as const,
  ),
);
