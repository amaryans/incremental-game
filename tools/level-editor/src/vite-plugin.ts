// Dev server endpoint for the level editor: POST /__rube/challenges writes
// data/challenges/<id>.json (and the playtest solve into the reference
// solutions the tests replay). Only `vite` (serve) loads it; the production
// build has no editor and no endpoint.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { formatSolutions } from "./format.js";

const repo = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

export interface SaveRequest {
  id: string;
  /** The challenge file's text, already formatted by the editor. */
  text: string;
  /** A solve that earns all three stars, for test/challenges/solutions.json. */
  solution?: unknown[];
}

export interface SaveResponse {
  ok: boolean;
  message: string;
}

/** Writes a challenge (and its solution); returns what happened. Exported for tests. */
export function saveChallenge(req: SaveRequest, root = repo("")): SaveResponse {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(req.id)) return { ok: false, message: "Bad challenge id" };
  const parsed = JSON.parse(req.text) as { id?: unknown };
  if (parsed.id !== req.id) return { ok: false, message: "The file's id doesn't match" };
  writeFileSync(`${root}data/challenges/${req.id}.json`, req.text);
  const notes = [`Saved data/challenges/${req.id}.json.`];
  if (req.solution) {
    const file = `${root}packages/core/test/challenges/solutions.json`;
    const j = JSON.parse(readFileSync(file, "utf8")) as { description: string; solutions: Record<string, unknown[]> };
    j.solutions[req.id] = req.solution;
    writeFileSync(file, formatSolutions(j.description, j.solutions));
    notes.push("Its playtest solve is now the reference solution.");
  }
  const catalog = readFileSync(`${root}packages/core/src/challenge/catalog.ts`, "utf8");
  if (!catalog.includes(`data/challenges/${req.id}.json`)) notes.push(`New challenge: import it in packages/core/src/challenge/catalog.ts to ship it.`);
  return { ok: true, message: notes.join(" ") };
}

export function levelEditorPlugin(): Plugin {
  return {
    name: "rube-level-editor",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__rube/challenges", (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = "";
        req.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
        req.on("end", () => {
          let out: SaveResponse;
          try {
            out = saveChallenge(JSON.parse(body) as SaveRequest);
          } catch (e) {
            out = { ok: false, message: e instanceof Error ? e.message : String(e) };
          }
          res.statusCode = out.ok ? 200 : 400;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(out));
        });
      });
    },
  };
}
