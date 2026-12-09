// Public API of @rube/core. Everything outside core talks to the simulation
// through what is exported here.
export * from "./types.js";
export * from "./rng.js";
export { createSim, runMachine, validateMachine } from "./sim/sim.js";
export { FixedStepper } from "./sim/loop.js";
export { PART_DEFS, partDef, SIM_CONFIG } from "./parts/catalog.js";
export { partShapes } from "./parts/describe.js";
export { rotatedSize } from "./parts/geometry.js";
export { MachineEditor, partAt, partBounds, placementProblem } from "./edit/editor.js";
export type { CellRect } from "./edit/editor.js";
export type * from "./sim/physics/PhysicsBackend.js";
export { BODY_STRIDE } from "./sim/physics/PhysicsBackend.js";
export { RapierBackend } from "./sim/physics/rapier/RapierBackend.js";
