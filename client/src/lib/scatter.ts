/**
 * Numbers that look random and come out the same every time.
 *
 * The server draws the home page and /fund, and the app draws them again on
 * top (ADR-89). With Math.random() every star, spark and light beam jumped to
 * a new place as the app took over, and again each time a card drew itself.
 * Decoration on those pages takes its places from here instead: one seed per
 * layer, made where the layer picks its places.
 */
export function scatter(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `count` places, each a pair from 0 to 1. */
export function places(seed: number, count: number): { x: number; y: number }[] {
  const random = scatter(seed);
  return Array.from({ length: count }, () => ({ x: random(), y: random() }));
}
