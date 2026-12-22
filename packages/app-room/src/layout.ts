// Where everything stands in the room, in metres (+x right, +y up, +z toward
// the player's side; the machine frame hangs on the back wall facing +z).
// Meshes and collisions are both built from these numbers.

/** An axis-aligned solid the player and camera can't pass through. */
export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

export const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box => ({ x0, x1, y0, y1, z0, z1 });

/** Metres per grid cell. */
export const CELL = 0.45;
export const ROOM = box(-9.5, 9.5, 0, 8, -0.6, 12);

/** The frame's top-left corner; expansions grow it to the right. */
export const FRAME = { left: -5.4, bottom: 0.6, z: 0 } as const;
/** Depth of parts and marble track, in cells in front of the board. */
export const PART_DEPTH = 0.64;
export const MARBLE_Z = 0.34;

export const CATWALK = { x0: -7, x1: 5, y: 2.4, z0: 8.8, z1: 10.4, thick: 0.12 } as const;
export const STAIRS = { steps: 12, rise: 0.2, run: 0.3 } as const;
export const RAIL_HEIGHT = 0.95;

export const LEVER = { x: -6.3, z: 1 } as const;
export const BENCH = box(-9.2, -8.2, 0, 0.92, 3, 5.6);
export const HOPPER = box(6.5, 7.3, 0, 1.05, 2.6, 3.4);
export const CONTRAPTION = box(7.6, 9.4, 0, 6, 0.6, 5.4);
export const SPAWN = { x: -1.6, y: 0, z: 5.2 } as const;

export interface GridSize {
  w: number;
  h: number;
}

export const frameTop = (grid: GridSize): number => FRAME.bottom + grid.h * CELL;

export function stairBoxes(): Box[] {
  const { x1, z0, z1 } = CATWALK;
  return Array.from({ length: STAIRS.steps }, (_, i) => {
    const near = x1 + i * STAIRS.run;
    return box(near, near + STAIRS.run, 0, (STAIRS.steps - i) * STAIRS.rise, z0, z1);
  });
}

export function railBoxes(): Box[] {
  const { x0, x1, y, z0, z1 } = CATWALK;
  const t = 0.06;
  return [box(x0, x1, y, y + RAIL_HEIGHT, z0, z0 + t), box(x0, x1, y, y + RAIL_HEIGHT, z1 - t, z1), box(x0, x0 + t, y, y + RAIL_HEIGHT, z0, z1)];
}

export const catwalkPosts = (): Box[] =>
  [-6.8, -2.8, 1.2, 4.8].flatMap((x) => [CATWALK.z0 + 0.1, CATWALK.z1 - 0.1].map((z) => box(x - 0.07, x + 0.07, 0, CATWALK.y - CATWALK.thick, z - 0.07, z + 0.07)));

export function frameBox(grid: GridSize): Box {
  return box(FRAME.left - 0.25, FRAME.left + grid.w * CELL + 0.25, 0, frameTop(grid) + 0.25, -0.5, PART_DEPTH * CELL + 0.06);
}

/** Everything solid, for a machine frame of the given size. */
export function solids(grid: GridSize): Box[] {
  const c = CATWALK;
  return [
    frameBox(grid),
    BENCH,
    HOPPER,
    CONTRAPTION,
    box(LEVER.x - 0.2, LEVER.x + 0.2, 0, 0.9, LEVER.z - 0.2, LEVER.z + 0.2),
    box(c.x0, c.x1, c.y - c.thick, c.y, c.z0, c.z1),
    ...stairBoxes(),
    ...railBoxes(),
    ...catwalkPosts(),
  ];
}

export type StationId = "lever" | "bench" | "hopper";
export const STATIONS: readonly { id: StationId; x: number; z: number; reach: number }[] = [
  { id: "lever", x: LEVER.x, z: LEVER.z, reach: 1.7 },
  { id: "bench", x: BENCH.x1, z: (BENCH.z0 + BENCH.z1) / 2, reach: 1.9 },
  { id: "hopper", x: HOPPER.x0, z: (HOPPER.z0 + HOPPER.z1) / 2, reach: 1.6 },
];

/** The station the player can use from where they stand, or null. */
export function stationNear(p: { x: number; y: number; z: number }): StationId | null {
  if (p.y > 1) return null; // up on the catwalk
  let best: StationId | null = null;
  let bestD = Infinity;
  for (const s of STATIONS) {
    const d = Math.hypot(p.x - s.x, p.z - s.z);
    if (d < s.reach && d < bestD) {
      best = s.id;
      bestD = d;
    }
  }
  return best;
}
