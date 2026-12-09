// Workshop definitions (data/workshops/*.json) and a player's progress in one:
// coin balance, delivery toward the Grand Contraption, grid expansions and the
// machine on the Bench. Pure functions over plain data, so the save file is
// just this state.
import garageJson from "../../../../data/workshops/garage.json" with { type: "json" };
import { PART_DEFS } from "../parts/catalog.js";
import type { Machine, PartId, Tier } from "../types.js";
import { expansionCost, gridSize, machineCost, nextTierCost } from "./costs.js";

export interface WorkshopDef {
  id: string;
  name: string;
  workshop: 1 | 2 | 3 | 4 | 5;
  grid: { w: number; h: number };
  /** Coins in hand when the workshop opens, enough for a first machine. */
  startCoins: number;
  /** Coins to deliver to the Grand Contraption to finish the workshop. */
  deliveryGoal: number;
  gridExpansion: { columns: number; baseCost: number; max: number };
  tray: PartId[];
}

function fail(id: string, msg: string): never {
  throw new Error(`data/workshops/${id}.json: ${msg}`);
}

export function parseWorkshopDef(json: unknown): WorkshopDef {
  const j = json as Record<string, unknown>;
  const id = typeof j["id"] === "string" ? j["id"] : fail("?", "id must be a string");
  const num = (v: unknown, what: string) => (typeof v === "number" && Number.isFinite(v) ? v : fail(id, `${what} must be a number`));
  const grid = j["grid"] as Record<string, unknown> | undefined;
  const ge = j["gridExpansion"] as Record<string, unknown> | undefined;
  if (!grid || !ge) fail(id, "grid and gridExpansion are required");
  const tray = j["tray"];
  if (!Array.isArray(tray) || tray.some((t) => typeof t !== "string" || !PART_DEFS.has(t))) fail(id, "tray must list known part ids");
  const workshop = j["workshop"];
  if (workshop !== 1 && workshop !== 2 && workshop !== 3 && workshop !== 4 && workshop !== 5) fail(id, "workshop must be 1-5");
  return {
    id,
    name: typeof j["name"] === "string" ? j["name"] : fail(id, "name must be a string"),
    workshop,
    grid: { w: num(grid["w"], "grid.w"), h: num(grid["h"], "grid.h") },
    startCoins: num(j["startCoins"], "startCoins"),
    deliveryGoal: num(j["deliveryGoal"], "deliveryGoal"),
    gridExpansion: { columns: num(ge["columns"], "gridExpansion.columns"), baseCost: num(ge["baseCost"], "gridExpansion.baseCost"), max: num(ge["max"], "gridExpansion.max") },
    tray: tray as PartId[],
  };
}

export const WORKSHOPS: ReadonlyMap<string, WorkshopDef> = new Map([garageJson].map((j) => [j.id, parseWorkshopDef(j)] as const));

export function workshopDef(id: string): WorkshopDef {
  const w = WORKSHOPS.get(id);
  if (!w) throw new Error(`Unknown workshop "${id}"`);
  return w;
}

/** A player's progress in one workshop. Plain data: it is saved as-is. */
export interface WorkshopState {
  coins: number;
  /** Coins delivered to the Grand Contraption so far. */
  delivered: number;
  /** Grid expansions bought. */
  expansions: number;
  /** The machine on the Bench. Its parts are paid for (see machineCost). */
  machine: Machine;
  /** Lifetime payouts here, for the completion screen. */
  earned: number;
  bestCombo: number;
  /** Ticks of run mode here, for the completion screen. */
  runTicks: number;
  completed: boolean;
}

export function newWorkshopState(def: WorkshopDef): WorkshopState {
  return {
    coins: def.startCoins,
    delivered: 0,
    expansions: 0,
    machine: { version: 1, grid: { ...def.grid }, parts: [] },
    earned: 0,
    bestCombo: 0,
    runTicks: 0,
    completed: false,
  };
}

/** Whole coins the player can spend or deliver (payouts with combos can be fractional). */
export function spendable(state: WorkshopState): number {
  return Math.floor(state.coins + 1e-9);
}

/** Why a machine edit can't be paid for, or null. Refunds are always allowed. */
export function editProblem(state: WorkshopState, next: Machine): string | null {
  const delta = machineCost(next) - machineCost(state.machine);
  if (delta > 0 && delta > spendable(state)) return `Needs ${delta} coins (you have ${spendable(state)})`;
  return null;
}

/** Applies a machine edit, charging or refunding the cost difference. */
export function applyEdit(state: WorkshopState, next: Machine): WorkshopState {
  const delta = machineCost(next) - machineCost(state.machine);
  return { ...state, coins: state.coins - delta, machine: next };
}

export type Tiers = Partial<Record<PartId, Tier>>;

/** Buys the next tier of `part`; returns the new state and tiers, or a reason it can't. */
export function buyTier(state: WorkshopState, tiers: Tiers, part: PartId): { state: WorkshopState; tiers: Tiers } | string {
  const owned = tiers[part] ?? 1;
  const price = nextTierCost(part, owned);
  if (price === null) return "Already at the top tier";
  if (price > spendable(state)) return `Needs ${price} coins (you have ${spendable(state)})`;
  return { state: { ...state, coins: state.coins - price }, tiers: { ...tiers, [part]: (owned + 1) as Tier } };
}

/** Buys the next grid expansion; returns the new state, or a reason it can't. */
export function buyExpansion(def: WorkshopDef, state: WorkshopState): WorkshopState | string {
  const price = expansionCost(def, state.expansions);
  if (price === null) return "The Bench can't grow any further";
  if (price > spendable(state)) return `Needs ${price} coins (you have ${spendable(state)})`;
  const expansions = state.expansions + 1;
  return { ...state, coins: state.coins - price, expansions, machine: { ...state.machine, grid: gridSize(def, expansions) } };
}

/** Coins still needed to meet the delivery goal. */
export function deliveryRemaining(def: WorkshopDef, state: WorkshopState): number {
  return Math.max(0, def.deliveryGoal - state.delivered);
}

/** Delivers as many whole coins as possible (up to `amount` and the goal). */
export function deliver(def: WorkshopDef, state: WorkshopState, amount = Infinity): WorkshopState {
  const n = Math.max(0, Math.min(amount, spendable(state), deliveryRemaining(def, state)));
  const delivered = state.delivered + n;
  return { ...state, coins: state.coins - n, delivered, completed: state.completed || delivered >= def.deliveryGoal };
}

/** Banks a run's payouts. */
export function earn(state: WorkshopState, coins: number, bestCombo: number, ticks: number): WorkshopState {
  return {
    ...state,
    coins: state.coins + coins,
    earned: state.earned + coins,
    bestCombo: Math.max(state.bestCombo, bestCombo),
    runTicks: state.runTicks + ticks,
  };
}
