// Marble Source: drops one marble at its cell centre every intervalTicks.
import { stat, tierStat } from "./catalog.js";
import type { PartBehavior } from "./behavior.js";

export const sourceBehavior: PartBehavior = {
  id: "source",
  size: (def) => def.footprint,
  validate: () => {},
  build(_ctx, def, placed, tier) {
    const interval = tierStat(def, tier, "intervalTicks");
    const value = stat(def, "marbleValue");
    const at = { x: placed.x + def.footprint.w / 2, y: placed.y + def.footprint.h / 2 };
    return {
      beforeStep(c) {
        if (c.tick % interval === 0) c.spawnMarble(at, value);
      },
    };
  },
};
