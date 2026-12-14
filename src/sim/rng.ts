/**
 * Deterministic seeded PRNG (Mulberry32).
 * Produces identical sequences across all JS/Bun engines.
 */
export class DeterministicRng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Returns an unsigned 32-bit integer in [0, 0xFFFFFFFF]. */
  nextU32(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  /** Returns an integer in [0, maxExclusive - 1]. */
  nextInt(maxExclusive: number): number {
    if (maxExclusive <= 1) return 0;
    return this.nextU32() % maxExclusive;
  }

  getState(): number {
    return this.state;
  }
}
