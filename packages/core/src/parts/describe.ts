// Read-only views of a placed part for editors and renderers: its collider
// geometry, computed by running the part's own build() against a recording
// context, so drawings always match the physics exactly.
import { PART_BEHAVIORS } from "./index.js";
import { partDef } from "./catalog.js";
import type { PartContext } from "./behavior.js";
import { Rng } from "../rng.js";
import type { PlacedPart, Tier } from "../types.js";
import type { PhysicsBackend, ShapeSpec, Vec2 } from "../sim/physics/PhysicsBackend.js";

const noBackend = new Proxy({} as PhysicsBackend, {
  get() {
    throw new Error("partShapes: part behaviors may not touch physics while building");
  },
});

/** A body the part moves while running (a domino, a seesaw plank), in its rest pose. */
export interface MovingBody {
  /** Pivot, in footprint-local cells. Shapes are relative to it. */
  origin: Vec2;
  shapes: ShapeSpec[];
  /** Rest angle in radians (a seesaw rests tilted), clockwise on screen. */
  angle: number;
}

export interface PartGeometry {
  /** Static colliders, in footprint-local cells (rotation applied). */
  statics: ShapeSpec[];
  /** Moving bodies in creation order; Snapshot.bodies reports their poses by this order. */
  moving: MovingBody[];
}

/** Every collider a part creates, split into static shapes and moving bodies. */
export function partGeometry(placed: PlacedPart, tier: Tier = 1): PartGeometry {
  const behavior = PART_BEHAVIORS.get(placed.part);
  if (!behavior) throw new Error(`Unknown part "${placed.part}"`);
  const statics: ShapeSpec[] = [];
  const moving: MovingBody[] = [];
  let handles = 0;
  const movingByHandle = new Map<number, MovingBody>();
  const ctx: PartContext = {
    backend: noBackend,
    tick: 0,
    liveMarbles: 0,
    random: new Rng(0),
    addStaticBody(s) {
      statics.push(...s);
      return ++handles;
    },
    addKinematicBody(origin, s) {
      const body = { origin, shapes: s, angle: 0 };
      moving.push(body);
      movingByHandle.set(++handles, body);
      return handles;
    },
    setBodyPose(handle, _origin, angle) {
      const body = movingByHandle.get(handle);
      if (body) body.angle = angle;
    },
    spawnMarble: () => 0,
    marble: () => null,
    setMarbleVelocity: () => {},
    payout: () => {},
    score: () => {},
    chainOf: () => 0,
    newChain: () => 0,
    scoreChain: () => {},
    trigger: () => {},
  };
  const instance = behavior.build(ctx, partDef(placed.part), placed, tier);
  // The first tick settles moving bodies into their rest pose; record it.
  instance.beforeStep?.(ctx);
  return { statics, moving };
}

/** Static collider shapes of a part, in footprint-local cells (rotation applied). */
export function partShapes(placed: PlacedPart, tier: Tier = 1): ShapeSpec[] {
  return partGeometry(placed, tier).statics;
}

/** Whether a part can be turned with R. */
export function canRotate(part: string): boolean {
  return PART_BEHAVIORS.get(part)?.rotatable !== false;
}

/** Whether F mirrors a part. */
export function canFlip(part: string): boolean {
  return PART_BEHAVIORS.get(part)?.flippable === true;
}

/** Config a freshly picked tool starts with. */
export function defaultConfig(part: string): Record<string, number> {
  const behavior = PART_BEHAVIORS.get(part);
  return behavior?.defaults ? behavior.defaults(partDef(part)) : {};
}
