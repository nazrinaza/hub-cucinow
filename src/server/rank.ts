import { generateKeyBetween } from "fractional-indexing";

/**
 * Rank strings sort lexicographically. A card dropped between `prev` and `next`
 * gets a key strictly between them, so no other card needs renumbering.
 * Falls back to "end of list" if the client sent stale/out-of-order neighbours.
 */
export function rankBetween(prev: string | null, next: string | null, lastInColumn: string | null): string {
  // fractional-indexing v4 doesn't throw on reversed input, so check order ourselves.
  if (prev !== null && next !== null && prev >= next) return generateKeyBetween(lastInColumn, null);
  try {
    return generateKeyBetween(prev, next);
  } catch {
    return generateKeyBetween(lastInColumn, null);
  }
}
