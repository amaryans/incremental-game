// Proves the architecture and determinism lint rules actually fire.
// Each case lints a snippet as if it lived at the given path in the repo.
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint({ cwd: process.cwd() });

async function restrictedRules(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? [])
    .filter((m) => m.severity === 2)
    .map((m) => m.ruleId ?? "(fatal)");
}

const CORE_FILE = "packages/core/src/sim/world.ts";
const RAPIER_FILE = "packages/core/src/sim/physics/rapier/RapierBackend.ts";
const RENDER_FILE = "packages/render/src/renderer.ts";

describe("rule 1: core imports no rendering or platform code", () => {
  it.each([
    'import { Application } from "pixi.js";',
    'import { Sprite } from "@pixi/sprite";',
    'import React from "react";',
    'import { createRoot } from "react-dom/client";',
    'import { app } from "electron";',
    'import steam from "steamworks-ffi-node";',
    'import steam from "steamworks.js";',
    'import { draw } from "@rube/render";',
  ])("rejects %s in core", async (code) => {
    expect(await restrictedRules(CORE_FILE, `${code}\nexport {};`)).toContain("no-restricted-imports");
  });

  it("also applies inside the Rapier adapter folder", async () => {
    expect(await restrictedRules(RAPIER_FILE, 'import "pixi.js";')).toContain("no-restricted-imports");
  });

  it("allows pixi.js outside core", async () => {
    expect(await restrictedRules(RENDER_FILE, 'import "pixi.js";')).toEqual([]);
  });
});

describe("rule 2: only the Rapier adapter imports @dimforge", () => {
  const code = 'import "@dimforge/rapier2d-deterministic-compat";';

  it("rejects @dimforge in core outside the adapter", async () => {
    expect(await restrictedRules(CORE_FILE, code)).toContain("no-restricted-imports");
  });

  it("rejects @dimforge in other packages", async () => {
    expect(await restrictedRules(RENDER_FILE, code)).toContain("no-restricted-imports");
  });

  it("allows @dimforge in packages/core/src/sim/physics/rapier/", async () => {
    expect(await restrictedRules(RAPIER_FILE, code)).toEqual([]);
  });
});

describe("rule 3: determinism guard in core", () => {
  it.each([
    ["Math.random()", "no-restricted-properties"],
    ["Math.sin(1)", "no-restricted-properties"],
    ["Math.cos(1)", "no-restricted-properties"],
    ["Math.atan2(1, 2)", "no-restricted-properties"],
    ["Math.pow(2, 0.5)", "no-restricted-properties"],
    ["Date.now()", "no-restricted-properties"],
    ["performance.now()", "no-restricted-properties"],
    ["new Date()", "no-restricted-syntax"],
    ['Math["sin"](1)', "no-restricted-syntax"],
  ])("rejects %s in core", async (expr, rule) => {
    expect(await restrictedRules(CORE_FILE, `export const x = ${expr};`)).toContain(rule);
  });

  it("allows deterministic Math in core", async () => {
    expect(await restrictedRules(CORE_FILE, "export const x = Math.floor(Math.abs(-1.5));")).toEqual([]);
  });

  it("allows wall-clock time outside core", async () => {
    expect(await restrictedRules(RENDER_FILE, "export const t = performance.now();")).toEqual([]);
  });
});
