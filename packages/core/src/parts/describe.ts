// Read-only views of a placed part for editors and renderers: its collider
// geometry, computed by running the part's own build() against a recording
// context, so drawings always match the physics exactly.
import { PART_BEHAVIORS } from "./index.js";
import { partDef } from "./catalog.js";
import type { PartContext } from "./behavior.js";
import { Rng } from "../rng.js";
import type { PlacedPart, Tier } from "../types.js";
import type { PhysicsBackend, ShapeSpec } from "../sim/physics/PhysicsBackend.js";

const noBackend = new Proxy({} as PhysicsBackend, {
  get() {
    throw new Error("partShapes: part behaviors may not touch physics while building");
  },
});

/** Static collider shapes of a part, in footprint-local cells (rotation applied). */
export function partShapes(placed: PlacedPart, tier: Tier = 1): ShapeSpec[] {
  const behavior = PART_BEHAVIORS.get(placed.part);
  if (!behavior) throw new Error(`Unknown part "${placed.part}"`);
  const shapes: ShapeSpec[] = [];
  const ctx: PartContext = {
    backend: noBackend,
    tick: 0,
    liveMarbles: 0,
    random: new Rng(0),
    addStaticBody(s) {
      shapes.push(...s);
      return 0;
    },
    spawnMarble: () => 0,
    payout: () => {},
  };
  behavior.build(ctx, partDef(placed.part), placed, tier);
  return shapes;
}
