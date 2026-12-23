/**
 * What a bounty is and how one starts, in one place. /bounties, its link
 * preview (server/_core/vite.ts) and the page search engines and AI assistants
 * read (server/_core/crawler-content.ts) all take these words.
 *
 * Every line has to be true with nothing on the board, because that is how the
 * board stood when this was written (2026-12-23). The steps follow the code:
 * server/jobs/coordinationPipeline.ts drafts the task from the call's transcript
 * with the words that were said, `bounties.accept` sets the reward, and
 * `payRole` adds the $ReGen.
 */

export const BOUNTIES_META = {
  title: "Bounties: ReGen Civics",
  description:
    "Work the community needs, each with a $ReGen reward set before anyone starts. See what's open to claim, and how a bounty begins.",
} as const;

export const WHAT_A_BOUNTY_IS =
  "A bounty is a piece of work the community needs, with a $ReGen reward set before anyone starts.";

export const HOW_A_BOUNTY_STARTS = [
  {
    title: "Someone names a need",
    body: "It happens on a community call, out loud: this needs doing, and here is why. Calls are recorded.",
  },
  {
    title: "The need is written up",
    body: "Our software reads the transcript and drafts the task, with the words that were said and a suggested reward.",
  },
  {
    title: "A maintainer opens it",
    body: "They check that the need is real, set the reward and open it on this page.",
  },
  {
    title: "You claim it and do it",
    body: "Show what you made. When a maintainer approves it, the $ReGen is added to your account.",
  },
] as const;

/** The one thing anyone can do here while no bounty is open. */
export const QUESTS_MEANWHILE =
  "Quests are open to everyone. Pick one, do it where you live, and share what you did. Each shows its $ReGen reward, added once the community approves your work.";
