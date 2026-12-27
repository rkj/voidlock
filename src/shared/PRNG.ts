/**
 * How a seed becomes the first state. A saved mission or replay records the
 * version it was played with and keeps that stream; one without a record is 1.
 */
export const PRNG_VERSION = 2;

/** MurmurHash3's finalizer: every input bit changes about half the output. */
function scramble(value: number): number {
  let h = value >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * One LCG step from seeds n and n+1 gives nearly the same number, so version 2
 * scrambles the seed first. Seeds above 2^32 (a clock time) keep their high
 * bits too.
 */
function mixSeed(seed: number): number {
  const high = scramble(Math.floor(seed / 4294967296));
  return scramble((seed ^ high) + 0x9e3779b9);
}

export class PRNG {
  private seed: number;

  constructor(seed: number, version: number = PRNG_VERSION) {
    this.seed = version < 2 ? seed : mixSeed(seed);
  }

  public static nondeterministic(): PRNG {
    return new PRNG(Math.floor(Math.random() * 1000000));
  }

  public getSeed(): number {
    return this.seed;
  }

  public setSeed(seed: number): void {
    this.seed = seed;
  }

  // Simple LCG
  public next(): number {
    this.seed = (this.seed * 1664525 + 1013904223) % 4294967296;
    return this.seed / 4294967296;
  }

  public nextInt(min: number, max: number): number {
    if (max < min) {
      throw new Error(`PRNG.nextInt: max (${max}) cannot be less than min (${min})`);
    }
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  public shuffle<T>(array: T[]): T[] {
    let currentIndex = array.length;
    let randomIndex: number;

    // While there remain elements to shuffle.
    while (currentIndex !== 0) {
      // Pick a remaining element.
      randomIndex = Math.floor(this.next() * currentIndex);
      currentIndex--;

      // And swap it with the current element.
      [array[currentIndex], array[randomIndex]] = [
        array[randomIndex],
        array[currentIndex],
      ];
    }

    return array;
  }
}
