// Writes challenge JSON the way data/challenges/*.json is laid out: one key per
// line, small objects inline, one fixed part per line. The committed files are
// byte-identical to formatChallengeJson(JSON.parse(file)), so saves from the
// editor make clean diffs.

const inline = (v: unknown): string => JSON.stringify(v).replace(/,"/g, ', "').replace(/":/g, '": ').replace(/,(?=[\d[{-])/g, ", ");

/** An object on one line with spaces inside the braces: { "w": 12, "h": 10 }. */
const spaced = (v: unknown): string => {
  const s = inline(v);
  return s.startsWith("{") && s !== "{}" ? `{ ${s.slice(1, -1)} }` : s;
};

export function formatChallengeJson(challenge: Record<string, unknown>): string {
  const lines = Object.entries(challenge).map(([key, value]) => {
    if (key === "fixed" && Array.isArray(value)) {
      return `  "fixed": [\n${value.map((p) => `    ${inline(p)}`).join(",\n")}\n  ]`;
    }
    return `  ${JSON.stringify(key)}: ${spaced(value)}`;
  });
  return `{\n${lines.join(",\n")}\n}\n`;
}

/** test/challenges/solutions.json, one placed part per line. */
export function formatSolutions(description: string, solutions: Record<string, unknown[]>): string {
  const entries = Object.keys(solutions)
    .sort()
    .map((id) => `    ${JSON.stringify(id)}: [\n${(solutions[id] ?? []).map((p) => `      ${inline(p)}`).join(",\n")}\n    ]`);
  return `{\n  "description": ${JSON.stringify(description)},\n  "solutions": {\n${entries.join(",\n")}\n  }\n}\n`;
}
