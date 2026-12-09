// Machine codes (docs/SPEC.md, "Sharing"): "RUBE1:" + base64url(deflate(JSON)).
// The JSON is a compact form of the machine plus the tiers it ran with, so a
// pasted code replays to the same RunResult:
//   { "g": [w, h], "p": [[part, x, y, rot, config?], ...], "t": { part: tier } }
// The version prefix lets the format change later without breaking old codes.
import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";
import { validateMachine } from "../sim/sim.js";
import type { Machine, PlacedPart, Rot, Tier } from "../types.js";
import type { Tiers } from "../economy/workshop.js";

export const CODE_PREFIX = "RUBE1:";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function toBase64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    const n = (a << 16) | (b << 8) | c;
    const chars = i + 2 < bytes.length ? 4 : i + 1 < bytes.length ? 3 : 2;
    for (let k = 0; k < chars; k++) out += ALPHABET[(n >> (18 - 6 * k)) & 63];
  }
  return out;
}

export function fromBase64Url(text: string): Uint8Array {
  const clean = text.replace(/=+$/, "");
  if (!/^[A-Za-z0-9_-]*$/.test(clean) || clean.length % 4 === 1) throw new Error("Not a machine code (bad characters)");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    let n = 0;
    const chunk = clean.slice(i, i + 4);
    for (let k = 0; k < 4; k++) n = (n << 6) | (k < chunk.length ? ALPHABET.indexOf(chunk[k] ?? "A") : 0);
    for (let k = 0; k < chunk.length - 1; k++) out[o++] = (n >> (16 - 8 * k)) & 255;
  }
  return out;
}

export interface DecodedMachine {
  machine: Machine;
  tiers: Tiers;
}

type CompactPart = [string, number, number, number, Record<string, number | string>?];

/** Encodes a machine (and the tiers it runs with) as a short shareable code. */
export function encodeMachine(machine: Machine, tiers: Tiers = {}): string {
  const p: CompactPart[] = machine.parts.map((q) => (q.config && Object.keys(q.config).length ? [q.part, q.x, q.y, q.rot, q.config] : [q.part, q.x, q.y, q.rot]));
  const t: Tiers = {};
  for (const id of [...new Set(machine.parts.map((q) => q.part))].sort()) {
    const tier = tiers[id];
    if (tier && tier !== 1) t[id] = tier;
  }
  const json = JSON.stringify(Object.keys(t).length ? { g: [machine.grid.w, machine.grid.h], p, t } : { g: [machine.grid.w, machine.grid.h], p });
  return CODE_PREFIX + toBase64Url(deflateSync(strToU8(json), { level: 9 }));
}

/** Decodes and validates a machine code. Throws a readable error for anything else. */
export function decodeMachine(code: string): DecodedMachine {
  const text = code.trim();
  if (!text.startsWith(CODE_PREFIX)) {
    if (/^RUBE\d+:/.test(text)) throw new Error("This machine code is from a newer version of Rube");
    throw new Error(`Not a machine code (it should start with ${CODE_PREFIX})`);
  }
  let json: unknown;
  try {
    json = JSON.parse(strFromU8(inflateSync(fromBase64Url(text.slice(CODE_PREFIX.length)))));
  } catch {
    throw new Error("This machine code is damaged (was it cut short when copying?)");
  }
  const j = json as { g?: unknown; p?: unknown; t?: unknown };
  if (!Array.isArray(j.g) || j.g.length !== 2 || !Array.isArray(j.p)) throw new Error("This machine code is damaged");
  const [w, h] = j.g as [number, number];
  const parts: PlacedPart[] = (j.p as unknown[]).map((raw) => {
    if (!Array.isArray(raw) || raw.length < 4) throw new Error("This machine code is damaged");
    const [part, x, y, rot, config] = raw as CompactPart;
    const placed: PlacedPart = { part: String(part), x: Number(x), y: Number(y), rot: Number(rot) as Rot };
    if (config && typeof config === "object") placed.config = config;
    return placed;
  });
  const machine: Machine = { version: 1, grid: { w: Number(w), h: Number(h) }, parts };
  validateMachine(machine);
  const tiers: Tiers = {};
  if (j.t && typeof j.t === "object") {
    for (const [k, v] of Object.entries(j.t)) if (v === 1 || v === 2 || v === 3) tiers[k] = v as Tier;
  }
  return { machine, tiers };
}
