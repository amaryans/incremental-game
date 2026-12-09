// Public API of @rube/core. Everything outside core talks to the simulation
// through what is exported here.
export * from "./types.js";
export * from "./rng.js";
export { createSim, runMachine, validateMachine } from "./sim/sim.js";
export { FixedStepper } from "./sim/loop.js";
export { PART_DEFS, partDef, SIM_CONFIG } from "./parts/catalog.js";
export type { ComboConfig, SimConfig } from "./parts/catalog.js";

export { RUN_SEED } from "./sim/seed.js";
export { partShapes, partGeometry, canRotate, canFlip, defaultConfig } from "./parts/describe.js";
export type { PartGeometry, MovingBody } from "./parts/describe.js";
export { SPLITTER_PATTERNS } from "./parts/splitter.js";
export { comboMultiplier } from "./economy/combo.js";
export { partScoring, payoutLabel, comboRule, tallyPayouts } from "./economy/scoring.js";
export type { PartScoring, PartTally, ComboRule } from "./economy/scoring.js";
export { ECONOMY, grow, partCost, tierCost, nextTierCost, machineCost, nextPartCost, expansionCost, gridSize } from "./economy/costs.js";
export {
  WORKSHOPS,
  workshopDef,
  parseWorkshopDef,
  newWorkshopState,
  spendable,
  editProblem,
  applyEdit,
  buyTier,
  buyExpansion,
  deliveryRemaining,
  deliver,
  earn,
} from "./economy/workshop.js";
export type { WorkshopDef, WorkshopState, Tiers } from "./economy/workshop.js";
export { SAVE_VERSION, MIGRATIONS, migrate } from "./persistence/migrations.js";
export type { Migration } from "./persistence/migrations.js";
export { newSave, readSave, writeSave } from "./persistence/save.js";
export type { SaveData, Settings, ChallengeBest, ProductionLine } from "./persistence/save.js";
export { CODE_PREFIX, encodeMachine, decodeMachine, toBase64Url, fromBase64Url } from "./persistence/codec.js";
export type { DecodedMachine } from "./persistence/codec.js";
export { rotatedSize } from "./parts/geometry.js";
export { MachineEditor, partAt, partBounds, placementProblem } from "./edit/editor.js";
export type { CellRect, EditGuard } from "./edit/editor.js";
export type * from "./sim/physics/PhysicsBackend.js";
export { BODY_STRIDE } from "./sim/physics/PhysicsBackend.js";
export { RapierBackend } from "./sim/physics/rapier/RapierBackend.js";
export {
  parseChallengeDef,
  describeTarget,
  challengeMachine,
  playerParts,
  trayLeft,
  challengeEditProblem,
  solutionCost,
  starsFor,
  blueprintsFor,
  ChallengeTracker,
  runChallenge,
} from "./challenge/challenge.js";
export type { ChallengeDef, ChallengeTarget, ChallengeMetrics, ChallengeResult, Stars } from "./challenge/challenge.js";
export { CHALLENGES, challengeDef, workshopChallenges } from "./challenge/catalog.js";
export { METRICS, higherIsBetter, placeholderScores, PLACEHOLDER_SCORES, histogram, beatsShare } from "./challenge/scores.js";
export type { Metric, ScoreSource, Histogram } from "./challenge/scores.js";
export { emptyBest, recordRun } from "./challenge/progress.js";
export type { RecordedRun } from "./challenge/progress.js";
