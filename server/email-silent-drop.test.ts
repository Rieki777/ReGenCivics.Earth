import { beforeEach, describe, expect, it, vi } from "vitest";

const resendSend = vi.hoisted(() => vi.fn());
const writeEmailAttempt = vi.hoisted(() => vi.fn().mockResolvedValue([11]));

vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(() => ({
    emails: { send: (...args: unknown[]) => resendSend(...args) },
  })),
}));

vi.mock("./emailTracking", () => ({
  writeEmailAttempt: (...args: unknown[]) => writeEmailAttempt(...args),
  signTrackedUrl: (url: string) => url,
}));

import { __emailRateLimitsForTests, sendEmail } from "./_core/email";

describe("sendEmail records drops and does not burn the cap", () => {
  beforeEach(() => {
    __emailRateLimitsForTests.reset();
    __emailRateLimitsForTests.setStartupWindow(false);
    writeEmailAttempt.mockClear();
    resendSend.mockReset();
    resendSend.mockResolvedValue({ data: { id: "msg_ok" }, error: null });
    delete process.env.EMAIL_HOLD;
  });

  it("writes a blocked row when the startup cap drops the send", async () => {
    __emailRateLimitsForTests.setStartupWindow(true);
    __emailRateLimitsForTests.record(5);
    const before = __emailRateLimitsForTests.counts();

    const result = await sendEmail({
      to: "dropped@example.com",
      subject: "Should not send",
      html: "<p>no</p>",
      template: "probe",
    });

    expect(result).toMatchObject({ id: null, status: "rate_limited" });
    expect(resendSend).not.toHaveBeenCalled();
    expect(writeEmailAttempt).toHaveBeenCalledWith(expect.objectContaining({
      status: "blocked",
      template: "probe",
    }));
    expect(__emailRateLimitsForTests.counts()).toEqual(before);
  });

  it("does not count a provider error against the hour", async () => {
    resendSend.mockResolvedValueOnce({ data: null, error: { message: "rejected" } });
    const result = await sendEmail({
      to: "dropped@example.com",
      subject: "Provider said no",
      html: "<p>no</p>",
      template: "probe",
    });
    expect(result).toMatchObject({ id: null, status: "provider_error" });
    const statuses = writeEmailAttempt.mock.calls.map((call) => (call[0] as { status: string }).status);
    expect(statuses).toEqual(["queued", "failed"]);
    expect(__emailRateLimitsForTests.counts().hour).toBe(0);
  });

  // A letter the provider took, whose answer was lost, was sent again at every try (review, 2026-12-23).
  describe("a letter with a key", () => {
    const letter = { to: "ada@example.com", subject: "Back", html: "<p>yes</p>", template: "live_sessions_back", idempotencyKey: "live_sessions_back/season2/7/abc" };
    const logged = () => writeEmailAttempt.mock.calls.map((call) => (call[0] as { status: string }).status);

    it("goes with its key, which the provider takes once", async () => {
      await sendEmail(letter);
      expect(resendSend).toHaveBeenCalledWith(expect.objectContaining({ to: ["ada@example.com"] }), { idempotencyKey: letter.idempotencyKey });
      const { idempotencyKey: _key, ...plain } = letter;
      await sendEmail(plain);
      expect(resendSend.mock.calls[1]).toHaveLength(1);
    });

    it("counts as sent when the provider has had it from an earlier try, and not against the hour", async () => {
      resendSend.mockResolvedValueOnce({ data: null, error: { statusCode: 409, name: "invalid_idempotent_request", message: "Same idempotency key used with a different request payload." } });
      expect(await sendEmail(letter)).toMatchObject({ id: letter.idempotencyKey, status: "sent" });
      expect(logged()).toEqual(["queued", "sent"]);
      expect(__emailRateLimitsForTests.counts().hour).toBe(0);
    });

    it("is asked about again when the earlier try is still being worked on", async () => {
      resendSend.mockResolvedValueOnce({ data: null, error: { statusCode: 409, name: "concurrent_idempotent_requests", message: "Another request with this key is in progress." } });
      expect(await sendEmail(letter)).toMatchObject({ id: null, status: "provider_error" });
      expect(logged()).toEqual(["queued", "failed"]);
    });
  });

  it("says when the provider refused the address itself", async () => {
    resendSend.mockResolvedValueOnce({
      data: null,
      error: { statusCode: 422, name: "validation_error", message: "Invalid `to` field. The email address needs to follow the format." },
    });
    const refused = await sendEmail({ to: "nobody@", subject: "Hello", html: "<p>no</p>" });
    expect(refused).toMatchObject({ id: null, status: "provider_error", addressRefused: true });

    resendSend.mockResolvedValueOnce({ data: null, error: { statusCode: 500, message: "Internal error" } });
    const fault = await sendEmail({ to: "ada@example.com", subject: "Hello", html: "<p>no</p>" });
    expect(fault.addressRefused).toBeUndefined();
  });

  it("treats a provider 429 as rate_limited and does not burn the hour", async () => {
    resendSend.mockResolvedValueOnce({ data: null, error: { statusCode: 429, message: "Too many requests" } });
    const result = await sendEmail({
      to: "limited@example.com",
      subject: "Slow down",
      html: "<p>no</p>",
      template: "probe",
    });
    expect(result).toMatchObject({ id: null, status: "rate_limited" });
    const statuses = writeEmailAttempt.mock.calls.map((call) => (call[0] as { status: string }).status);
    expect(statuses).toEqual(["queued", "blocked"]);
    expect(__emailRateLimitsForTests.counts().hour).toBe(0);
  });

  it("counts the hour only after Resend accepts", async () => {
    const result = await sendEmail({
      to: "ok@example.com",
      subject: "Hello",
      html: "<p>yes</p>",
    });
    expect(result.id).toBe("msg_ok");
    expect(result.status).toBe("sent");
    expect(__emailRateLimitsForTests.counts().hour).toBe(1);
  });

  it("records a hold and does not call Resend", async () => {
    process.env.EMAIL_HOLD = "true";
    const result = await sendEmail({
      to: "held@example.com",
      subject: "Held",
      html: "<p>hold</p>",
    });
    expect(result).toMatchObject({ id: null, status: "held" });
    expect(resendSend).not.toHaveBeenCalled();
    expect(writeEmailAttempt).toHaveBeenCalledWith(expect.objectContaining({ status: "held" }));
  });
});
