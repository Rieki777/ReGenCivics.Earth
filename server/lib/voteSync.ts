/**
 * How long a vote or an admin's change waits for the session rows to move.
 *
 * The lists answer from the rows as they are, so whoever moves a session waits
 * for it, and the next page anyone loads shows the new time. The rows are
 * written in a few seconds even from far away. After that the same sync writes
 * to everyone signed up, which can take minutes, and nobody waits for that.
 *
 * The two syncs log their own errors and never reject.
 */
const ROWS_WRITTEN_MS = 8_000;

export async function untilRowsMoved(sync: Promise<unknown>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const longEnough = new Promise<void>((resolve) => { timer = setTimeout(resolve, ROWS_WRITTEN_MS); });
  await Promise.race([sync, longEnough]).finally(() => clearTimeout(timer));
}
