// The level editor's form: everything about a challenge except its fixed
// layout, which is the sandbox machine. Pure functions, tested headless.
import { parseChallengeDef } from "@rube/core";
import type { ChallengeDef, Machine, PartId, PlacedPart } from "@rube/core";

export type TargetType = ChallengeDef["target"]["type"];

export interface EditorDraft {
  id: string;
  title: string;
  note: string;
  workshop: ChallengeDef["workshop"];
  targetType: TargetType;
  coins: number;
  combo: number;
  windowSeconds: number;
  /** Copies of each part in the tray (0 = not offered). */
  tray: Record<PartId, number>;
  partsCostMax: number;
  footprintMax: number;
  blueprints: [number, number, number];
}

/** Parts a challenge tray may offer (everything but the Source). */
export const TRAY_PARTS: readonly PartId[] = ["ramp", "bin", "funnel", "bumper", "splitter", "domino", "seesaw"];

export function newDraft(): EditorDraft {
  return {
    id: "garage-09",
    title: "Untitled",
    note: "",
    workshop: 1,
    targetType: "coinsInWindow",
    coins: 20,
    combo: 3,
    windowSeconds: 30,
    tray: { ramp: 3 },
    partsCostMax: 20,
    footprintMax: 20,
    blueprints: [1, 1, 1],
  };
}

export function draftFromChallenge(def: ChallengeDef): EditorDraft {
  const t = def.target;
  return {
    id: def.id,
    title: def.title,
    note: def.note ?? "",
    workshop: def.workshop,
    targetType: t.type,
    coins: t.type === "coinsInWindow" ? t.coins : 20,
    combo: t.type === "comboAtLeast" ? t.combo : 3,
    windowSeconds: t.windowTicks / 60,
    tray: { ...def.tray },
    partsCostMax: def.stars.partsCostMax,
    footprintMax: def.stars.footprintMax,
    blueprints: [...def.rewards.blueprints],
  };
}

/** The challenge file's JSON object (key order as committed), fixed parts from the sandbox machine. */
export function challengeJson(draft: EditorDraft, machine: Machine): Record<string, unknown> {
  const windowTicks = Math.round(draft.windowSeconds * 60);
  const target =
    draft.targetType === "coinsInWindow"
      ? { type: "coinsInWindow", coins: draft.coins, windowTicks }
      : draft.targetType === "comboAtLeast"
        ? { type: "comboAtLeast", combo: draft.combo, windowTicks }
        : { type: "allBinsHit", windowTicks };
  const tray: Record<PartId, number> = {};
  for (const id of TRAY_PARTS) {
    const n = draft.tray[id] ?? 0;
    if (n > 0) tray[id] = n;
  }
  const fixed = [...machine.parts].sort((a, b) => a.y - b.y || a.x - b.x).map(cleanPart);
  const out: Record<string, unknown> = { id: draft.id, workshop: draft.workshop, title: draft.title };
  if (draft.note.trim()) out["note"] = draft.note.trim();
  Object.assign(out, {
    grid: { w: machine.grid.w, h: machine.grid.h },
    fixed,
    tray,
    target,
    stars: { partsCostMax: draft.partsCostMax, footprintMax: draft.footprintMax },
    rewards: { blueprints: [...draft.blueprints] },
  });
  return out;
}

/** A placed part with keys in the committed order (part, x, y, rot, config). */
function cleanPart(p: PlacedPart): PlacedPart {
  const out: PlacedPart = { part: p.part, x: p.x, y: p.y, rot: p.rot };
  if (p.config && Object.keys(p.config).length) out.config = { ...p.config };
  return out;
}

/** Builds and validates the challenge; returns it or the reason it's not valid yet. */
export function buildChallenge(draft: EditorDraft, machine: Machine): { def: ChallengeDef; json: Record<string, unknown> } | string {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(draft.id)) return "The id must be lowercase words and digits joined by dashes, like garage-09";
  const json = challengeJson(draft, machine);
  try {
    return { def: parseChallengeDef(json), json };
  } catch (e) {
    return (e instanceof Error ? e.message : String(e)).replace(/^data\/challenges\/[^:]+: /, "");
  }
}
