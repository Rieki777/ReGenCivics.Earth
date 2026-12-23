/**
 * A failed database write never puts the stored document in an error (security
 * review, 2026-12-22). drizzle's query error carries the query's values in its
 * message; a link's values hold the document with its co-founders' names, and
 * a refresh a visitor started logs its error. So the error that leaves
 * refreshLink or linkVillageCampaign names the link and the driver's code only.
 */
import { describe, expect, it, vi } from "vitest";

const NAME = "Ana Ribeiro";
const queryError = () =>
  Object.assign(new Error(`Failed query: update \`village_campaign_links\` set \`doc\` = ? params: {"cofounders":{"named":[{"displayName":"${NAME}"}]}}`), {
    cause: { code: "ER_LOCK_WAIT_TIMEOUT" },
  });

const row = {
  id: 7, origin: "https://village.example", slug: "founding", instanceId: "inst-1", kid: "k1", publicKeyB64: "A".repeat(43),
  pendingKid: null, pendingPublicKeyB64: null, state: "ok", lastProblem: null, doc: null, docFetchedAt: null, lastSignedAt: null,
  refreshSeconds: 900, lastAttemptAt: null, notFoundCount: 0, firstNotFoundAt: null,
};

vi.mock("./db", () => ({
  getDb: async () => ({
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [row] }) }) }),
    update: () => ({ set: () => ({ where: async () => { throw queryError(); } }) }),
  }),
}));

import { refreshLink, storeFailure } from "./lib/village-share";

describe("a failed write carries nothing of the document", () => {
  it("storeFailure keeps the driver's code and drops the message", () => {
    const e = storeFailure("link 7", queryError());
    expect(e.message).toBe("link 7: the database refused the write (ER_LOCK_WAIT_TIMEOUT)");
    expect(storeFailure("link 7", null).message).toBe("link 7: the database refused the write (no code)");
  });

  it("refreshLink's error, the one a visitor-started refresh logs, holds no name and no query", async () => {
    // A village that cannot be reached, so the refresh only stores its new state; the store then fails.
    const request = (() => { throw Object.assign(new Error("refused"), { code: "ECONNREFUSED" }); }) as never;
    const failure = await refreshLink(7, { request, resolve: async () => [{ address: "93.184.216.34", family: 4 }] }).catch((e: Error) => e);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toContain("link 7");
    expect((failure as Error).message).not.toContain(NAME);
    expect((failure as Error).message).not.toContain("Failed query");
  });
});
