import { describe, expect, it } from "vitest";
import {
  appendClaimNote,
  canAutoApprove,
  nextVersionAt,
  claimAccess,
  isReleased,
  type ExistingClaim,
} from "./seedsClaimRules";
import { seedsClaimDecisionMail } from "./seedsClaimMail";

const owner = { id: 5, email: "carol@example.com" };
const stranger = { id: 9, email: "mallory@example.com" };
const claim = (over: Partial<ExistingClaim> = {}): ExistingClaim => ({
  status: "approved",
  isDispute: false,
  userId: 5,
  email: "carol@example.com",
  ...over,
});

describe("claimAccess", () => {
  it("lets anyone file for an account with no claim", () => {
    expect(claimAccess(null, null)).toEqual({ ok: true });
    expect(claimAccess(null, stranger)).toEqual({ ok: true });
  });

  it("lets only the person who filed change a claim", () => {
    // A SEEDS account name is public, and until ADR-86 that was all it took to
    // replace the wallet on somebody else's claim.
    expect(claimAccess(claim(), owner)).toEqual({ ok: true });
    expect(claimAccess(claim(), stranger)).toMatchObject({ ok: false, reason: "other_owner" });
    expect(claimAccess(claim(), null)).toMatchObject({ ok: false, reason: "sign_in" });
  });

  it("trusts the account over the email once a claim has one", () => {
    expect(claimAccess(claim({ email: stranger.email }), stranger)).toMatchObject({ ok: false });
  });

  it("matches a claim sent signed out by its email", () => {
    const signedOut = claim({ userId: null, status: "pending" });
    expect(claimAccess(signedOut, { id: 77, email: " Carol@Example.com " })).toEqual({ ok: true });
    expect(claimAccess(signedOut, { id: 77, email: null })).toMatchObject({ ok: false });
  });

  it("never matches two missing emails", () => {
    expect(claimAccess(claim({ userId: null, email: "" }), { id: 77, email: "" })).toMatchObject({ ok: false });
  });

  it("closes a denied account to everyone, the person who filed included", () => {
    for (const viewer of [owner, stranger, null]) {
      expect(claimAccess(claim({ status: "denied" }), viewer)).toMatchObject({ ok: false, reason: "closed" });
    }
  });

  it("takes claims through December 31, 2028 everywhere, then stops", () => {
    // 11:30 pm that day in Baker Island time (UTC-12), the last place it ends.
    const lastHour = new Date("2029-01-01T11:30:00Z");
    const after = new Date("2029-01-01T12:00:00Z");
    const released = claim({ status: "denied", userId: null, email: "" });
    for (const [existing, viewer] of [
      [null, null],
      [null, stranger],
      [claim(), owner],
      [claim({ status: "pending", isDispute: true }), owner],
      [released, stranger],
    ] as const) {
      expect(claimAccess(existing, viewer, lastHour)).toEqual({ ok: true });
      expect(claimAccess(existing, viewer, after)).toMatchObject({
        ok: false,
        reason: "closed",
        message: expect.stringContaining("closed on December 31, 2028"),
      });
    }
  });

  it("still takes the proof we asked for after the last day, from its owner only", () => {
    const after = new Date("2029-03-01T00:00:00Z");
    expect(claimAccess(claim({ status: "flagged" }), owner, after)).toEqual({ ok: true });
    expect(claimAccess(claim({ status: "flagged" }), stranger, after)).toMatchObject({ reason: "other_owner" });
    expect(claimAccess(claim({ status: "denied" }), owner, after)).toMatchObject({
      message: expect.stringContaining("reviewed and denied"),
    });
  });

  it("reopens a denied account an admin released", () => {
    const released = claim({ status: "denied", userId: null, email: "" });
    expect(isReleased(released)).toBe(true);
    expect(claimAccess(released, stranger)).toEqual({ ok: true });
  });

  it("keeps a claim open to its owner while more proof is asked for", () => {
    expect(claimAccess(claim({ status: "flagged" }), owner)).toEqual({ ok: true });
  });
});

describe("nextVersionAt", () => {
  const at = (iso: string) => new Date(iso);
  it("keeps whole seconds, as the column does", () => {
    expect(nextVersionAt(null, at("2026-12-22T10:00:00.900Z"))).toEqual(at("2026-12-22T10:00:00Z"));
    expect(nextVersionAt(at("2026-12-22T09:00:00Z"), at("2026-12-22T10:00:00.900Z"))).toEqual(at("2026-12-22T10:00:00Z"));
  });
  it("moves on when two versions land in one second, or the clock went back", () => {
    expect(nextVersionAt(at("2026-12-22T10:00:00Z"), at("2026-12-22T10:00:00.900Z"))).toEqual(at("2026-12-22T10:00:01Z"));
    expect(nextVersionAt(at("2026-12-22T10:00:05Z"), at("2026-12-22T10:00:00Z"))).toEqual(at("2026-12-22T10:00:06Z"));
  });
});

describe("canAutoApprove", () => {
  const exact = { isDispute: false, claimedUsdAmount: 100, maxClaimableUsd: 100, signedIn: true, existing: null };

  it("approves a signed-in claim for exactly what we have on record", () => {
    expect(canAutoApprove(exact)).toBe(true);
    expect(canAutoApprove({ ...exact, existing: claim() })).toBe(true);
    expect(canAutoApprove({ ...exact, existing: claim({ status: "pending" }) })).toBe(true);
  });

  it.each([
    ["a custom claim", { isDispute: true }],
    ["a signed-out claim", { signedIn: false }],
    ["an amount that differs from the records", { claimedUsdAmount: 99 }],
    ["an account with no records", { claimedUsdAmount: 0, maxClaimableUsd: 0 }],
    ["a claim that was custom before", { existing: claim({ status: "pending", isDispute: true }) }],
    ["a claim we asked more proof on", { existing: claim({ status: "flagged" }) }],
    ["a released account", { existing: claim({ status: "denied", userId: null, email: "" }) }],
  ])("leaves %s for a person", (_, over) => {
    expect(canAutoApprove({ ...exact, ...over })).toBe(false);
  });
});

describe("appendClaimNote", () => {
  const at = new Date("2026-12-22T18:30:00Z");

  it("adds under what is there", () => {
    const first = appendClaimNote(null, "Filed.", at);
    expect(first).toBe("[2026-12-22 18:30 UTC] Filed.");
    expect(appendClaimNote(first, "Denied.", at)).toBe(`${first}\n[2026-12-22 18:30 UTC] Denied.`);
  });

  it("keeps the newest lines when it runs long", () => {
    const long = appendClaimNote("x".repeat(20_000), "The latest.", at);
    expect(long.length).toBeLessThanOrEqual(12_000);
    expect(long.endsWith("The latest.")).toBe(true);
  });
});

describe("seedsClaimDecisionMail", () => {
  const base = {
    seedsAccount: "carolaccount",
    claimedUsdAmount: 1500,
    regenAmount: 15000,
    credited: true,
    reversed: 0,
    claimUrl: "https://regencivics.earth/claim-seeds",
    profileUrl: "https://regencivics.earth/profile",
    connectUrl: "https://regencivics.earth/connect",
  };

  it("tells an approved claimant where the tokens are", () => {
    const mail = seedsClaimDecisionMail({ ...base, decision: "approved" });
    expect(mail.html).toContain("15,000 $ReGen");
    expect(mail.html).toContain(base.profileUrl);
    const signedOut = seedsClaimDecisionMail({ ...base, decision: "approved", credited: false });
    expect(signedOut.html).toContain("Sign in with this email address");
    expect(signedOut.html).not.toContain("on your ReGen Civics profile now");
  });

  it("says a denial covers the purchases on record and what was taken back", () => {
    const mail = seedsClaimDecisionMail({ ...base, decision: "denied", reversed: 12000 });
    expect(mail.html).toContain("including the purchases we had on record");
    expect(mail.html).toContain("12,000 $ReGen");
    expect(mail.html).toContain(base.connectUrl);
  });

  it("escapes what the reviewer typed", () => {
    const mail = seedsClaimDecisionMail({ ...base, decision: "flagged", message: "<img src=x onerror=alert(1)>" });
    expect(mail.html).not.toContain("<img");
    expect(mail.html).toContain("Add more proof");
  });
});
