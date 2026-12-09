import { describe, expect, it } from "vitest";
import { interpolateMarbles } from "../src/interpolate.js";
import { fitGrid, screenToGrid } from "../src/layout.js";
import { layerAngle, layersFor, manifestSources, parseManifest } from "../src/manifest.js";
import manifestJson from "../../../assets/manifest.json" with { type: "json" };

const m = (id: number, x: number, y: number) => ({ id, x, y, angle: 0, vx: 0, vy: 0 });

describe("interpolateMarbles", () => {
  it("blends marbles present in both ticks and draws new ones where they are", () => {
    const prev = [m(1, 0, 0), m(2, 4, 4), m(3, 9, 9)];
    const curr = [m(1, 2, 2), m(3, 9, 10), m(4, 1, 1)];
    expect(interpolateMarbles(prev, curr, 0.5)).toEqual([
      { id: 1, x: 1, y: 1, angle: 0 },
      { id: 3, x: 9, y: 9.5, angle: 0 },
      { id: 4, x: 1, y: 1, angle: 0 },
    ]);
  });

  it("returns the previous tick at alpha 0 and the current at alpha 1", () => {
    const prev = [m(1, 0, 0)];
    const curr = [m(1, 3, 6)];
    expect(interpolateMarbles(prev, curr, 0)[0]).toMatchObject({ x: 0, y: 0 });
    expect(interpolateMarbles(prev, curr, 1)[0]).toMatchObject({ x: 3, y: 6 });
  });
});

describe("fitGrid", () => {
  it("fits a 16x12 grid between the tray and the HUD and maps clicks back to cells", () => {
    const insets = { left: 200, top: 60, right: 0, bottom: 70 };
    const layout = fitGrid(1280, 800, { w: 16, h: 12 }, insets);
    expect(layout.cell * 16).toBeLessThanOrEqual(1280 - 200 - 32);
    expect(layout.cell * 12).toBeLessThanOrEqual(800 - 130 - 32);
    const c = screenToGrid(layout, layout.originX + layout.cell * 3.5, layout.originY + layout.cell * 2.25);
    expect(c.x).toBeCloseTo(3.5);
    expect(c.y).toBeCloseTo(2.25);
  });
});

describe("manifest", () => {
  const manifest = parseManifest({
    version: 1,
    cellPx: 128,
    parts: {
      gear: {
        "1": {
          layers: [
            { src: "g/top.png", z: 2, motion: { kind: "spin", turnsPerSecond: 1 } },
            { src: "g/base.png", z: 0 },
          ],
        },
        "3": { layers: [{ src: "g/t3.png" }] },
      },
    },
  });

  it("fills defaults and sorts layers by draw order", () => {
    expect(layersFor(manifest, "gear", 1)?.map((l) => l.src)).toEqual(["g/base.png", "g/top.png"]);
    expect(layersFor(manifest, "gear", 1)?.[0]).toMatchObject({ anchor: { x: 0, y: 0 }, at: { x: 0, y: 0 } });
  });

  it("falls back to a lower tier, then to flat shapes", () => {
    expect(layersFor(manifest, "gear", 2)?.map((l) => l.src)).toEqual(["g/base.png", "g/top.png"]);
    expect(layersFor(manifest, "gear", 3)?.map((l) => l.src)).toEqual(["g/t3.png"]);
    expect(layersFor(manifest, "bin", 1)).toBeNull();
  });

  it("lists every image once", () => {
    expect(manifestSources(manifest)).toEqual(["g/base.png", "g/t3.png", "g/top.png"]);
  });

  it("rejects malformed entries with a path", () => {
    expect(() => parseManifest({ version: 1, cellPx: 128, parts: { x: { "4": { layers: [{ src: "a" }] } } } })).toThrow(/parts\.x\.4/);
    expect(() => parseManifest({ version: 1, cellPx: 128, parts: { x: { "1": { layers: [{ src: "a", motion: { kind: "wobble" } }] } } } })).toThrow(/motion\.kind/);
    expect(() => parseManifest({ version: 2, cellPx: 128, parts: {} })).toThrow(/version/);
  });

  it("spins and swings layers in code", () => {
    expect(layerAngle({ kind: "spin", turnsPerSecond: 0.5 }, 1)).toBeCloseTo(Math.PI);
    expect(layerAngle({ kind: "swing", amplitudeDeg: 30, periodSeconds: 2 }, 0.5)).toBeCloseTo(Math.PI / 6);
    expect(layerAngle(undefined, 3)).toBe(0);
  });

  it("the shipped assets/manifest.json is valid", () => {
    expect(() => parseManifest(manifestJson)).not.toThrow();
  });
});
