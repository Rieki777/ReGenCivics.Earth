/**
 * The live-state read against a real database: the queries as production
 * sends them, with the site's own rule for a public campaign, and the shared
 * reading of the live sessions beside them.
 *
 * It only reads, so it is safe on any test database. It is skipped without
 * DATABASE_URL, which is how the unit step runs.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { isFullyKnown, readLiveFacts } from "./lib/liveFacts";

const skipIfNoDb = !process.env.DATABASE_URL;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(skipIfNoDb)("the live-state read on a real database", () => {
  beforeAll(async () => {
    // Load what the reader loads on first use and open a connection, so the
    // reads below are timed on their queries alone.
    const [{ getSiteSetting }] = await Promise.all([
      import("./db"),
      import("../drizzle/schema"),
      import("./lib/project-steward"),
      import("./funding/metrics"),
      import("./lib/seasonSchedule"),
      import("./_core/crawler-content"),
    ]);
    await getSiteSetting("a key that names no setting");
  }, 60_000);

  it("reads both series, the Circle's switch and the public campaign counts", async () => {
    let facts = await readLiveFacts();
    // A first read can outlast a caller's wait. The reader's own parts still
    // land in its slot, and the shared reading asks again after half a minute.
    for (const pause of [3_000, 31_000]) {
      if (isFullyKnown(facts)) break;
      await wait(pause);
      facts = await readLiveFacts();
    }
    expect(facts.series.known).toBe(true);
    expect(facts.circle.known).toBe(true);
    expect(facts.campaigns.known).toBe(true);
    if (facts.series.known) {
      expect(typeof facts.series.season2Paused).toBe("boolean");
      expect(typeof facts.series.openAccessPaused).toBe("boolean");
    }
    if (facts.circle.known) expect(typeof facts.circle.paused).toBe("boolean");
    if (facts.campaigns.known) {
      expect(typeof facts.campaigns.examples).toBe("boolean");
      expect(typeof facts.campaigns.real).toBe("boolean");
      expect(typeof facts.campaigns.realOpen).toBe("boolean");
    }
    expect(Array.isArray(facts.numbers)).toBe(true);
  }, 60_000);
});
