/**
 * A limit on work that others queue behind.
 *
 * A question the database never answers ends nothing by itself. Work that one
 * run at a time may do would then wait for it until the next restart.
 *
 * The work is not stopped, only given up on: `turn.over` turns true, and work
 * that comes back late checks it before it writes, because another run may
 * have done the same in the meantime.
 */
export type Turn = { over: boolean };

/** The work's own answer, or an error once `ms` have passed. */
export async function withLimit<T>(ms: number, work: (turn: Turn) => Promise<T>): Promise<T> {
  const turn: Turn = { over: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      turn.over = true;
      reject(new Error(`gave up after ${ms / 1000} seconds`));
    }, ms);
    timer.unref?.();
  });
  try {
    return await Promise.race([work(turn), limit]);
  } finally {
    clearTimeout(timer);
  }
}
