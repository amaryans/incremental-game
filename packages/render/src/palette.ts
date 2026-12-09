// The spec's palette (docs/SPEC.md, "Palette"). Flat placeholder art uses only these.
export const PALETTE = {
  brass: 0xb08d57,
  copper: 0xb87333,
  soot: 0x2b2622,
  parchment: 0xe8dcc2,
  verdigris: 0x4f8a7b,
  gold: 0xf2c14e,
  signalRed: 0xc0392b,
} as const;

/** Slightly lighter and darker soot for the workshop backdrop and bin interiors. */
export const SOOT_LIGHT = 0x3a332d;
export const SOOT_DARK = 0x1f1b18;
/** Marble steel. Not a palette role, but needed to read marbles against brass. */
export const STEEL = 0xc9ccd1;
