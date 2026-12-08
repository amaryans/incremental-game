import { describeBackendContract } from "../../src/sim/physics/backend-contract.js";
import { RapierBackend } from "../../src/sim/physics/rapier/RapierBackend.js";

describeBackendContract("rapier-deterministic", () => new RapierBackend());
