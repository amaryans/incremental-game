// Ramp: a static sloped track `length` cells long that drops from highEdge to
// lowEdge across its footprint. Unrotated it slopes down to the right;
// config.flip = 1 mirrors it to slope down to the left.
import { stat, tierStat } from "./catalog.js";
import { configInt } from "./behavior.js";
import type { PartBehavior } from "./behavior.js";
import { rotateInFootprint } from "./geometry.js";

function length(def: Parameters<PartBehavior["size"]>[0], placed: Parameters<PartBehavior["size"]>[1]): number {
  return configInt(placed, "length", def.footprint.w, stat(def, "minLength"), stat(def, "maxLength"));
}

export const rampBehavior: PartBehavior = {
  id: "ramp",
  flippable: true,
  defaults: (def) => ({ length: def.footprint.w, flip: 0 }),
  size: (def, placed) => ({ w: length(def, placed), h: def.footprint.h }),
  validate(def, placed) {
    length(def, placed);
    configInt(placed, "flip", 0, 0, 1);
  },
  build(ctx, def, placed, tier) {
    const size = { w: length(def, placed), h: def.footprint.h };
    const flip = configInt(placed, "flip", 0, 0, 1) === 1;
    const hi = stat(def, "highEdge");
    const lo = stat(def, "lowEdge");
    const t = stat(def, "thickness");
    const L = size.w;
    const slab = [
      { x: 0, y: hi },
      { x: L, y: lo },
      { x: L, y: lo + t },
      { x: 0, y: hi + t },
    ].map((p) => rotateInFootprint(flip ? { x: L - p.x, y: p.y } : p, size, placed.rot));
    ctx.addStaticBody([
      {
        shape: { kind: "polygon", points: slab },
        friction: tierStat(def, tier, "friction"),
        restitution: stat(def, "restitution"),
      },
    ]);
    return {};
  },
};
