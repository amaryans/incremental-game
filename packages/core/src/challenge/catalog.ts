// Challenge definitions loaded from data/challenges/*.json, in play order.
// Adding a challenge: write its JSON (the dev level editor saves one), import
// it here, and add its reference solution to test/challenges/solutions.json.
import garage01Json from "../../../../data/challenges/garage-01.json" with { type: "json" };
import garage02Json from "../../../../data/challenges/garage-02.json" with { type: "json" };
import garage03Json from "../../../../data/challenges/garage-03.json" with { type: "json" };
import garage04Json from "../../../../data/challenges/garage-04.json" with { type: "json" };
import garage05Json from "../../../../data/challenges/garage-05.json" with { type: "json" };
import garage06Json from "../../../../data/challenges/garage-06.json" with { type: "json" };
import garage07Json from "../../../../data/challenges/garage-07.json" with { type: "json" };
import garage08Json from "../../../../data/challenges/garage-08.json" with { type: "json" };
import { parseChallengeDef } from "./challenge.js";
import type { ChallengeDef } from "./challenge.js";

export const CHALLENGES: readonly ChallengeDef[] = [garage01Json, garage02Json, garage03Json, garage04Json, garage05Json, garage06Json, garage07Json, garage08Json].map((j) => parseChallengeDef(j));

const BY_ID: ReadonlyMap<string, ChallengeDef> = new Map(CHALLENGES.map((c) => [c.id, c] as const));

export function challengeDef(id: string): ChallengeDef {
  const c = BY_ID.get(id);
  if (!c) throw new Error(`Unknown challenge "${id}"`);
  return c;
}

/** A workshop's challenges, in play order. */
export function workshopChallenges(workshop: number): ChallengeDef[] {
  return CHALLENGES.filter((c) => c.workshop === workshop);
}
