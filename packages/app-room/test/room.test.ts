// The test room's logic, without a browser: the player's body, aiming, and the
// 3D view driven by the real GameController and Sim.
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { RUN_SEED, RapierBackend, newSave, runMachine } from "@rube/core";
import type { Machine, PlacedPart } from "@rube/core";
import { GameController } from "@rube/ui";
import { aimAtGrid, centreTool, clearDistance, gridToRoom } from "../src/aim.js";
import { BENCH, CATWALK, CONTRAPTION, HOPPER, LEVER, ROOM, SPAWN, box, frameBox, solids, stationNear } from "../src/layout.js";
import { MachineView } from "../src/machine-view.js";
import { Player, RADIUS, viewDir } from "../src/player.js";
import type { MoveInput } from "../src/player.js";

const GRID = { w: 16, h: 12 };
const WIDEST = { w: 24, h: 12 };
const input = (p: Partial<MoveInput> = {}): MoveInput => ({ forward: 0, right: 0, run: false, jump: false, ...p });
const walk = (p: Player, seconds: number, i: MoveInput, yaw = 0) => {
  for (let t = 0; t < seconds * 60; t++) p.update(1 / 60, i, yaw);
};

describe("player", () => {
  it("walks forward toward the machine and stops at it", () => {
    const p = new Player(SPAWN, solids(GRID), ROOM);
    walk(p, 0.5, input({ forward: 1 }));
    expect(p.pos.z).toBeLessThan(SPAWN.z - 1);
    expect(p.pos.x).toBeCloseTo(SPAWN.x);
    walk(p, 4, input({ forward: 1, run: true }));
    expect(p.pos.z).toBeGreaterThanOrEqual(frameBox(GRID).z1 + RADIUS);
    expect(p.pos.y).toBeCloseTo(0);
  });

  it("strafes right with D when facing the machine", () => {
    const p = new Player(SPAWN, [], ROOM);
    walk(p, 0.5, input({ right: 1 }));
    expect(p.pos.x).toBeGreaterThan(SPAWN.x + 1);
  });

  it("jumps and lands", () => {
    const p = new Player(SPAWN, solids(GRID), ROOM);
    p.update(1 / 60, input({ jump: true }), 0);
    walk(p, 0.2, input());
    expect(p.pos.y).toBeGreaterThan(0.4);
    walk(p, 1, input());
    expect(p.pos.y).toBeCloseTo(0);
    expect(p.onGround).toBe(true);
  });

  it("climbs the stairs to the catwalk, stays behind the rail, and walks back down", () => {
    const p = new Player({ x: 9.1, y: 0, z: 9.6 }, solids(GRID), ROOM);
    walk(p, 3, input({ forward: 1 }), Math.PI / 2); // face -x
    expect(p.pos.y).toBeCloseTo(CATWALK.y, 2);
    walk(p, 2, input({ forward: 1, run: true }), 0); // into the front rail
    expect(p.pos.y).toBeCloseTo(CATWALK.y, 2);
    expect(p.pos.z).toBeGreaterThan(CATWALK.z0);
    let airborne = 0;
    for (let t = 0; t < 240; t++) {
      p.update(1 / 60, input({ forward: 1 }), -Math.PI / 2);
      if (!p.onGround) airborne++;
    }
    expect(p.pos.y).toBeCloseTo(0, 2);
    expect(airborne).toBe(0);
  });

  it("never ends up inside a solid, whatever it does", () => {
    const all = solids(WIDEST);
    const p = new Player(SPAWN, all, ROOM);
    let seed = 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 600; k++) {
      const i = input({ forward: Math.round(rnd() * 2 - 1), right: Math.round(rnd() * 2 - 1), run: rnd() > 0.4, jump: rnd() > 0.6 });
      const yaw = rnd() * 6.3;
      for (let t = 0; t < 30; t++) p.update(1 / 30, i, yaw);
      for (const b of all) {
        const inside = p.pos.x + RADIUS > b.x0 && p.pos.x - RADIUS < b.x1 && p.pos.z + RADIUS > b.z0 && p.pos.z - RADIUS < b.z1 && p.pos.y + 1.7 > b.y0 && p.pos.y < b.y1;
        expect(inside, `step ${k} at ${JSON.stringify(p.pos)} in ${JSON.stringify(b)}`).toBe(false);
      }
    }
  });
});

describe("room layout", () => {
  it("keeps the widest frame clear of the hopper, the lever and the contraption", () => {
    const f = frameBox(WIDEST);
    expect(f.x1).toBeLessThan(HOPPER.x0);
    expect(f.x1).toBeLessThan(CONTRAPTION.x0);
    expect(f.x0).toBeGreaterThan(LEVER.x + 0.2);
    expect(BENCH.x1).toBeLessThan(LEVER.x - 1);
  });

  it("offers a station only within reach", () => {
    expect(stationNear({ x: LEVER.x + 0.8, y: 0, z: LEVER.z + 0.8 })).toBe("lever");
    expect(stationNear({ x: BENCH.x1 + 0.4, y: 0, z: 4.3 })).toBe("bench");
    expect(stationNear({ x: HOPPER.x0 - 0.5, y: 0, z: 3 })).toBe("hopper");
    expect(stationNear(SPAWN)).toBeNull();
  });
});

describe("aiming", () => {
  it("finds the grid point it looks at", () => {
    const from = { x: 1, y: 2, z: 5 };
    const to = gridToRoom(GRID, 3.5, 7.25);
    const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const len = Math.hypot(d.x, d.y, d.z);
    const hit = aimAtGrid(GRID, from, { x: d.x / len, y: d.y / len, z: d.z / len });
    expect(hit?.x).toBeCloseTo(3.5);
    expect(hit?.y).toBeCloseTo(7.25);
    expect(aimAtGrid(GRID, from, viewDir(Math.PI, 0))).toBeNull(); // looking away
    expect(aimAtGrid(GRID, from, viewDir(0, 1.3))).toBeNull(); // over the top
  });

  it("centres a wide part on the crosshair and keeps it inside the frame", () => {
    const domino = { part: "domino", rot: 0 as const, config: { flip: 0 } }; // 5x1
    expect(centreTool(domino, { x: 8.5, y: 3.5 }, GRID)).toEqual({ x: 6.5, y: 3.5 });
    expect(centreTool(domino, { x: 15.9, y: 0.2 }, GRID)).toEqual({ x: 11.5, y: 0.5 });
    expect(centreTool(domino, { x: 0.1, y: 11.9 }, GRID)).toEqual({ x: 0.5, y: 11.5 });
  });

  it("pulls the camera in front of walls and solids", () => {
    const from = { x: 0, y: 1, z: 5 };
    expect(clearDistance(from, { x: 0, y: 0, z: 1 }, 3, [], ROOM)).toBeCloseTo(3);
    expect(clearDistance(from, { x: 0, y: 0, z: 1 }, 30, [], ROOM)).toBeCloseTo(ROOM.z1 - 5);
    expect(clearDistance(from, { x: 0, y: 0, z: 1 }, 30, [box(-1, 1, 0, 2, 7, 8)], ROOM)).toBeCloseTo(2);
    expect(clearDistance(from, { x: 0, y: 0, z: 1 }, 30, [box(2, 3, 0, 2, 7, 8)], ROOM)).toBeCloseTo(ROOM.z1 - 5);
  });
});

describe("machine view", () => {
  const parts: PlacedPart[] = [
    { part: "source", x: 3, y: 0, rot: 0 },
    { part: "bumper", x: 3, y: 3, rot: 0 },
    { part: "seesaw", x: 0, y: 5, rot: 0, config: { flip: 0 } },
    { part: "funnel", x: 4, y: 5, rot: 0 },
    { part: "splitter", x: 5, y: 8, rot: 0, config: { pattern: 0, flip: 0 } },
    { part: "domino", x: 6, y: 9, rot: 0, config: { flip: 0 } },
    { part: "ramp", x: 1, y: 9, rot: 0, config: { length: 3, flip: 0 } },
    { part: "bin", x: 4, y: 11, rot: 0 },
  ];
  const machine: Machine = { version: 1, grid: GRID, parts };

  it("draws every Garage part and gives the exact result the game gives", async () => {
    const save = newSave();
    const ws = save.workshops["garage"];
    if (!ws) throw new Error("no garage");
    ws.coins = 5000;
    let paid = 0;
    const view = new MachineView({ payout: (_at, amount) => (paid += amount) });
    const game = new GameController({ save, makeBackend: () => new RapierBackend() });
    game.attach(view);
    for (const p of parts) expect(game.editor.place(p)).toBeNull();
    expect(view.partCount).toBe(parts.length);
    await game.toggleRun();
    for (let t = 0; t < 900; t++) game.frame(1 / 60);
    const direct = await runMachine(machine, RUN_SEED, game.state.tick, () => new RapierBackend());
    expect(game.state.tick).toBeGreaterThan(850);
    expect(direct.coins).toBeGreaterThan(0);
    expect(game.state.runCoins).toBe(direct.coins);
    expect(paid).toBeCloseTo(direct.coins);
    expect(view.marbles.count).toBe(game.state.marbles);
    expect(view.marble(-1)?.at.z).toBeGreaterThan(0);
  });

  it("stands colliders the right way up: a ramp's high end is higher in the room", () => {
    const view = new MachineView();
    view.setMachine({ version: 1, grid: GRID, parts: [{ part: "ramp", x: 2, y: 4, rot: 0, config: { length: 4, flip: 0 } }] });
    view.root.updateMatrixWorld(true);
    const box3 = new THREE.Box3().setFromObject(view.root.children[0] as THREE.Object3D);
    const top = gridToRoom(GRID, 2, 4);
    const bottom = gridToRoom(GRID, 6, 5);
    expect(box3.max.y).toBeLessThanOrEqual(top.y + 1e-6);
    expect(box3.min.y).toBeGreaterThanOrEqual(bottom.y - 1e-6);
    expect(box3.min.x).toBeCloseTo(top.x);
    const ray = (x: number) => {
      const from = gridToRoom(GRID, x, 3);
      const hit = new THREE.Raycaster(new THREE.Vector3(from.x, from.y, from.z), new THREE.Vector3(0, -1, 0)).intersectObject(view.root, true)[0];
      return hit?.point.y ?? NaN;
    };
    expect(ray(2.3)).toBeGreaterThan(ray(5.7));
  });
});
