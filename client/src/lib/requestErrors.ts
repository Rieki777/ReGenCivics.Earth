/** What a failed call to the server means for the person who made it. */
type Failure = { message?: string; data?: { code?: string } | null } | null | undefined;

/**
 * The server's own sentence when it asks someone to wait, because it says for
 * how long. For anything else, `words`.
 */
export function waitOr(failure: Failure, words: string): string {
  return (failure?.data?.code === "TOO_MANY_REQUESTS" && failure.message) || words;
}

/**
 * For a call the person knows nothing about, such as counting an invite. When
 * it is asked to wait, or no answer comes back, it goes again after 1 minute,
 * then 2, then 4, for as long as the page is open. Any other answer is final.
 */
export const askAgainLater = {
  retry: (_failures: number, failure: Failure) => !failure?.data || failure.data.code === "TOO_MANY_REQUESTS",
  retryDelay: (failures: number) => 60_000 * 2 ** failures,
};
