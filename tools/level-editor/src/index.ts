// Dev-only level editor (docs/SPEC.md, M4): a sandbox where the placed parts
// become a challenge's fixed layout, a form for the rest of the challenge, a
// playtest, and a save that writes data/challenges/<id>.json through the dev
// server (vite-plugin.ts). Never part of the production build.
export { EditorPanel, EDITOR_CSS, createEditorStore, watchPlaytests } from "./EditorPanel.js";
export type { EditorState } from "./EditorPanel.js";
export { TRAY_PARTS, buildChallenge, challengeJson, draftFromChallenge, newDraft } from "./draft.js";
export type { EditorDraft, TargetType } from "./draft.js";
export { formatChallengeJson, formatSolutions } from "./format.js";
