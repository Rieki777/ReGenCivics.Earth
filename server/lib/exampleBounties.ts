/**
 * The example bounties: five rows made on 2 July 2026 to fill the board while it
 * was built, marked with githubRepo "__demo__". Nobody asked for that work and
 * the quotes on them are invented, so nothing public shows them and nobody can
 * claim them. The rows stay, and the admin call task board lists them apart,
 * marked as examples.
 *
 * Every public read of `bounties` carries `isRealBounty()`, and
 * server/bounties.readers.test.ts fails when one does not. The places that may
 * meet an example are listed there.
 */
import { isNull, ne, or } from "drizzle-orm";
import { bounties } from "../../drizzle/schema";

export const EXAMPLE_BOUNTY_REPO = "__demo__";

/** WHERE condition: real bounties only. Most have no githubRepo at all, hence the null. */
export const isRealBounty = () => or(isNull(bounties.githubRepo), ne(bounties.githubRepo, EXAMPLE_BOUNTY_REPO))!;

/** The same question about a row already in hand. */
export const isExampleBounty = (row: { githubRepo?: string | null }) => row.githubRepo === EXAMPLE_BOUNTY_REPO;
