/**
 * Every timer that could send, post or create twice while two servers overlap
 * stands aside when another server has the job: it reads nothing, writes
 * nothing, sends nothing, and says it was skipped.
 *
 * Adding a timer that sends or credits? Claim each row before its send
 * (server/lib/reminderClaim.ts), or run it under withJobLock and list it here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeLocks } from "../test-job-lock";

process.env.DATABASE_URL ??= "mysql://nobody@127.0.0.1:1/none";

const getDb = vi.hoisted(() => vi.fn());
const sendEmail = vi.hoisted(() => vi.fn());
const invokeLLM = vi.hoisted(() => vi.fn());

vi.mock("mysql2/promise", async () => ({ default: (await import("../test-job-lock")).fakeLockMysql }));
vi.mock("../db", async (original) => ({ ...(await original<object>()), getDb }));
vi.mock("../_core/email", async (original) => ({ ...(await original<object>()), sendEmail }));
vi.mock("../_core/llm", async (original) => ({ ...(await original<object>()), invokeLLM }));
// Off without a model key, which tests do not have.
vi.mock("../lib/elder-forum", async (original) => ({ ...(await original<object>()), isForumPresenceEnabled: () => true }));

import { runCoordinationPipeline } from "./coordinationPipeline";
import { runElderForumJob } from "./elderForumJob";
import { runNeedsOffersMatcherJob } from "./needsOffersMatcher";
import { runNotificationDigestJob } from "./notificationDigestJob";
import { runQuestCrewAssemblyJob } from "./questCrewAssembly";
import { runShipCrewListJob } from "./shipCrewList";

const JOBS: Array<[lock: string, run: () => Promise<{ notRun?: unknown }>]> = [
  ["notification-digest", runNotificationDigestJob],
  ["ship-crew-list", runShipCrewListJob],
  ["quest-crew-assembly", runQuestCrewAssemblyJob],
  ["needs-offers-matcher", runNeedsOffersMatcherJob],
  ["elder-forum", runElderForumJob],
  ["coordination-pipeline", () => runCoordinationPipeline({ channelId: "UC_test" })],
];

describe.each(JOBS)("%s", (lock, run) => {
  beforeEach(() => {
    fakeLocks.reset();
    getDb.mockReset().mockResolvedValue(null);
    sendEmail.mockReset();
    invokeLLM.mockReset();
    // The notification digest stays quiet under vitest unless told otherwise.
    vi.stubEnv("VITEST", "");
    vi.stubEnv("NODE_ENV", "development");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("does nothing while another server has it", async () => {
    fakeLocks.holdElsewhere(lock);
    const report = await run();
    expect(report.notRun).toBe("busy");
    expect(getDb).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(invokeLLM).not.toHaveBeenCalled();
  });

  it("does nothing while the database is down", async () => {
    fakeLocks.setDown(true);
    const report = await run();
    expect(report.notRun).toBe("unavailable");
    expect(getDb).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("holds the lock while it works, and gives it back", async () => {
    let held = false;
    getDb.mockImplementation(async () => {
      held = fakeLocks.isHeld(lock);
      return null;
    });
    await run();
    expect(held).toBe(true);
    expect(fakeLocks.isHeld(lock)).toBe(false);
    expect(fakeLocks.openSessions()).toBe(0);
  });
});
