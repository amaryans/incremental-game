import { describe, expect, it } from "vitest";
import { MachineEditor, partAt, partBounds, placementProblem } from "../src/edit/editor.js";
import { partShapes } from "../src/parts/describe.js";
import { validateMachine } from "../src/sim/sim.js";
import type { Machine, PlacedPart } from "../src/types.js";

const empty = (w = 16, h = 12): Machine => ({ version: 1, grid: { w, h }, parts: [] });
const source = (x: number, y: number): PlacedPart => ({ part: "source", x, y, rot: 0 });
const bin = (x: number, y: number): PlacedPart => ({ part: "bin", x, y, rot: 0 });
const ramp = (x: number, y: number, length = 2, rot: 0 | 1 | 2 | 3 = 0): PlacedPart => ({
  part: "ramp",
  x,
  y,
  rot,
  config: { length, flip: 0 },
});

describe("partBounds", () => {
  it("uses the rotated footprint", () => {
    expect(partBounds(ramp(3, 4, 3))).toEqual({ x: 3, y: 4, w: 3, h: 1 });
    expect(partBounds(ramp(3, 4, 3, 1))).toEqual({ x: 3, y: 4, w: 1, h: 3 });
    expect(partBounds(bin(0, 0))).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
});

describe("placementProblem", () => {
  const m: Machine = { ...empty(), parts: [source(2, 0), ramp(2, 2, 3)] };

  it("accepts a free, in-grid spot", () => {
    expect(placementProblem(m, bin(5, 5))).toBeNull();
  });

  it.each([
    ["outside the grid", bin(16, 0), /outside/],
    ["overlapping", bin(3, 2), /overlaps/i],
    ["a second source", source(8, 0), /one Marble Source/],
    ["a bad config", ramp(0, 6, 9), /length/],
    ["an unknown part", { part: "teapot", x: 0, y: 0, rot: 0 } as PlacedPart, /Unknown/],
  ])("rejects %s", (_label, p, msg) => {
    expect(placementProblem(m, p)).toMatch(msg);
  });

  it("ignores the part being moved", () => {
    expect(placementProblem(m, ramp(3, 2, 3), 1)).toBeNull();
    expect(placementProblem(m, source(9, 0), 0)).toBeNull();
  });
});

describe("partAt", () => {
  it("finds the part covering a cell", () => {
    const m: Machine = { ...empty(), parts: [source(2, 0), ramp(2, 2, 3)] };
    expect(partAt(m, 4, 2)).toBe(1);
    expect(partAt(m, 2, 0)).toBe(0);
    expect(partAt(m, 5, 2)).toBe(-1);
    expect(partAt(m, 4.5, 2.9)).toBe(1);
  });
});

describe("MachineEditor", () => {
  it("places, moves, replaces and removes parts, all undoable", () => {
    const ed = new MachineEditor(empty());
    expect(ed.place(source(2, 0))).toBeNull();
    expect(ed.place(ramp(1, 2))).toBeNull();
    expect(ed.place(bin(3, 3))).toBeNull();
    expect(ed.move(2, 4, 4)).toBeNull();
    expect(ed.replace(1, { ...ramp(1, 2), config: { length: 2, flip: 1 } })).toBeNull();
    expect(ed.remove(0)).toBe(true);
    expect(ed.machine.parts).toEqual([{ ...ramp(1, 2), config: { length: 2, flip: 1 } }, bin(4, 4)]);

    expect(ed.undo()).toBe(true); // remove
    expect(ed.machine.parts).toHaveLength(3);
    expect(ed.undo()).toBe(true); // replace
    expect(ed.machine.parts[1]).toEqual(ramp(1, 2));
    expect(ed.undo()).toBe(true); // move
    expect(ed.machine.parts[2]).toEqual(bin(3, 3));
    expect(ed.redo()).toBe(true);
    expect(ed.machine.parts[2]).toEqual(bin(4, 4));

    // A new edit clears the redo stack.
    expect(ed.place(bin(8, 8))).toBeNull();
    expect(ed.canRedo).toBe(false);
    expect(ed.redo()).toBe(false);
  });

  it("refuses invalid edits without touching history", () => {
    const ed = new MachineEditor(empty());
    ed.place(source(2, 0));
    expect(ed.place(bin(2, 0))).toMatch(/overlaps/i);
    expect(ed.move(0, 20, 0)).toMatch(/outside/);
    expect(ed.machine.parts).toEqual([source(2, 0)]);
    expect(ed.undo()).toBe(true);
    expect(ed.canUndo).toBe(false);
    expect(ed.undo()).toBe(false);
  });

  it("does not record a move to the same cell", () => {
    const ed = new MachineEditor(empty());
    ed.place(bin(1, 1));
    expect(ed.move(0, 1, 1)).toBeNull();
    ed.undo();
    expect(ed.machine.parts).toEqual([]);
  });

  it("never mutates machines it handed out", () => {
    const ed = new MachineEditor(empty());
    ed.place(bin(1, 1));
    const before = ed.machine;
    const copy = structuredClone(before);
    ed.move(0, 2, 2);
    ed.remove(0);
    expect(before).toEqual(copy);
  });

  it("notifies listeners on every change", () => {
    const ed = new MachineEditor(empty());
    let calls = 0;
    const off = ed.subscribe(() => calls++);
    ed.place(bin(1, 1));
    ed.undo();
    ed.redo();
    ed.place(bin(1, 1)); // invalid: no change, no call
    off();
    ed.remove(0);
    expect(calls).toBe(3);
  });

  it("only produces machines the Sim accepts", () => {
    const ed = new MachineEditor(empty());
    ed.place(source(2, 0));
    ed.place(ramp(1, 2, 4));
    ed.place(ramp(6, 3, 2, 1));
    ed.place(bin(5, 8));
    expect(() => validateMachine(ed.machine)).not.toThrow();
  });
});

describe("partShapes", () => {
  it("returns the same collider geometry the Sim builds, in footprint cells", () => {
    const shapes = partShapes(bin(4, 4));
    expect(shapes).toHaveLength(4);
    expect(shapes.filter((s) => s.sensor)).toHaveLength(1);
    expect(partShapes(source(0, 0))).toEqual([]);
    const [slab] = partShapes(ramp(0, 0, 2));
    expect(slab?.shape).toEqual({
      kind: "polygon",
      points: [
        { x: 0, y: 0.2 },
        { x: 2, y: 0.8 },
        { x: 2, y: 0.8 + 0.15 },
        { x: 0, y: 0.2 + 0.15 },
      ],
    });
  });
});
