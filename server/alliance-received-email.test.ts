/**
 * The "Application received" email an Alliance Partner applicant gets, sent
 * through the real submit procedure with no database behind it. What it says
 * an approval brings has to match what an approval sends, which changes while
 * the Interoperability Circle is on a break (server/lib/allianceApproval.ts).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emailText } from "./test-fixtures/emailText";

const application = {
  id: 9,
  userId: 90,
  status: "draft",
  contactEmail: "ana@example.com",
  contactName: "Ana",
  organizationName: "Seed <Commons>",
  roles: '["Funding"]',
  supportDescription: "We run a flow fund for land projects.",
  tools: null,
};

const h = vi.hoisted(() => ({ paused: async () => false as boolean }));
const sendEmail = vi.fn();

vi.mock("./db", () => {
  const answering = (result: unknown) => {
    const node: Record<string, unknown> = {};
    for (const m of ["from", "where", "orderBy", "limit", "set", "values"]) node[m] = () => node;
    node.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return node;
  };
  const fake = {
    select: () => answering([{ ...application }]),
    update: () => answering([{ affectedRows: 1 }]),
    insert: () => answering([{ insertId: 1 }]),
  };
  return { getDb: async () => fake };
});
vi.mock("./_core/email", () => ({
  sendEmail: (...args: unknown[]) => sendEmail(...args),
  toAbsoluteUrl: (path: string) => `https://regencivics.earth${path}`,
}));
vi.mock("./_core/notification", () => ({ notifyOwner: async () => true }));
vi.mock("./lib/toolLibrary", () => ({ applicationTools: async () => [], syncApplicationTools: async () => [] }));
vi.mock("./lib/tierDetector", () => ({ declarePath: async () => undefined }));
vi.mock("./lib/interopCircle", () => ({ isCirclePaused: () => h.paused() }));

const { allianceApplicationsRouter } = await import("./routes/allianceApplications");

let applicant = 90;
/** A new person each time, so the six-a-minute limit on sending never answers. */
const submit = () =>
  allianceApplicationsRouter
    .createCaller({ user: { id: ++applicant, email: "ana@example.com", role: "user" }, authMethod: "legacy", req: { headers: {} }, res: {} } as never)
    .submit();

beforeEach(() => {
  h.paused = async () => false;
  sendEmail.mockReset().mockResolvedValue({ id: "e1", status: "sent" });
});

/** The letter that went out, as someone reads it. */
const letter = () => {
  expect(sendEmail).toHaveBeenCalledTimes(1);
  const mail = sendEmail.mock.calls[0][0];
  expect(mail.template).toBe("alliance_application_received");
  return emailText(mail.html);
};

describe("the Application received email", () => {
  it("while the Circle runs, says an approval brings the vote and the calls", async () => {
    await submit();
    expect(letter()).toContain(
      "When it is approved, we email you how to vote for the Interoperability Circle's weekly call time and how to join the calls. Until then you can change anything in your application.",
    );
  });

  it("while the Circle is on a break, says so and promises no vote and no calls", async () => {
    h.paused = async () => true;
    await submit();
    const text = letter();
    expect(text).toContain("When it is approved, we email you. Until then you can change anything in your application.");
    expect(text).toContain("The Interoperability Circle's calls are paused for now.");
    expect(text).not.toMatch(/\bvote\b|join the calls/i);
  });

  it("keeps the application sent when the break cannot be read", async () => {
    h.paused = async () => { throw new Error("database down"); };
    await expect(submit()).resolves.toMatchObject({ ok: true, alreadySent: false, status: "submitted" });
  });

  it("uses no em dash and escapes the organization's name", async () => {
    for (const paused of [true, false]) {
      sendEmail.mockClear();
      h.paused = async () => paused;
      await submit();
      const { html, subject } = sendEmail.mock.calls[0][0];
      expect(subject + html).not.toContain(String.fromCharCode(0x2014));
      expect(html).not.toContain("<Commons>");
    }
  });
});
