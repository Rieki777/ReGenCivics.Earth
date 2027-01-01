/**
 * What the Assembly says about the Evolution Engine's settings.
 *
 * The community sets four of them by vote: the level of self-running, the
 * waiting period, whether a person signs off, and how many failed ships in a
 * row stop the machine (readEvolutionSettings in server/routes/assembly.ts).
 * The panel on /assembly (client/src/components/assembly/EvolutionEngine.tsx)
 * and the words served for the page (server/_core/crawler-content.ts) write
 * the same sentences from the same settings.
 */

/** The settings the sentences are written from. */
export type EvolutionSettings = {
  /** 0 to 3: how much the Game runs itself. */
  tier: number;
  launchWindowHours: number;
  circuitBreakerFailures: number;
  launchRequireApproval: boolean;
};

/** Plain-language meaning of each level, shown under the ladder. */
export const TIER_MEANING: Record<number, string> = {
  0: "People make every change by hand.",
  1: "The Game changes its own numbers on its own. New features still wait for a person.",
  2: "The Game updates its own words and content on its own too. (Designed, not built yet.)",
  3: "The Game builds and ships its own new features, start to finish, through safety checks.",
};

/** What today's level means. A level with no meaning of its own reads as level 1, as it does on the page. */
export function tierMeaning(tier: number): string {
  return TIER_MEANING[tier] ?? TIER_MEANING[1]!;
}

/** The heading over the ladder. */
export function tierLine(tier: number): string {
  return `How much the Game runs itself: level ${tier} of 3`;
}

export function waitingPeriodLine(hours: number): string {
  return `Anything the machine builds waits ${hours} hours in the open before it can go live. Any Steward can pause it in that window.`;
}

export function signOffLine(requireApproval: boolean): string {
  return requireApproval
    ? "For now, a person approves everything the machine builds before it ships. The community can vote this off once the machine has earned it."
    : "The community has voted this off. The machine ships on its safety checks and the waiting period alone.";
}

export function automaticStopLine(failures: number): string {
  return `${failures} failed ships in a row pull the machine back to level 1 on their own.`;
}
