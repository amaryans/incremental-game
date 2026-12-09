// Splitter: catches a falling marble on a small shelf and kicks it left or
// right in a fixed pattern. config.pattern picks the pattern (0 = L/R,
// 1 = L/L/R); config.flip mirrors it.
import { stat, tierStat } from "./catalog.js";
import { configInt, flipped } from "./behavior.js";
import type { PartBehavior } from "./behavior.js";
import { rect } from "./geometry.js";

/** Directions per pattern: -1 left, +1 right. */
export const SPLITTER_PATTERNS: readonly (readonly number[])[] = [
  [-1, 1],
  [-1, -1, 1],
];

export const splitterBehavior: PartBehavior = {
  id: "splitter",
  rotatable: false,
  flippable: true,
  defaults: () => ({ pattern: 0, flip: 0 }),
  size: (def) => def.footprint,
  validate(_def, placed) {
    configInt(placed, "pattern", 0, 0, SPLITTER_PATTERNS.length - 1);
    flipped(placed);
  },
  build(ctx, def, placed, tier) {
    const { w } = def.footprint;
    const top = stat(def, "floorTop");
    const inset = stat(def, "floorInset");
    const friction = stat(def, "friction");
    ctx.addStaticBody([
      { shape: { kind: "polygon", points: rect(inset, top, w - inset, top + stat(def, "floorThickness")) }, friction, restitution: 0 },
      { shape: { kind: "polygon", points: rect(inset, stat(def, "sensorTop"), w - inset, top) }, friction, restitution: 0, sensor: true },
    ]);
    const sign = flipped(placed) ? -1 : 1;
    const pattern = SPLITTER_PATTERNS[configInt(placed, "pattern", 0, 0, SPLITTER_PATTERNS.length - 1)] ?? [-1, 1];
    const kick = tierStat(def, tier, "kickSpeed");
    const lift = stat(def, "liftSpeed");
    let count = 0;
    return {
      onMarbleContact(c, shape, marble) {
        if (shape !== 1) return;
        const dir = (pattern[count % pattern.length] ?? 1) * sign;
        count++;
        c.setMarbleVelocity(marble, { x: dir * kick, y: -lift });
      },
    };
  },
};
