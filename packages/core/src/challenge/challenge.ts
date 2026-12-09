// Puzzle challenges (docs/SPEC.md, "World structure" and "Scoring and
// sharing"): a fixed starting layout, a limited tray, a target to meet inside a
// fixed window of ticks, and stars for meeting it with cheap, compact machines.
// Everything here is pure: the UI and the headless runner feed it Sim events.
import { PART_DEFS } from "../parts/catalog.js";
import { partBounds } from "../parts/placement.js";
import { machineCost } from "../economy/costs.js";
import { RUN_SEED } from "../sim/seed.js";
import { createSim, validateMachine } from "../sim/sim.js";
import type { BackendFactory } from "../sim/physics/PhysicsBackend.js";
import type { Machine, PartId, PlacedPart, SimEvent } from "../types.js";
import { TICKS_PER_SECOND } from "../types.js";

export type ChallengeTarget =
  /** Earn at least `coins` before the window closes. */
  | { type: "coinsInWindow"; coins: number; windowTicks: number }
  /** Every Bin in the machine (fixed or placed) pays at least once. */
  | { type: "allBinsHit"; windowTicks: number }
  /** One combo chain reaches `combo` payouts. */
  | { type: "comboAtLeast"; combo: number; windowTicks: number };

export interface ChallengeDef {
  id: string;
  workshop: 1 | 2 | 3 | 4 | 5;
  title: string;
  /** One handwritten line from a society member (flavour, never a tutorial). */
  note?: string;
  grid: { w: number; h: number };
  /** Parts the player can't move, delete or reshape. Always includes the Source. */
  fixed: PlacedPart[];
  /** Most copies of each part the player may place. */
  tray: Record<PartId, number>;
  target: ChallengeTarget;
  /** Star 2 needs Parts <= partsCostMax; star 3 needs Footprint <= footprintMax. */
  stars: { partsCostMax: number; footprintMax: number };
  /** Blueprints for earning star 1, 2 and 3. */
  rewards: { blueprints: [number, number, number] };
}

export type Stars = 0 | 1 | 2 | 3;

/** The three scoring metrics (docs/SPEC.md, "Metrics per challenge"). */
export interface ChallengeMetrics {
  /** Coins earned in the window. Higher is better. */
  output: number;
  /** Total cost of the placed parts, priced like the Bench (base x 1.15^n). Lower is better. */
  parts: number;
  /** Cells in the bounding box of the placed parts. Lower is better. */
  footprint: number;
}

export interface ChallengeResult extends ChallengeMetrics {
  met: boolean;
  stars: Stars;
  maxCombo: number;
  binsHit: number;
  binsTotal: number;
}

function fail(id: string, msg: string): never {
  throw new Error(`data/challenges/${id}.json: ${msg}`);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const posInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;

function placed(id: string, v: unknown, where: string): PlacedPart {
  if (!isObj(v)) fail(id, `${where} must be an object`);
  const { part, x, y, rot, config } = v;
  if (typeof part !== "string" || !PART_DEFS.has(part)) fail(id, `${where}.part must be a known part id`);
  if (typeof x !== "number" || typeof y !== "number") fail(id, `${where} needs x and y`);
  if (rot !== 0 && rot !== 1 && rot !== 2 && rot !== 3) fail(id, `${where}.rot must be 0-3`);
  const p: PlacedPart = { part, x, y, rot };
  if (config !== undefined) {
    if (!isObj(config) || Object.values(config).some((c) => typeof c !== "number" && typeof c !== "string")) fail(id, `${where}.config must map names to values`);
    p.config = config as Record<string, number | string>;
  }
  return p;
}

/** Validates a challenge JSON file (shape, a loadable fixed layout, one Source) and returns it. */
export function parseChallengeDef(json: unknown): ChallengeDef {
  if (!isObj(json)) fail("?", "must be an object");
  const id = typeof json["id"] === "string" && json["id"] ? json["id"] : fail("?", "id must be a string");
  const workshop = json["workshop"];
  if (workshop !== 1 && workshop !== 2 && workshop !== 3 && workshop !== 4 && workshop !== 5) fail(id, "workshop must be 1-5");
  const title = typeof json["title"] === "string" && json["title"] ? json["title"] : fail(id, "title must be a string");
  const grid = json["grid"];
  if (!isObj(grid) || !posInt(grid["w"]) || !posInt(grid["h"])) fail(id, "grid needs positive whole w and h");
  const fixedRaw = json["fixed"];
  if (!Array.isArray(fixedRaw)) fail(id, "fixed must be a list of parts");
  const fixed = fixedRaw.map((p, i) => placed(id, p, `fixed[${i}]`));
  try {
    validateMachine({ version: 1, grid: { w: grid["w"], h: grid["h"] }, parts: fixed });
  } catch (e) {
    fail(id, `fixed layout: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (fixed.filter((p) => p.part === "source").length !== 1) fail(id, "fixed must include exactly one Marble Source");
  const trayRaw = json["tray"];
  if (!isObj(trayRaw)) fail(id, "tray must map part ids to counts");
  const tray: Record<PartId, number> = {};
  for (const [part, n] of Object.entries(trayRaw)) {
    if (!PART_DEFS.has(part) || part === "source") fail(id, `tray: "${part}" is not a placeable part`);
    if (!posInt(n)) fail(id, `tray.${part} must be a positive whole number`);
    tray[part] = n;
  }
  const t = json["target"];
  if (!isObj(t) || !posInt(t["windowTicks"])) fail(id, "target needs a type and a positive whole windowTicks");
  const windowTicks = t["windowTicks"];
  let target: ChallengeTarget;
  if (t["type"] === "coinsInWindow") {
    if (!posInt(t["coins"])) fail(id, "target.coins must be a positive whole number");
    target = { type: "coinsInWindow", coins: t["coins"], windowTicks };
  } else if (t["type"] === "allBinsHit") {
    if (!fixed.some((p) => p.part === "bin")) fail(id, "allBinsHit needs at least one fixed Bin");
    target = { type: "allBinsHit", windowTicks };
  } else if (t["type"] === "comboAtLeast") {
    if (!posInt(t["combo"])) fail(id, "target.combo must be a positive whole number");
    target = { type: "comboAtLeast", combo: t["combo"], windowTicks };
  } else {
    fail(id, "target.type must be coinsInWindow, allBinsHit or comboAtLeast");
  }
  const stars = json["stars"];
  if (!isObj(stars) || typeof stars["partsCostMax"] !== "number" || typeof stars["footprintMax"] !== "number") fail(id, "stars needs partsCostMax and footprintMax");
  const rewards = json["rewards"];
  const bp = isObj(rewards) ? rewards["blueprints"] : undefined;
  if (!Array.isArray(bp) || bp.length !== 3 || bp.some((n) => typeof n !== "number" || !Number.isInteger(n) || n < 0)) fail(id, "rewards.blueprints must be three whole numbers");
  const def: ChallengeDef = {
    id,
    workshop,
    title,
    grid: { w: grid["w"], h: grid["h"] },
    fixed,
    tray,
    target,
    stars: { partsCostMax: stars["partsCostMax"], footprintMax: stars["footprintMax"] },
    rewards: { blueprints: [bp[0] as number, bp[1] as number, bp[2] as number] },
  };
  if (typeof json["note"] === "string") def.note = json["note"];
  return def;
}

/** The target as one sentence, e.g. "Earn 20 coins in 30 seconds." */
export function describeTarget(target: ChallengeTarget): string {
  const s = target.windowTicks / TICKS_PER_SECOND;
  const secs = `${Number.isInteger(s) ? s : s.toFixed(1)} seconds`;
  switch (target.type) {
    case "coinsInWindow":
      return `Earn ${target.coins} coins in ${secs}.`;
    case "allBinsHit":
      return `Get a marble into every Bin within ${secs}.`;
    case "comboAtLeast":
      return `Make a ${target.combo}-step combo within ${secs}.`;
  }
}

/** The machine a challenge runs: its fixed parts first, then the player's. */
export function challengeMachine(def: ChallengeDef, player: readonly PlacedPart[]): Machine {
  return { version: 1, grid: { ...def.grid }, parts: [...structuredClone(def.fixed), ...structuredClone([...player])] };
}

/** The player's parts in a challenge machine (everything after the fixed ones). */
export function playerParts(def: ChallengeDef, machine: Machine): PlacedPart[] {
  return machine.parts.slice(def.fixed.length);
}

/** Copies of each tray part still available. */
export function trayLeft(def: ChallengeDef, player: readonly PlacedPart[]): Record<PartId, number> {
  const left = { ...def.tray };
  for (const p of player) left[p.part] = (left[p.part] ?? 0) - 1;
  return left;
}

/**
 * Why a challenge edit is not allowed, or null. Fixed parts must stay exactly
 * where they are, and the player may only use what the tray holds.
 */
export function challengeEditProblem(def: ChallengeDef, next: Machine): string | null {
  for (let i = 0; i < def.fixed.length; i++) {
    if (JSON.stringify(next.parts[i]) !== JSON.stringify(def.fixed[i])) return "That part is fixed in this challenge";
  }
  for (const [part, n] of Object.entries(trayLeft(def, playerParts(def, next)))) {
    if (n < 0) {
      const max = def.tray[part] ?? 0;
      const name = PART_DEFS.get(part)?.name ?? part;
      return max === 0 ? `This challenge has no ${name}` : `The tray only has ${max} ${name}${max === 1 ? "" : "s"}`;
    }
  }
  return null;
}

/** Parts and Footprint of a solution (Output comes from running it). */
export function solutionCost(player: readonly PlacedPart[]): { parts: number; footprint: number } {
  if (player.length === 0) return { parts: 0, footprint: 0 };
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of player) {
    const r = partBounds(p);
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  return { parts: machineCost({ version: 1, grid: { w: 0, h: 0 }, parts: [...player] }), footprint: (x1 - x0) * (y1 - y0) };
}

/** Stars for a run: one for meeting the target, then one each for Parts and Footprint. */
export function starsFor(def: ChallengeDef, met: boolean, cost: { parts: number; footprint: number }): Stars {
  if (!met) return 0;
  return (1 + (cost.parts <= def.stars.partsCostMax ? 1 : 0) + (cost.footprint <= def.stars.footprintMax ? 1 : 0)) as Stars;
}

/** Blueprints for raising a challenge's best from `before` stars to `after`. */
export function blueprintsFor(def: ChallengeDef, before: number, after: number): number {
  let n = 0;
  for (let s = before; s < after && s < 3; s++) n += def.rewards.blueprints[s] ?? 0;
  return n;
}

/**
 * Watches one challenge run. Feed it every Sim event; events at or after the
 * window are ignored, so a run that keeps going past it scores the same.
 */
export class ChallengeTracker {
  coins = 0;
  maxCombo = 0;
  private readonly bins: number[];
  private readonly hit = new Set<number>();

  constructor(
    readonly def: ChallengeDef,
    machine: Machine,
  ) {
    this.bins = machine.parts.flatMap((p, i) => (p.part === "bin" ? [i] : []));
  }

  get windowTicks(): number {
    return this.def.target.windowTicks;
  }

  get binsTotal(): number {
    return this.bins.length;
  }

  get binsHit(): number {
    return this.hit.size;
  }

  observe(events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.type !== "payout" || e.tick >= this.windowTicks) continue;
      this.coins += e.amount;
      this.maxCombo = Math.max(this.maxCombo, e.combo);
      if (this.bins.includes(e.part)) this.hit.add(e.part);
    }
  }

  /** Whether the target is met so far. */
  get met(): boolean {
    const t = this.def.target;
    switch (t.type) {
      case "coinsInWindow":
        return this.coins >= t.coins;
      case "allBinsHit":
        return this.bins.length > 0 && this.hit.size === this.bins.length;
      case "comboAtLeast":
        return this.maxCombo >= t.combo;
    }
  }

  /** Progress toward the target, for the HUD: e.g. { value: 12, goal: 20 }. */
  progress(): { value: number; goal: number } {
    const t = this.def.target;
    switch (t.type) {
      case "coinsInWindow":
        return { value: this.coins, goal: t.coins };
      case "allBinsHit":
        return { value: this.hit.size, goal: this.bins.length };
      case "comboAtLeast":
        return { value: this.maxCombo, goal: t.combo };
    }
  }

  result(player: readonly PlacedPart[]): ChallengeResult {
    const cost = solutionCost(player);
    const met = this.met;
    return {
      met,
      stars: starsFor(this.def, met, cost),
      output: this.coins,
      parts: cost.parts,
      footprint: cost.footprint,
      maxCombo: this.maxCombo,
      binsHit: this.binsHit,
      binsTotal: this.binsTotal,
    };
  }
}

/** Runs a solution headless for the challenge's whole window and scores it. Tier 1 parts, the standard seed. */
export async function runChallenge(def: ChallengeDef, player: readonly PlacedPart[], makeBackend: BackendFactory): Promise<ChallengeResult> {
  const machine = challengeMachine(def, player);
  const problem = challengeEditProblem(def, machine);
  if (problem) throw new Error(problem);
  const sim = createSim(makeBackend);
  try {
    await sim.load(machine, RUN_SEED);
    const tracker = new ChallengeTracker(def, machine);
    for (let t = 0; t < def.target.windowTicks; t++) {
      sim.step();
      tracker.observe(sim.drainEvents());
    }
    return tracker.result(player);
  } finally {
    sim.dispose();
  }
}
