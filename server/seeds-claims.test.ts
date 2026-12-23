/**
 * A SEEDS claim from first look to last decision, against a real database.
 *
 * The rules are unit-tested in server/lib/seedsClaimRules.test.ts. This suite is
 * for what only a database shows: that a custom total survives being stored,
 * that approving pays the difference once, that denying takes everything back,
 * and that nobody can write over a decision or somebody else's claim.
 *
 * DB-gated (skips without DATABASE_URL). Runs in `pnpm test:integration`, not
 * the default `pnpm test`. Everything it writes uses ids from 990100 and SEEDS
 * accounts starting with "zztest", and is removed afterwards.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import type { TrpcContext } from "./_core/context";

const sendEmail = vi.hoisted(() => vi.fn(async (_: { to: string; subject: string; html: string }) => ({ status: "sent" as const })));
vi.mock("./_core/email", async (original) => ({ ...(await original<object>()), sendEmail }));
vi.mock("./_core/notification", async (original) => ({
  ...(await original<object>()),
  notifyOwner: vi.fn(async () => true),
}));

import { getDb } from "./db";
import { appRouter } from "./routers";

const skipIfNoDb = !process.env.DATABASE_URL;

const CLAIMANT = 990101;
const STRANGER = 990102;
const ADMIN = 990103;
const ACCOUNT = "zztestowner1";
const emailOf = (id: number) => `seeds-claim-test-${id}@regencivics.test`;

function caller(userId: number | null, role: "user" | "admin" = "user") {
  return appRouter.createCaller({
    user:
      userId == null
        ? null
        : ({
            id: userId,
            openId: `seeds-claim-test-${userId}`,
            email: emailOf(userId),
            name: "Claim Test",
            loginMethod: "google",
            role,
            createdAt: new Date(),
            updatedAt: new Date(),
            lastSignedIn: new Date(),
          } as unknown as NonNullable<TrpcContext["user"]>),
    authMethod: "legacy",
    req: { protocol: "https", headers: {}, ip: "198.51.100.7" } as unknown as TrpcContext["req"],
    res: { clearCookie: () => {}, setHeader: () => {} } as unknown as TrpcContext["res"],
  });
}
const claimant = () => caller(CLAIMANT).seedsClaims;
const admin = () => caller(ADMIN, "admin").seedsClaims;

const plain = {
  seedsAccount: ACCOUNT,
  email: emailOf(CLAIMANT),
  originalUsdTotal: 1000,
  spentUsdAmount: 0,
  claimedUsdAmount: 1000,
  regenAmount: 10000,
  baseWalletAddress: "0x1111111111111111111111111111111111111111",
};
const custom = {
  ...plain,
  isDispute: true,
  claimedUsdAmount: 2500.5,
  disputeReason: "I also bought $1,500.50 from a friend.",
  evidenceUrls: JSON.stringify(["https://assets.regencivics.earth/uploads/shot.png"]),
};

async function rows<T = any>(query: ReturnType<typeof sql>): Promise<T[]> {
  const db = (await getDb())!;
  return ((await db.execute(query)) as unknown as [T[]])[0];
}
const storedClaim = async () => (await rows(sql`SELECT * FROM seeds_claims WHERE seedsAccount = ${ACCOUNT}`))[0];
const onProfile = async (userId: number) =>
  Number((await rows(sql`SELECT COALESCE(SUM(amount), 0) AS total FROM user_token_ledger WHERE userId = ${userId} AND source LIKE 'seeds_claim%'`))[0].total);

async function clearClaims() {
  await rows(sql`DELETE FROM seeds_claims WHERE seedsAccount LIKE 'zztest%'`);
  await rows(sql`DELETE FROM user_token_ledger WHERE userId IN (${CLAIMANT}, ${STRANGER})`);
}

describe.skipIf(skipIfNoDb)("a SEEDS claim, start to finish", () => {
  let rate = 10;
  let minutes = 0;
  const realNow = Date.now.bind(Date);

  beforeAll(async () => {
    for (const [id, role] of [[CLAIMANT, "user"], [STRANGER, "user"], [ADMIN, "admin"]] as const) {
      await rows(sql`INSERT INTO users (id, openId, name, email, role) VALUES (${id}, ${`seeds-claim-test-${id}`}, 'Claim Test', ${emailOf(id)}, ${role})`);
    }
    await rows(sql`INSERT INTO seeds_contributions (transactionId, date, recipientAccount, usdValueRaw, usdValue) VALUES ('zztest-1', NOW(), ${ACCOUNT}, 4000000, 400), ('zztest-2', NOW(), ${ACCOUNT}, 6000000, 600)`);
    await rows(sql`INSERT INTO player_profiles (userId, displayName) VALUES (${CLAIMANT}, 'Claim Test')`);
    const { getGameVariable } = await import("./game");
    rate = await getGameVariable("seeds.regen_per_usd").catch(() => 10);
  });

  beforeEach(async () => {
    // submit takes five a minute from each person. Start every test in a new minute.
    minutes += 1;
    vi.spyOn(Date, "now").mockImplementation(() => realNow() + minutes * 61_000);
    await clearClaims();
    sendEmail.mockClear();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await clearClaims();
    await rows(sql`DELETE FROM seeds_contributions WHERE transactionId LIKE 'zztest-%'`);
    await rows(sql`DELETE FROM player_profiles WHERE userId = ${CLAIMANT}`);
    await rows(sql`DELETE FROM users WHERE id IN (${CLAIMANT}, ${STRANGER}, ${ADMIN})`);
  });

  it("credits a plain claim for what is on record, once", async () => {
    const first = await claimant().submit(plain);
    expect(first).toMatchObject({ autoApproved: true, autoCredited: true, tokensOnProfile: true, needsReview: false });
    const again = await claimant().submit(plain);
    expect(again).toMatchObject({ autoApproved: true, autoCredited: false, tokensOnProfile: true });
    expect(await onProfile(CLAIMANT)).toBe(1000 * rate);
  });

  it("stores a custom total above the records, and credits nothing for it until a person approves", async () => {
    // The report this suite started from: somebody with purchases on record
    // could not enter a higher total or add any proof.
    await claimant().submit(plain);
    const sent = await claimant().submit(custom);
    expect(sent).toMatchObject({ autoApproved: false, needsReview: true, isUpdate: true });
    expect(await storedClaim()).toMatchObject({
      status: "pending",
      isDispute: 1,
      originalUsdTotal: 1000,
      claimedUsdAmount: 2500.5,
      userId: CLAIMANT,
      evidenceUrls: custom.evidenceUrls,
      disputeReason: custom.disputeReason,
    });
    expect((await storedClaim()).adminNotes).toContain("Before: $1000.00, approved");
    expect(await onProfile(CLAIMANT)).toBe(1000 * rate);

    const listed = (await admin().adminList({ search: ACCOUNT })).claims[0];
    expect(listed.creditedRegen).toBe(1000 * rate);

    const decided = await admin().adminReview({
      claimId: listed.id,
      status: "approved",
      claimantMessage: "Thank you for the clear screenshots.",
      expectedUpdatedAt: listed.updatedAt,
    });
    expect(decided).toMatchObject({ credited: Math.round(2500.5 * rate) - 1000 * rate, emailStatus: "sent" });
    expect(await onProfile(CLAIMANT)).toBe(Math.round(2500.5 * rate));
    expect(sendEmail.mock.calls[0][0]).toMatchObject({ to: emailOf(CLAIMANT) });
    expect(sendEmail.mock.calls[0][0].html).toContain("Thank you for the clear screenshots.");
  });

  it("denies the whole claim, takes back the purchases on record too, and closes the account", async () => {
    await claimant().submit(plain);
    await claimant().submit(custom);
    const { id } = await storedClaim();
    const denied = await admin().adminReview({ claimId: id, status: "denied", claimantMessage: "The screenshot is edited." });
    expect(denied).toMatchObject({ reversed: 1000 * rate, balanceBelowZero: null });
    expect(await onProfile(CLAIMANT)).toBe(0);
    expect(sendEmail.mock.calls.at(-1)![0].html).toContain("including the purchases we had on record");

    const back = await claimant().lookup({ seedsAccount: ACCOUNT });
    expect(back.blocked?.reason).toBe("closed");
    await expect(claimant().submit(plain)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await onProfile(CLAIMANT)).toBe(0);

    // Denying twice takes nothing twice.
    expect(await admin().adminReview({ claimId: id, status: "denied" })).toMatchObject({ reversed: 0 });
    expect(await onProfile(CLAIMANT)).toBe(0);
  });

  it("can approve a claim it denied by mistake", async () => {
    await claimant().submit(plain);
    const { id } = await storedClaim();
    await admin().adminReview({ claimId: id, status: "denied" });
    expect(await admin().adminReview({ claimId: id, status: "approved" })).toMatchObject({ credited: 1000 * rate });
    expect(await onProfile(CLAIMANT)).toBe(1000 * rate);
  });

  it("asks for more proof, takes the new version, and never approves it by itself", async () => {
    await claimant().submit(custom);
    const { id } = await storedClaim();
    await admin().adminReview({ claimId: id, status: "flagged", claimantMessage: "Send the bank receipt." });
    expect(await claimant().lookup({ seedsAccount: ACCOUNT })).toMatchObject({
      blocked: undefined,
      existingClaim: { status: "flagged" },
    });
    expect(sendEmail.mock.calls.at(-1)![0].html).toContain("Send the bank receipt.");

    expect(await claimant().submit(plain)).toMatchObject({ autoApproved: false, needsReview: true });
    expect(await onProfile(CLAIMANT)).toBe(0);
    expect((await storedClaim()).adminNotes).toContain("uploads/shot.png");
  });

  it("keeps everybody else away from a claim", async () => {
    await claimant().submit(custom);
    const theirs = { ...custom, email: emailOf(STRANGER), baseWalletAddress: "0x2222222222222222222222222222222222222222" };
    await expect(caller(STRANGER).seedsClaims.submit(theirs)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller(null).seedsClaims.submit({ ...plain, email: emailOf(CLAIMANT) })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect((await storedClaim()).baseWalletAddress).toBe(custom.baseWalletAddress);

    // A stranger learns there is a claim, and nothing about whose it is.
    const seen = JSON.stringify(await caller(STRANGER).seedsClaims.lookup({ seedsAccount: ACCOUNT }));
    expect(seen).toContain("Someone else has already filed");
    expect(seen).not.toContain(emailOf(CLAIMANT));
    expect(seen).not.toContain(custom.baseWalletAddress);
  });

  it("needs an account, a reason and proof before it takes a custom claim", async () => {
    await expect(caller(null).seedsClaims.submit(custom)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(claimant().submit({ ...custom, disputeReason: "  " })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(claimant().submit({ ...custom, evidenceUrls: undefined })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      claimant().submit({ ...custom, evidenceUrls: JSON.stringify(["javascript:alert(1)"]) }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await storedClaim()).toBeUndefined();
  });

  it("asks the reviewer to look again when the claim changed under them", async () => {
    await claimant().submit(custom);
    const { id } = await storedClaim();
    await expect(
      admin().adminReview({ claimId: id, status: "approved", expectedUpdatedAt: new Date("2020-01-01T00:00:00Z") }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await storedClaim()).toMatchObject({ status: "pending" });
    expect(await onProfile(CLAIMANT)).toBe(0);
  });

  it("tells two versions sent in the same second apart", async () => {
    await claimant().submit(custom);
    const opened = (await admin().adminList({ search: ACCOUNT })).claims[0];
    await claimant().submit({ ...custom, claimedUsdAmount: 900_000 });
    await expect(
      admin().adminReview({ claimId: opened.id, status: "approved", expectedUpdatedAt: opened.updatedAt }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await onProfile(CLAIMANT)).toBe(0);
  });

  it("takes a credit back when it lands just after a denial", async () => {
    const { settleSeedsClaim } = await import("./lib/seedsClaimLedger");
    await claimant().submit(custom);
    const { id } = await storedClaim();
    await admin().adminReview({ claimId: id, status: "denied" });
    const late = await settleSeedsClaim({ claimId: id, userId: CLAIMANT, targetRegen: 500, description: "late" });
    expect(late.moved).toBe(0);
    expect(await onProfile(CLAIMANT)).toBe(0);
  });

  it("pays once when two reviewers approve at the same moment", async () => {
    await claimant().submit(custom);
    const { id } = await storedClaim();
    await Promise.allSettled([
      admin().adminReview({ claimId: id, status: "approved" }),
      admin().adminReview({ claimId: id, status: "approved" }),
    ]);
    expect(await onProfile(CLAIMANT)).toBe(Math.round(2500.5 * rate));
    expect(await storedClaim()).toMatchObject({ status: "approved" });
  });

  it("lets an admin open a denied account to its real owner, whose claim a person reads", async () => {
    await claimant().submit(plain);
    const { id } = await storedClaim();
    await expect(admin().adminRelease({ claimId: id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await admin().adminReview({ claimId: id, status: "denied" });
    await admin().adminRelease({ claimId: id });

    const sent = await caller(STRANGER).seedsClaims.submit({ ...plain, email: emailOf(STRANGER) });
    expect(sent).toMatchObject({ autoApproved: false, needsReview: true });
    await admin().adminReview({ claimId: id, status: "approved" });
    expect(await onProfile(STRANGER)).toBe(1000 * rate);
    expect(await onProfile(CLAIMANT)).toBe(0);
    expect((await storedClaim()).adminNotes).toContain(emailOf(CLAIMANT));
  });

  it("counts only approved claims as committed", async () => {
    const before = (await admin().adminStats()).totalRegenCommitted;
    await claimant().submit(custom);
    expect((await admin().adminStats()).totalRegenCommitted).toBe(before);
  });

  it("keeps the admin half to admins", async () => {
    await expect(claimant().adminList({})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(claimant().adminReview({ claimId: 1, status: "approved" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(claimant().adminRelease({ claimId: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
