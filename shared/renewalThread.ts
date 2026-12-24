/**
 * The note a decision keeps about its renewal thread.
 *
 * checkSunsetting (server/jobs/governanceJobs.ts) opens a forum thread in the
 * last days of a decision, and writes the thread's id at the end of the
 * decision's outcomeSummary. Until 23 December 2026 nothing read the note back,
 * so every run opened another thread, and people saw the note in the outcome.
 */
const NOTE = /\s*\[renewal-thread:(\d+)\]/g;

export function renewalThreadNote(threadId: number): string {
  return `[renewal-thread:${threadId}]`;
}

export function hasRenewalThread(outcomeSummary: string | null | undefined): boolean {
  return (outcomeSummary ?? "").search(NOTE) >= 0;
}

/** The outcome in the words people wrote. Null when there is nothing but the note. */
export function outcomeForReaders(outcomeSummary: string | null | undefined): string | null {
  return (outcomeSummary ?? "").replace(NOTE, "").trim() || null;
}
