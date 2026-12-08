// @ts-check
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

/*
 * Architecture boundaries (see docs/SPEC.md, "Tech stack and architecture").
 *
 * Rule 1: packages/core must not import rendering or platform code
 *         (pixi.js, react, electron, any steamworks package, or our own
 *         render/ui/app packages).
 * Rule 2: only packages/core/src/sim/physics/rapier/ may import @dimforge/*.
 *
 * Rule 3 (determinism guard): packages/core/src may not use Math.random,
 *         wall-clock time (Date.now, new Date(), performance.now) or Math
 *         transcendental functions. Use the seeded PRNG in rng.ts, tick
 *         counts and precomputed lookup tables instead.
 *
 * Rules 1 and 2 are expressed with no-restricted-imports. In flat config a later block
 * replaces a rule's options rather than merging them, so each block below
 * lists the full set of restrictions for the files it matches.
 */

const RAPIER_DIR = "packages/core/src/sim/physics/rapier/**";

/** Rule 2: physics engine stays behind the PhysicsBackend adapter. */
const dimforgeRestriction = {
  group: ["@dimforge/*"],
  message:
    "Only packages/core/src/sim/physics/rapier/ may import @dimforge packages. Use the PhysicsBackend interface instead.",
};

/** Rule 1: core stays free of rendering and platform code. */
const coreRestrictions = [
  {
    group: ["pixi.js", "pixi.js/*", "@pixi/*"],
    message: "packages/core must not import PixiJS. The renderer reads Sim snapshots instead.",
  },
  {
    group: ["react", "react/*", "react-dom", "react-dom/*"],
    message: "packages/core must not import React. The UI sends commands into the core.",
  },
  {
    group: ["electron", "electron/*"],
    message: "packages/core must not import Electron. Platform code lives in packages/app-desktop.",
  },
  {
    group: ["*steamworks*"],
    message: "packages/core must not import Steam packages. Use a platform adapter outside core.",
  },
  {
    group: ["@rube/render", "@rube/render/*", "@rube/ui", "@rube/ui/*", "@rube/app-*"],
    message: "packages/core must not depend on render, ui or app packages.",
  },
];

/** Rule 3: things that break cross-platform determinism. */
const MATH_TRANSCENDENTAL = [
  "sin", "cos", "tan", "asin", "acos", "atan", "atan2",
  "sinh", "cosh", "tanh", "asinh", "acosh", "atanh",
  "exp", "expm1", "log", "log1p", "log2", "log10", "pow", "cbrt", "hypot",
];
const determinismProperties = [
  {
    object: "Math",
    property: "random",
    message: "Not deterministic. Use the seeded PRNG in packages/core/src/rng.ts.",
  },
  ...MATH_TRANSCENDENTAL.map((property) => ({
    object: "Math",
    property,
    message:
      "Transcendental Math functions can differ across platforms. Use exact 90-degree values or a lookup table from data.",
  })),
  {
    object: "Date",
    property: "now",
    message: "Wall-clock time is not deterministic. Count simulation ticks instead.",
  },
  {
    object: "performance",
    property: "now",
    message: "Wall-clock time is not deterministic. Count simulation ticks instead.",
  },
];

/** @param {object[]} patterns */
const restrict = (patterns) => ["error", { patterns }];

export default tseslint.config(
  {
    ignores: ["**/node_modules/**", "**/dist/**", "**/coverage/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  // Rule 2 for everything outside packages/core.
  {
    files: ["**/*.{ts,tsx,js,mjs,cjs}"],
    rules: { "no-restricted-imports": restrict([dimforgeRestriction]) },
  },
  // Rules 1 and 2 for packages/core, except the Rapier adapter folder.
  {
    files: ["packages/core/**/*.{ts,tsx,js,mjs,cjs}"],
    ignores: [RAPIER_DIR],
    rules: { "no-restricted-imports": restrict([dimforgeRestriction, ...coreRestrictions]) },
  },
  // Rule 3: determinism guard for all core source (tests may use the clock).
  {
    files: ["packages/core/src/**/*.{ts,tsx,js,mjs,cjs}"],
    rules: {
      "no-restricted-properties": ["error", ...determinismProperties],
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date'], CallExpression[callee.name='Date']",
          message: "Wall-clock time is not deterministic. Count simulation ticks instead.",
        },
        {
          selector: "MemberExpression[object.name='Math'][computed=true]",
          message: "Computed Math access bypasses the determinism guard. Call Math methods directly.",
        },
      ],
    },
  },
  // The Rapier adapter may import @dimforge, but is still part of core (rule 1).
  {
    files: [`${RAPIER_DIR}/*.{ts,tsx,js,mjs,cjs}`, RAPIER_DIR],
    rules: { "no-restricted-imports": restrict(coreRestrictions) },
  },
);
