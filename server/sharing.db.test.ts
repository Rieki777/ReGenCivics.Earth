/**
 * Invites end to end on a real database, on the tables drizzle/0308 makes. Runs
 * only with a local DATABASE_URL (server/test-db-guard.ts), so CI's integration
 * job is where it earns its keep. The rules one by one: server/sharing.test.ts.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "./db";
import { referrals, shareEvents, users, type User } from "../drizzle/schema";
import { encodeInviteCode } from "@shared/inviteCode";
import { sharingRouter } from "./routes/sharing";

const skipIfNoDb = !process.env.DATABASE_URL;
const DAY = 24 * 60 * 60 * 1000;
const STAMP = Date.now();
const made: number[] = [];
let ip = 0;

async function member(createdAt?: Date): Promise<User> {
  const database = (await getDb())!;
  const openId = `invite-fixture-${STAMP}-${made.length}`;
  await database.insert(users).values({ openId, name: "Invite Fixture", email: `${openId}@example.com`, loginMethod: "email", ...(createdAt ? { createdAt } : {}) });
  const [row] = await database.select().from(users).where(eq(users.openId, openId)).limit(1);
  made.push(row.id);
  return row;
}

function as(user: User | null) {
  return sharingRouter.createCaller({
    user,
    authMethod: user ? "legacy" : null,
    req: { protocol: "https", ip: `10.81.0.${++ip}`, headers: {} } as never,
    res: {} as never,
  });
}
const visit = (inviter: User) => as(null).recordReferral({ ref: encodeInviteCode(inviter.id), source: "copy", landingUrl: "/" });
const joinedVia = (person: User, inviter: User) => as(person).attributeSignup({ ref: encodeInviteCode(inviter.id) });

describe.skipIf(skipIfNoDb)("invites on a real database", () => {
  let inviter: User;
  beforeAll(async () => { inviter = await member(new Date(STAMP - 90 * DAY)); });
  afterAll(async () => {
    const database = await getDb();
    if (!database || made.length === 0) return;
    await database.delete(referrals).where(inArray(referrals.referrerUserId, made));
    await database.delete(shareEvents).where(inArray(shareEvents.userId, made));
    await database.delete(users).where(inArray(users.id, made));
  });

  it("counts the visit, then the person, and shows both to the inviter", async () => {
    await expect(as(inviter).myStats()).resolves.toEqual({ available: true, joined: 0, visits: 0, shares: 0 });

    await as(inviter).trackShare({ contentType: "referral_link", platform: "clipboard" });
    await visit(inviter);
    await expect(as(inviter).myStats()).resolves.toEqual({ available: true, joined: 0, visits: 1, shares: 1 });

    const newcomer = await member();
    await expect(joinedVia(newcomer, inviter)).resolves.toEqual({ ok: true, attributed: true });
    await expect(joinedVia(newcomer, inviter)).resolves.toEqual({ ok: true, attributed: false });
    await expect(as(inviter).myStats()).resolves.toEqual({ available: true, joined: 1, visits: 1, shares: 1 });
  });

  it("leaves out members who were here first, and people with no visit behind them", async () => {
    const other = await member(new Date(STAMP - 90 * DAY));
    await expect(joinedVia(await member(), other)).resolves.toMatchObject({ attributed: false });
    await visit(other);
    await expect(joinedVia(await member(new Date(STAMP - 5 * DAY)), other)).resolves.toMatchObject({ attributed: false });
    await expect(as(other).myStats()).resolves.toMatchObject({ joined: 0, visits: 1 });
  });

  it("gives one visit to one person when two people join at the same moment", async () => {
    const host = await member(new Date(STAMP - 90 * DAY));
    await visit(host);
    const pair = [await member(), await member()];
    const results = await Promise.all(pair.map((p) => joinedVia(p, host)));
    expect(results.filter((r) => r.attributed)).toHaveLength(1);
  });

  it("counts a person once when two of their tabs report at the same moment", async () => {
    const host = await member(new Date(STAMP - 90 * DAY));
    await visit(host);
    await visit(host);
    const newcomer = await member();
    const results = await Promise.all([joinedVia(newcomer, host), joinedVia(newcomer, host)]);
    expect(results.filter((r) => r.attributed)).toHaveLength(1);
    const database = (await getDb())!;
    const open = await database.select({ id: referrals.id }).from(referrals).where(and(eq(referrals.referrerUserId, host.id), isNull(referrals.referredUserId)));
    expect(open).toHaveLength(1);
  });
});
