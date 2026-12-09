// Core types shared across the simulation. See docs/SPEC.md, "Core types".
// Grid units are integer cells, +y points down. Rotation is quarter turns.

/** Simulation ticks per second. The sim always steps at a fixed 60 Hz. */
export const TICKS_PER_SECOND = 60;

export type PartId = string; // "ramp", "bin", ...
export type Rot = 0 | 1 | 2 | 3;
export type Tier = 1 | 2 | 3;

/** Per-tier tuning values for one part, e.g. { payout: 3 }. */
export type TierStats = Record<string, number>;

export interface PartDef {
  id: PartId;
  name: string;
  workshop: 1 | 2 | 3 | 4 | 5;
  footprint: { w: number; h: number };
  baseCost: number;
  /** Base for tier prices when it differs from baseCost (the free Source). */
  tierCostBase?: number;
  tiers: [TierStats, TierStats, TierStats];
  /** Tuning values that do not change with tier (geometry, friction, ...). */
  stats: Record<string, number>;
  blueprintRequired: boolean;
  /** How the part earns coins, for the player (docs/SPEC.md, "Payout rule"). */
  scoring: PartScoringDef;
}

/** What a payout is counted per: a marble caught, a hit, a falling domino. */
export type PayoutUnit = "marble" | "hit" | "domino";

export interface PartScoringDef {
  /** Set on parts that pay (their tiers carry `payout`); absent on parts that pay nothing. */
  per?: PayoutUnit;
  /** One or two plain sentences on what the part does for the score. */
  about: string;
}

export interface PlacedPart {
  part: PartId;
  x: number;
  y: number; // grid cell of the footprint's top-left
  rot: Rot;
  config?: Record<string, number | string>; // e.g. ramp length, splitter pattern
}

export interface Machine {
  version: 1;
  grid: { w: number; h: number };
  parts: PlacedPart[];
  wires?: { from: number; to: number }[]; // indexes into parts
}

export interface RunResult {
  ticks: number;
  coins: number;
  maxCombo: number;
  payouts: number;
  hash: string; // hash of final body states, for determinism tests
}

/** Pose of a moving part body (a domino, a seesaw plank), in world cells. */
export interface PartBodyState {
  /** Index of the owning part in machine.parts. */
  part: number;
  /** Which of that part's moving bodies, in creation order. */
  body: number;
  x: number;
  y: number;
  angle: number;
}

export interface MarbleState {
  id: number;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
}

/** What the renderer reads each tick. Static parts come from the Machine itself. */
export interface Snapshot {
  tick: number;
  coins: number;
  marbles: MarbleState[]; // ascending id
  /** Moving part bodies, in creation order (stable for a machine). */
  bodies: PartBodyState[];
}

export type SimEvent =
  | { type: "spawn"; tick: number; part: number; marble: number }
  /**
   * amount = base payout x marble value x combo multiplier. combo is the step
   * count of the chain (1 for a first payout); marble is 0 for chains with none.
   */
  | { type: "payout"; tick: number; part: number; marble: number; amount: number; combo: number; multiplier: number }
  | { type: "lost"; tick: number; marble: number };

export interface LoadOptions {
  /** Owned tier per part type; tiers apply to every copy. Default tier 1. */
  tiers?: Partial<Record<PartId, Tier>>;
  /**
   * Most Marble Sources allowed. The game rule is one per machine (default 1);
   * benchmarks and test rigs raise it to load many marbles quickly.
   */
  maxSources?: number;
}

/** The core's public API: everything else talks through this. */
export interface Sim {
  /** Async because the physics engine loads its WASM on first use. */
  load(machine: Machine, seed: number, options?: LoadOptions): Promise<void>;
  step(): void; // exactly one 1/60 s tick
  snapshot(): Snapshot;
  drainEvents(): SimEvent[];
  result(): RunResult;
  dispose(): void;
}
