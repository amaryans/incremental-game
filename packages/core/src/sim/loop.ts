// Turns elapsed frame time into a whole number of fixed 60 Hz ticks. The sim
// itself never sees wall-clock time: the caller measures frame time, asks how
// many ticks to run, and uses `alpha` to interpolate rendering between the
// last two snapshots.
import { TICKS_PER_SECOND } from "../types.js";

const TICK = 1 / TICKS_PER_SECOND;
/** Longest frame we account for; anything longer (tab in background) is dropped. */
const MAX_FRAME_SECONDS = 0.25;

export class FixedStepper {
  private acc = 0;

  /** @param maxStepsPerFrame cap so a slow frame cannot snowball into slower frames */
  constructor(private readonly maxStepsPerFrame = 10) {}

  /** Adds `dtSeconds` of real time at `speed` (0 = paused) and returns the ticks to run now. */
  advance(dtSeconds: number, speed: number): number {
    if (speed <= 0 || !(dtSeconds > 0)) return 0;
    this.acc += Math.min(dtSeconds, MAX_FRAME_SECONDS) * speed;
    // Small epsilon so 2 x (1/60) is two ticks despite float error.
    let steps = Math.floor(this.acc / TICK + 1e-9);
    if (steps > this.maxStepsPerFrame) {
      steps = this.maxStepsPerFrame;
      this.acc = 0;
    } else {
      this.acc = Math.max(0, this.acc - steps * TICK);
    }
    return steps;
  }

  /** How far (0..1) render time is between the previous tick and the latest one. */
  get alpha(): number {
    return Math.min(1, this.acc / TICK);
  }

  reset(): void {
    this.acc = 0;
  }
}
