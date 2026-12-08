// Seeded PRNG (mulberry32) owned by the simulation, seeded per run.
// All randomness in core must come from here, never from Math.random.
// Only 32-bit integer ops, so results are identical on every platform.

export class Rng {
  private s: number;

  constructor(seed: number) {
    this.s = seed >>> 0;
  }

  static fromState(state: number): Rng {
    return new Rng(state);
  }

  /** Current internal state; pass to Rng.fromState to resume the sequence. */
  get state(): number {
    return this.s;
  }

  /** Next unsigned 32-bit integer. */
  nextU32(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  /** Float in [0, 1). Exact: a 32-bit integer divided by 2^32. */
  next(): number {
    return this.nextU32() / 4294967296;
  }

  /** Integer in [min, max], inclusive. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }
}
