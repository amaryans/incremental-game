import { describe, expect, it } from "vitest";
import { partDef } from "../src/parts/catalog.js";
import { expansionCost, gridSize, grow, machineCost, nextPartCost, partCost, tierCost } from "../src/economy/costs.js";
import {
  applyEdit,
  buyExpansion,
  buyTier,
  deliver,
  deliveryRemaining,
  earn,
  editProblem,
  newWorkshopState,
  spendable,
  workshopDef,
} from "../src/economy/workshop.js";
import type { WorkshopState } from "../src/economy/workshop.js";
import { MachineEditor } from "../src/edit/editor.js";
import type { Machine, PlacedPart } from "../src/types.js";

const garage = workshopDef("garage");
const p = (part: string, x: number, y: number): PlacedPart => ({ part, x, y, rot: 0 });
const withParts = (parts: PlacedPart[]): Machine => ({ version: 1, grid: { w: 16, h: 12 }, parts });

describe("cost formulas", () => {
  it("scales part cost by 1.15 per copy already placed, in whole coins", () => {
    const bin = partDef("bin");
    expect([0, 1, 2, 3, 10].map((n) => partCost(bin, n))).toEqual([10, 12, 13, 15, 40]);
    expect(grow(10, 1.15, 3)).toBeCloseTo(15.20875, 10);
  });

  it("prices tiers at base x 4^(t-1), where base is tierCostBase if the part has one", () => {
    expect([2, 3].map((t) => tierCost(partDef("ramp"), t as 2 | 3))).toEqual([20, 80]);
    expect([2, 3].map((t) => tierCost(partDef("bin"), t as 2 | 3))).toEqual([600, 2400]);
    expect([2, 3].map((t) => tierCost(partDef("bumper"), t as 2 | 3))).toEqual([480, 1920]);
    expect([2, 3].map((t) => tierCost(partDef("source"), t as 2 | 3))).toEqual([600, 2400]);
  });

  it("prices grid expansions at gridBase x 2.5^k, +2 columns each, up to the limit", () => {
    expect([0, 1, 2, 3, 4].map((k) => expansionCost(garage, k))).toEqual([300, 750, 1875, 4688, null]);
    expect(gridSize(garage, 3)).toEqual({ w: 22, h: 12 });
  });

  it("totals what a machine's parts cost, so edits charge or refund the difference", () => {
    const m = withParts([p("source", 1, 0), p("bin", 1, 5), p("bin", 2, 5), p("ramp", 3, 3)]);
    expect(machineCost(m)).toBe(0 + 10 + 12 + 5);
    expect(nextPartCost(m, "bin")).toBe(13);
  });
});

describe("workshop progress", () => {
  const fresh = (): WorkshopState => newWorkshopState(garage);

  it("opens with enough coins for a first machine", () => {
    const s = fresh();
    expect(s.coins).toBe(30);
    expect(s.machine.grid).toEqual({ w: 16, h: 12 });
    expect(machineCost(withParts([p("source", 1, 0), p("ramp", 1, 2), p("bin", 3, 4)]))).toBeLessThanOrEqual(s.coins);
  });

  it("charges for placing and refunds 100% for deleting", () => {
    let s = fresh();
    const built = withParts([p("source", 1, 0), p("bin", 1, 5), p("bin", 2, 5)]);
    s = applyEdit(s, built);
    expect(s.coins).toBe(30 - 22);
    s = applyEdit(s, withParts([p("source", 1, 0), p("bin", 2, 5)]));
    expect(s.coins).toBe(30 - 10);
    s = applyEdit(s, withParts([]));
    expect(s.coins).toBe(30);
  });

  it("refuses edits the player can't pay for", () => {
    const s = { ...fresh(), coins: 12.75 };
    expect(editProblem(s, withParts([p("bin", 0, 0)]))).toBeNull();
    expect(editProblem(s, withParts([p("bin", 0, 0), p("bin", 1, 0)]))).toBe("Needs 22 coins (you have 12)");
  });

  it("guards the editor: placing, undoing a delete and redoing a place all need coins", () => {
    let s: WorkshopState = { ...fresh(), coins: 10 };
    const editor = new MachineEditor(s.machine, (_prev, next) => editProblem(s, next));
    editor.subscribe(() => (s = applyEdit(s, editor.machine)));
    expect(editor.place(p("bin", 0, 0))).toBeNull();
    expect(s.coins).toBe(0);
    expect(editor.place(p("ramp", 4, 4))).toBe("Needs 5 coins (you have 0)");
    expect(editor.placeProblem(p("ramp", 4, 4))).toBe("Needs 5 coins (you have 0)");
    expect(editor.remove(0)).toBe(true);
    expect(s.coins).toBe(10);
    s = { ...s, coins: 3 }; // spent elsewhere (a tier)
    expect(editor.undo()).toBe(false);
    expect(editor.refused).toBe("Needs 10 coins (you have 3)");
    s = { ...s, coins: 10 };
    expect(editor.undo()).toBe(true);
    expect(s.coins).toBe(0);
    expect(editor.machine.parts).toHaveLength(1);
  });

  it("buys tiers up to tier 3", () => {
    let s = { ...fresh(), coins: 3500 };
    let tiers = {};
    for (const expected of [2900, 500]) {
      const r = buyTier(s, tiers, "bin");
      if (typeof r === "string") throw new Error(r);
      ({ state: s, tiers } = r);
      expect(s.coins).toBe(expected);
    }
    expect(tiers).toEqual({ bin: 3 });
    expect(buyTier(s, tiers, "bin")).toBe("Already at the top tier");
    expect(buyTier({ ...s, coins: 50 }, {}, "bumper")).toBe("Needs 480 coins (you have 50)");
  });

  it("expands the grid two columns at a time and keeps the machine", () => {
    let s: WorkshopState = { ...fresh(), coins: 400, machine: withParts([p("source", 1, 0)]) };
    const r = buyExpansion(garage, s);
    if (typeof r === "string") throw new Error(r);
    s = r;
    expect(s.coins).toBe(100);
    expect(s.machine.grid).toEqual({ w: 18, h: 12 });
    expect(s.machine.parts).toHaveLength(1);
    expect(buyExpansion(garage, { ...s, coins: 749 })).toBe("Needs 750 coins (you have 749)");
    expect(buyExpansion(garage, { ...s, expansions: 4 })).toBe("The Bench can't grow any further");
  });

  it("delivers whole coins toward the goal and completes the workshop", () => {
    let s = earn(fresh(), 10200.5, 7, 3600);
    expect(s).toMatchObject({ coins: 10230.5, earned: 10200.5, bestCombo: 7, runTicks: 3600 });
    s = deliver(garage, s, 400);
    expect(s).toMatchObject({ delivered: 400, completed: false });
    expect(deliveryRemaining(garage, s)).toBe(9600);
    s = deliver(garage, s);
    expect(s).toMatchObject({ delivered: 10000, completed: true, coins: 230.5 });
    expect(spendable(s)).toBe(230);
    expect(deliver(garage, s).coins).toBe(230.5);
  });
});
