/**
 * Tests only: Redis played in memory. The sorted-set commands redisKeyedLimit
 * (server/cache.ts) uses, over a Map. A MULTI runs in one go, in order.
 */
import type { KeyedLimitMulti, KeyedLimitRedis } from "./cache";

type Entry = { score: number; value: string };

export function redisInMemory() {
  const sets = new Map<string, Entry[]>();
  const get = (key: string) => sets.get(key) ?? [];

  const client: KeyedLimitRedis = {
    multi() {
      const ops: Array<() => unknown> = [];
      const m: KeyedLimitMulti = {
        zRemRangeByScore: (key, min, max) => (ops.push(() => sets.set(key, get(key).filter((e) => e.score < min || e.score > max))), m),
        zAdd: (key, member) =>
          (ops.push(() => sets.set(key, [...get(key).filter((e) => e.value !== member.value), member].sort((a, b) => a.score - b.score))), m),
        zCard: (key) => (ops.push(() => get(key).length), m),
        zRangeWithScores: (key, start, stop) => (ops.push(() => get(key).slice(start, stop + 1)), m),
        expire: () => (ops.push(() => 1), m),
        exec: async () => ops.map((op) => op()),
      };
      return m;
    },
    zRem: async (key, member) => void sets.set(key, get(key).filter((e) => e.value !== member)),
  };

  return { client, keys: () => Array.from(sets.keys()), size: (key: string) => get(key).length };
}
