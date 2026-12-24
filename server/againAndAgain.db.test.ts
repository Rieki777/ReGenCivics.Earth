/**
 * Doing a thing twice, on a real database: signing up for an event again after
 * cancelling, and changing a vote. The database says "there is one already",
 * and the code looked for that one level too high, so each of these was refused
 * as a fault of ours (found 2026-12-23; it had been so on the live site).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { eventSignups, events, forumStrawPolls, forumStrawPollVotes, govProposals, govVotes, users } from "../drizzle/schema";

const letters = vi.hoisted(() => ({ sent: 0 }));
vi.mock("./_core/email", async (original) => ({ ...(await original<typeof import("./_core/email")>()), sendEmail: vi.fn(async () => { letters.sent++; return { id: "test" }; }) }));
import { getDb } from "./db";
import { eventsRouter } from "./routes/events";
import { governanceRouter } from "./routes/governance";
import { govProposalsRouter } from "./routes/govProposals";

describe.skipIf(!process.env.DATABASE_URL)("doing it again", () => {
  const STAMP = `again-${Date.now()}`;
  const email = `${STAMP}@meadow.example`;
  let me: typeof users.$inferSelect;
  let eventId = 0, pollId = 0, proposalId = 0;
  const context = () => ({ user: me, authMethod: "legacy" as const, req: { protocol: "https", ip: "10.92.0.4", headers: {} } as never, res: {} as never });

  beforeAll(async () => {
    const db = (await getDb())!;
    const [made] = await db.insert(users).values({ openId: STAMP, name: "Again", email });
    me = (await db.select().from(users).where(eq(users.id, made.insertId)))[0]!;
    const soon = new Date(Date.now() + 86_400_000);
    eventId = (await db.insert(events).values({ title: STAMP, startTime: soon }))[0].insertId;
    pollId = (await db.insert(forumStrawPolls).values({ forumPostId: 1, creatorId: me.id, question: STAMP, options: ["yes", "no"], closesAt: soon }))[0].insertId;
    proposalId = (await db.insert(govProposals).values({ tenantId: 1, authorId: me.id, title: STAMP, body: STAMP, status: "polling" }))[0].insertId;
  });
  afterAll(async () => {
    const db = await getDb();
    if (!db || !me) return;
    await db.delete(eventSignups).where(eq(eventSignups.eventId, eventId));
    await db.delete(events).where(eq(events.id, eventId));
    await db.delete(forumStrawPollVotes).where(eq(forumStrawPollVotes.strawPollId, pollId));
    await db.delete(forumStrawPolls).where(eq(forumStrawPolls.id, pollId));
    await db.delete(govVotes).where(eq(govVotes.proposalId, proposalId));
    await db.delete(govProposals).where(eq(govProposals.id, proposalId));
    await db.delete(users).where(eq(users.id, me.id));
  });

  it("lets somebody who cancelled an event come after all", async () => {
    const event = eventsRouter.createCaller(context());
    expect(await event.signup({ eventId, email })).toMatchObject({ success: true, alreadySignedUp: false });
    expect(await event.signup({ eventId, email })).toMatchObject({ success: true, alreadySignedUp: true });
    await event.cancelSignup({ eventId });
    expect(await event.signup({ eventId, email })).toMatchObject({ success: true, alreadySignedUp: false });
    const rows = await (await getDb())!.select().from(eventSignups).where(and(eq(eventSignups.eventId, eventId), eq(eventSignups.email, email)));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.cancelledAt).toBeNull();
  });

  it("lets somebody change their vote in a straw poll", async () => {
    const governance = governanceRouter.createCaller(context());
    await governance.voteStrawPoll({ strawPollId: pollId, choice: "yes" });
    await governance.voteStrawPoll({ strawPollId: pollId, choice: "no" });
    const votes = await (await getDb())!.select().from(forumStrawPollVotes).where(eq(forumStrawPollVotes.strawPollId, pollId));
    expect(votes.map((v) => v.choice)).toEqual(["no"]);
  });

  it("lets somebody change their vote on a proposal", async () => {
    const proposals = govProposalsRouter.createCaller(context());
    await proposals.vote({ proposalId, stance: "agree" });
    await proposals.vote({ proposalId, stance: "abstain" });
    const votes = await (await getDb())!.select().from(govVotes).where(eq(govVotes.proposalId, proposalId));
    expect(votes.map((v) => v.stance)).toEqual(["abstain"]);
  });
});
