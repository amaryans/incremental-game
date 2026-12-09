import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { formatChallengeJson, formatSolutions } from "../src/format.js";

const dir = fileURLToPath(new URL("../../../data/challenges/", import.meta.url));
const solutionsFile = fileURLToPath(new URL("../../../packages/core/test/challenges/solutions.json", import.meta.url));

describe("challenge JSON formatting", () => {
  it.each(readdirSync(dir).filter((f) => f.endsWith(".json")))("%s is exactly what the editor writes", (f) => {
    const text = readFileSync(dir + f, "utf8");
    expect(formatChallengeJson(JSON.parse(text) as Record<string, unknown>)).toBe(text);
  });

  it("writes reference solutions the same way they are committed", () => {
    const text = readFileSync(solutionsFile, "utf8");
    const j = JSON.parse(text) as { description: string; solutions: Record<string, unknown[]> };
    expect(formatSolutions(j.description, j.solutions)).toBe(text);
  });
});

describe("the dev server's save endpoint", () => {
  it("writes the challenge and its solution, and says when the catalog needs it", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync: write, readFileSync: read, cpSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { saveChallenge } = await import("../src/vite-plugin.js");
    const root = mkdtempSync(`${tmpdir()}/rube-editor-`) + "/";
    mkdirSync(`${root}data/challenges`, { recursive: true });
    mkdirSync(`${root}packages/core/test/challenges`, { recursive: true });
    mkdirSync(`${root}packages/core/src/challenge`, { recursive: true });
    cpSync(solutionsFile, `${root}packages/core/test/challenges/solutions.json`);
    write(`${root}packages/core/src/challenge/catalog.ts`, 'import a from "../../../../data/challenges/garage-01.json";');
    const text = formatChallengeJson({ id: "garage-09", workshop: 1, title: "New" });
    const r = saveChallenge({ id: "garage-09", text, solution: [{ part: "ramp", x: 1, y: 2, rot: 0 }] }, root);
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/import it in packages\/core\/src\/challenge\/catalog.ts/);
    expect(read(`${root}data/challenges/garage-09.json`, "utf8")).toBe(text);
    const sols = JSON.parse(read(`${root}packages/core/test/challenges/solutions.json`, "utf8")) as { solutions: Record<string, unknown> };
    expect(sols.solutions["garage-09"]).toEqual([{ part: "ramp", x: 1, y: 2, rot: 0 }]);
    expect(saveChallenge({ id: "../evil", text }, root)).toEqual({ ok: false, message: "Bad challenge id" });
    expect(saveChallenge({ id: "garage-10", text }, root).ok).toBe(false);
  });
});
