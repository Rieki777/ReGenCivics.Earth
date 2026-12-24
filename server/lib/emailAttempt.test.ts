import { describe, expect, it } from "vitest";
import { addressRefused, providerAccepted, scheduledEmailNextStatus } from "./emailAttempt";
import { matchLedgerAction, pairFollowUp } from "../jobs/needsOffersMatcher";

describe("providerAccepted", () => {
  it("accepts only a non-empty Resend id", () => {
    expect(providerAccepted({ id: "msg_1" })).toBe(true);
    expect(providerAccepted({ id: null })).toBe(false);
    expect(providerAccepted({ id: "" })).toBe(false);
    expect(providerAccepted(null)).toBe(false);
    expect(providerAccepted(true as never)).toBe(false);
  });
});

describe("addressRefused", () => {
  it("is about the address only when the provider names it", () => {
    const malformed = "Invalid `to` field. The email address needs to follow the `email@example.com` or `Name <email@example.com>` format.";
    expect(addressRefused({ statusCode: 422, name: "validation_error", message: malformed })).toBe(true);
  });

  it.each([
    ["its limit", { statusCode: 429, name: "rate_limit_exceeded", message: "Too many requests" }],
    ["its own fault", { statusCode: 500, name: "application_error", message: "Could not deliver `to` the queue" }],
    ["a timeout", { statusCode: null, name: "application_error", message: "Unable to fetch data" }],
    ["our sending domain", { statusCode: 403, name: "validation_error", message: "The regencivics.earth domain is not verified" }],
    ["our from line", { statusCode: 422, name: "validation_error", message: "Invalid `from` field. The email address needs to follow the format." }],
    ["nothing", undefined],
  ])("is false for %s", (_what, error) => {
    expect(addressRefused(error)).toBe(false);
  });
});

describe("scheduledEmailNextStatus", () => {
  it("leaves a rate-limited row pending and treats hold or a missing id as failed", () => {
    expect(scheduledEmailNextStatus({ id: null, status: "rate_limited" })).toBe("pending");
    expect(scheduledEmailNextStatus({ id: null, status: "held" })).toBe("failed");
    expect(scheduledEmailNextStatus({ id: null, status: "provider_error" })).toBe("failed");
    expect(scheduledEmailNextStatus({ id: "msg_1", status: "sent" })).toBe("sent");
  });
});

describe("matchLedgerAction", () => {
  it("releases a pair when neither side was accepted", () => {
    expect(matchLedgerAction({ id: null }, { id: null })).toBe("release");
    expect(matchLedgerAction(null, undefined)).toBe("release");
  });

  it("keeps a pair when at least one side was accepted", () => {
    expect(matchLedgerAction({ id: "msg_a" }, { id: null })).toBe("keep");
    expect(matchLedgerAction({ id: null }, { id: "msg_b" })).toBe("keep");
  });
});

describe("pairFollowUp", () => {
  it("treats both accepted ids as finished", () => {
    expect(pairFollowUp({ needResendId: "msg_a", offerResendId: "msg_b", emailSentAt: null })).toBe("complete");
  });

  it("treats a stamped row with no side ids as already finished", () => {
    expect(pairFollowUp({ needResendId: null, offerResendId: null, emailSentAt: new Date("2026-01-01") })).toBe("complete");
  });

  it("retries only the side that has no id", () => {
    expect(pairFollowUp({ needResendId: "msg_a", offerResendId: null, emailSentAt: null })).toBe("retry_offer");
    expect(pairFollowUp({ needResendId: null, offerResendId: "msg_b", emailSentAt: null })).toBe("retry_need");
    expect(pairFollowUp({ needResendId: "msg_a", offerResendId: "", emailSentAt: null })).toBe("retry_offer");
  });

  it("leaves a historical unstamped row alone", () => {
    expect(pairFollowUp({ needResendId: null, offerResendId: null, emailSentAt: null })).toBe("leave");
  });
});
