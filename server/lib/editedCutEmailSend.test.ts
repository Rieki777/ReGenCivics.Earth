/**
 * The recording letters offer the vote on call times while Season Two is
 * taking votes, and leave it out otherwise: during a pause, once every week
 * has run, and when the site cannot tell. The page the link opens has no vote
 * then.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emailText } from "../test-fixtures/emailText";

const recording = {
  id: 40,
  title: "Week 1: Selection Day",
  youtubeUrl: "https://www.youtube.com/watch?v=aaaaaaaaaaa",
  youtubeVideoId: "aaaaaaaaaaa",
  editedYoutubeUrl: "https://www.youtube.com/watch?v=bbbbbbbbbbb",
  editedYoutubeVideoId: "bbbbbbbbbbb",
  editedCutMatch: null,
  aiSummary: "Projects shared what they are building.",
  overview: null,
  descriptionChaptersJson: null,
  chaptersJson: null,
};

const h = vi.hoisted(() => ({ rows: [] as unknown[], paused: async () => false as boolean }));
const sendEmail = vi.fn();

vi.mock("../db", () => {
  const answering = (result: unknown) => {
    const node: Record<string, unknown> = {};
    for (const m of ["from", "where", "orderBy", "limit", "set", "values"]) node[m] = () => node;
    node.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return node;
  };
  // The session rows have a week, and the recording is read whole.
  const fake = {
    select: (columns?: object) => answering(!columns ? [recording] : "week" in columns ? h.rows : []),
    update: () => answering(undefined),
    insert: () => answering(undefined),
  };
  return { getDb: async () => fake, getSiteSetting: async () => null, setSiteSetting: async () => undefined };
});
vi.mock("./livePause", () => ({ isSeriesPaused: () => h.paused() }));
vi.mock("../_core/email", () => ({
  APP_BASE_URL: "https://regencivics.earth",
  sendEmail: (...args: unknown[]) => sendEmail(...args),
}));
vi.mock("./recordingMailGate", () => ({
  guardRecordingSubscriberMail: async (opts: { send: () => Promise<object> }) => ({ ...(await opts.send()), sent: true, held: null }),
}));
vi.mock("./recapForEmail", () => ({ loadRecapDigest: async () => ({ gist: [], insights: [], steps: [] }) }));
vi.mock("../emailTracking", () => ({ emailsAcceptedForInquiry: async () => new Set<string>() }));
vi.mock("./emailPrefs", () => ({
  audienceForTopic: async () => [{ email: "ana@example.com" }],
  managePreferencesUrl: async () => "https://regencivics.earth/email-preferences?token=t",
}));
vi.mock("./pacedEmail", () => ({
  sendPacedEmails: async (opts: { recipients: string[]; sendOne: (email: string) => Promise<unknown> }) => {
    for (const email of opts.recipients) await opts.sendOne(email);
    return { accepted: opts.recipients.length, dropped: 0 };
  },
}));
vi.mock("./youtubeDescription", () => ({ chaptersForSend: async () => ({ chapters: [], fromDescription: false }) }));

const { sendEditedRecordingEmail, sendSessionNotesEmail } = await import("./editedCutEmailSend");

const week = (n: number, start: string, status = "completed") => ({
  id: 100 + n, week: n, title: `Week ${n}`, startTime: new Date(start), endTime: null, status, manualOverride: 0,
});
const WEEK_1 = week(1, "2026-09-26T18:00:00Z");
const EVERY_WEEK = Array.from({ length: 13 }, (_, i) => week(i + 1, new Date(Date.UTC(2026, 8, 26 + i * 7, 18)).toISOString()));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-05T18:00:00Z") });
  h.rows = [WEEK_1];
  h.paused = async () => false;
  sendEmail.mockReset().mockResolvedValue({ id: "e1", status: "sent" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const letters: Array<[string, () => Promise<unknown>]> = [
  ["edited recording", () => sendEditedRecordingEmail(recording.id)],
  ["session notes", () => sendSessionNotesEmail(recording)],
];

describe.each(letters)("the %s letter", (_name, send) => {
  /** The letter that went out, as someone reads it. */
  async function letter() {
    await send();
    expect(sendEmail).toHaveBeenCalledTimes(1);
    return emailText(sendEmail.mock.calls[0][0].html);
  }
  const VOTE = "Vote on call times [https://regencivics.earth/season-schedule]";

  it("offers the vote with sessions ahead", async () => {
    h.rows = [WEEK_1, week(2, "2027-01-13T18:00:00Z", "upcoming")];
    expect(await letter()).toContain(VOTE);
  });

  it("offers the vote between dates", async () => {
    expect(await letter()).toContain(VOTE);
  });

  it.each([
    ["during a pause", () => { h.paused = async () => true; }],
    ["once every week has run", () => { h.rows = EVERY_WEEK; }],
    ["when it cannot tell", () => { h.paused = async () => { throw new Error("no answer"); }; }],
  ])("leaves the vote out %s, and still goes", async (_when, arrange) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    arrange();
    const text = await letter();
    expect(text).toContain("Manage email preferences");
    expect(text).not.toMatch(/vote|season-schedule/i);
  });
});
