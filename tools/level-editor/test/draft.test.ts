import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CHALLENGES, challengeMachine } from "@rube/core";
import { buildChallenge, challengeJson, draftFromChallenge, newDraft } from "../src/draft.js";

describe("level editor drafts", () => {
  it.each(CHALLENGES.map((c) => [c.id, c] as const))("%s round-trips through the editor to the committed file", (id, def) => {
    const text = readFileSync(fileURLToPath(new URL(`../../../data/challenges/${id}.json`, import.meta.url)), "utf8");
    const json = challengeJson(draftFromChallenge(def), challengeMachine(def, []));
    expect(json).toEqual(JSON.parse(text));
  });

  it("explains what's missing before a challenge can be saved", () => {
    const empty = { version: 1 as const, grid: { w: 12, h: 10 }, parts: [] };
    expect(buildChallenge({ ...newDraft(), id: "Bad Id" }, empty)).toMatch(/lowercase/);
    expect(buildChallenge(newDraft(), empty)).toBe("fixed must include exactly one Marble Source");
    const withSource = { ...empty, parts: [{ part: "source", x: 1, y: 0, rot: 0 as const }] };
    expect(buildChallenge({ ...newDraft(), targetType: "allBinsHit" }, withSource)).toBe("allBinsHit needs at least one fixed Bin");
    expect(buildChallenge({ ...newDraft(), tray: {} }, withSource)).toMatchObject({ json: { tray: {} } });
    const built = buildChallenge(newDraft(), withSource);
    expect(typeof built === "string" ? built : built.def.target).toEqual({ type: "coinsInWindow", coins: 20, windowTicks: 1800 });
  });
});
