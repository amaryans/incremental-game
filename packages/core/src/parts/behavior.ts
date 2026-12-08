// What a part behavior may do. Behaviors talk to physics only through the
// PhysicsBackend and to the rest of the sim only through PartContext.
// Gameplay logic (payouts, spawning, cooldowns) lives here, driven by contact
// events; timers count ticks.
import type { PartDef, PlacedPart, Tier } from "../types.js";
import type { PhysicsBackend, ShapeSpec, Vec2 } from "../sim/physics/PhysicsBackend.js";
import type { Size } from "./geometry.js";
import type { Rng } from "../rng.js";

export interface PartContext {
  readonly backend: PhysicsBackend;
  readonly tick: number;
  readonly liveMarbles: number;
  /** The run's seeded PRNG. The only allowed source of randomness. */
  readonly random: Rng;
  /** Creates a static body owned by this part at its grid cell; returns its handle. */
  addStaticBody(shapes: ShapeSpec[]): number;
  spawnMarble(at: Vec2, value: number): number;
  /** Pays out for a marble and removes it at the end of the tick. */
  payout(marble: number, amount: number): void;
}

export interface PartInstance {
  /** Called once per tick before the physics step, in stable part order. */
  beforeStep?(ctx: PartContext): void;
  /**
   * A contact started between collider `shape` (index into the shapes passed
   * to addStaticBody) and a marble.
   */
  onMarbleContact?(ctx: PartContext, shape: number, marble: number): void;
}

export interface PartBehavior {
  readonly id: string;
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
