// What a part behavior may do. Behaviors talk to physics only through the
// PhysicsBackend and to the rest of the sim only through PartContext.
// Gameplay logic (payouts, spawning, cooldowns) lives here, driven by contact
// events; timers count ticks.
import type { MarbleState, PartDef, PlacedPart, Tier } from "../types.js";
import type { PhysicsBackend, ShapeSpec, Vec2 } from "../sim/physics/PhysicsBackend.js";
import type { Size } from "./geometry.js";
import type { Rng } from "../rng.js";

/** Exact quarter turn in radians, for kinematic poses. A constant, not trig. */
export const HALF_PI = Math.PI / 2;

export interface PartContext {
  readonly backend: PhysicsBackend;
  readonly tick: number;
  readonly liveMarbles: number;
  /** The run's seeded PRNG. The only allowed source of randomness. */
  readonly random: Rng;
  /**
   * Creates a static body owned by this part at its grid cell; returns its
   * handle. Shape indexes count up across all bodies a part creates, in order.
   */
  addStaticBody(shapes: ShapeSpec[]): number;
  /**
   * Creates a kinematic body (moved by the part, e.g. a domino or seesaw plank)
   * whose origin sits at `origin`, in footprint-local cells. Its shapes are
   * relative to that origin, and the body turns about it.
   */
  addKinematicBody(origin: Vec2, shapes: ShapeSpec[]): number;
  /** Moves a kinematic body so its origin is at `origin` (footprint-local) turned by `angle` radians (clockwise on screen). */
  setBodyPose(body: number, origin: Vec2, angle: number): void;
  spawnMarble(at: Vec2, value: number): number;
  /** Position and velocity of a live marble, or null if it is gone. */
  marble(id: number): MarbleState | null;
  setMarbleVelocity(id: number, v: Vec2): void;
  /** Pays out for a marble (combo rule applies) and removes it at the end of the tick. */
  payout(marble: number, amount: number): void;
  /** Pays out for a marble (combo rule applies) and leaves it in play. */
  score(marble: number, amount: number): void;
  /** The combo chain a marble belongs to, for payouts that land later (dominoes). */
  chainOf(marble: number): number;
  /** A combo chain with no marble behind it (a part triggered by nothing). */
  newChain(): number;
  /** Pays out on a combo chain. `marble` is reported in the event (0 if none). */
  scoreChain(chain: number, amount: number, marble?: number): void;
  /** Triggers whatever part covers grid cell `cell` (world cells), on `chain`. */
  trigger(cell: Vec2, chain: number): void;
}

export interface PartInstance {
  /** Called once per tick before the physics step, in stable part order. */
  beforeStep?(ctx: PartContext): void;
  /**
   * A contact started between collider `shape` (index into all the shapes the
   * part created, in order) and a marble.
   */
  onMarbleContact?(ctx: PartContext, shape: number, marble: number): void;
  /** The matching contact ended (the marble left a sensor, or stopped touching). */
  onMarbleContactEnd?(ctx: PartContext, shape: number, marble: number): void;
  /** Another part (the last domino of a row) set this one off. */
  onTrigger?(ctx: PartContext, chain: number): void;
}

export interface PartBehavior {
  readonly id: string;
  /** False for parts that only make sense upright (default true). */
  readonly rotatable?: boolean;
  /** True for parts that config.flip mirrors. */
  readonly flippable?: boolean;
  /** Default config for a freshly picked tool, e.g. { length: 2, flip: 0 }. */
  defaults?(def: PartDef): Record<string, number>;
  /** Footprint before rotation (some parts size themselves from config). */
  size(def: PartDef, placed: PlacedPart): Size;
  /** Throws on invalid config. */
  validate(def: PartDef, placed: PlacedPart): void;
  /** Creates bodies (via ctx) and returns the instance that handles events. */
  build(ctx: PartContext, def: PartDef, placed: PlacedPart, tier: Tier): PartInstance;
}

/** Reads an integer config value, with a default; throws if out of range. */
export function configInt(placed: PlacedPart, key: string, fallback: number, min: number, max: number): number {
  const v = placed.config?.[key] ?? fallback;
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) {
    throw new Error(`${placed.part} at (${placed.x}, ${placed.y}): config.${key} must be an integer ${min}-${max}`);
  }
  return v;
}

/** Reads config.flip (0 or 1) as a boolean. */
export function flipped(placed: PlacedPart): boolean {
  return configInt(placed, "flip", 0, 0, 1) === 1;
}
