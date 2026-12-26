/**
 * Deterministic seeded PRNG (Mulberry32) so every simulation run and save file
 * is completely reproducible across desktop, mobile, and Node.js test runners.
 */
export interface RngStateContainer {
  rngState: number;
}

export function hashSeed(input: string | number): number {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (input >>> 0) || 0x9e3779b9;
  }
  const str = String(input);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 0x9e3779b9;
}

/** Returns a float in [0, 1) and advances container.rngState deterministically. */
export function nextRand(container: RngStateContainer): number {
  let t = (container.rngState += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  container.rngState = (container.rngState >>> 0);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Deterministic standard normal N(0, 1) using Box-Muller transform. */
export function nextNormal(container: RngStateContainer): number {
  const u1 = Math.max(1e-7, nextRand(container));
  const u2 = nextRand(container);
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

/** Inclusive integer in [min, max]. */
export function nextInt(container: RngStateContainer, min: number, max: number): number {
  const lo = Math.ceil(min);
  const hi = Math.floor(max);
  if (hi <= lo) return lo;
  return lo + Math.floor(nextRand(container) * (hi - lo + 1));
}

export function pickOne<T>(container: RngStateContainer, items: readonly T[]): T {
  const idx = Math.floor(nextRand(container) * items.length);
  return items[Math.min(items.length - 1, Math.max(0, idx))];
}

export function weightedPick<T extends { weight: number }>(
  container: RngStateContainer,
  items: readonly T[]
): T | null {
  if (items.length === 0) return null;
  const total = items.reduce((acc, item) => acc + Math.max(0, item.weight), 0);
  if (total <= 0) return items[0];
  let r = nextRand(container) * total;
  for (const item of items) {
    r -= Math.max(0, item.weight);
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}
