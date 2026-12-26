import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A fake database: every select resolves to the next queued result, every
// update reports the queued affectedRows, inserts are recorded.
const selects: unknown[][] = [];
const updates: number[] = [];
const inserts: unknown[] = [];

function chain(result: () => unknown) {
  const node: Record<string, unknown> = {};
  for (const m of ["from", "where", "leftJoin", "orderBy", "limit", "set"]) node[m] = () => node;
  node.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
    try { return Promise.resolve(result()).then(resolve, reject); } catch (e) { return reject(e); }
  };
  return node;
}

/**
 * The Season's session rows. With the pause switch they are all a letter has
 * to go on, so every state below is set up from these two and the date.
 */
let seasonRows: unknown[] = [];
/** Set to make the read of those rows fail, the way a dropped connection does. */
let seasonReadFails = false;

const fakeDb = {
  select: (columns?: object) => chain(() => {
    if (!columns || !("week" in columns)) return selects.shift() ?? [];
    if (seasonReadFails) throw new Error("connection lost");
    return seasonRows;
  }),
  update: () => chain(() => [{ affectedRows: updates.shift() ?? 1 }]),
  insert: () => ({ values: (v: unknown) => { inserts.push(v); return Promise.resolve(); } }),
};

const app = {
  id: 7,
  userId: 70,
  status: "approved",
  projectName: "Riverbend <Farm>",
  location: "Oregon",
  contactEmail: "steward@example.com",
  contactName: "Sam",
  projectType: "mature",
  landStatus: "owned",
  vision: "v",
  regenerativePractices: "r",
  governanceApproach: "g",
  communityEngagement: "c",
  teamDescription: "t",
  teamSize: 3,
  fundingNeeds: "f",
};

const sendEmail = vi.fn();
const createForumPost = vi.fn();

/** The read of the whole application, after its status has changed. */
const getApplicationById = vi.fn();

vi.mock("../db", () => ({
  getDb: async () => fakeDb,
  getApplicationById: (...args: unknown[]) => getApplicationById(...args),
  logAdminAction: vi.fn(async () => undefined),
  listForumCategories: vi.fn(async () => [{ id: 3, slug: "land-projects", name: "Land Projects" }]),
  createForumCategory: vi.fn(async () => 3),
  createForumPost: (...args: unknown[]) => createForumPost(...args),
}));
vi.mock("../_core/email", () => ({
  sendEmail: (...args: unknown[]) => sendEmail(...args),
  toAbsoluteUrl: (path: string) => `https://regencivics.earth${path}`,
}));
vi.mock("../_core/notification", () => ({ notifyOwner: vi.fn(async () => true) }));
vi.mock("./team-user", () => ({ getOrCreateTeamUserId: async () => 1, LAND_PROJECTS_CATEGORY_SLUG: "land-projects" }));
// The Season 2 pause switch (Admin > Events), off unless a test turns it on.
let seasonPaused = false;
vi.mock("./livePause", () => ({ isSeriesPaused: async (series: string) => series === "season2" && seasonPaused }));
// Read beside the session rows. Holding a time here means an admin set it by hand.
const settings = new Map<string, string>();
vi.mock("./siteSettings", async (original) => ({ ...(await original<object>()), getSiteSettings: async () => settings }));
vi.mock("./tierDetector", () => ({ detectTierProgression: vi.fn(async () => undefined) }));
vi.mock("./seasonSchedule", async (original) => ({
  ...(await original<typeof import("./seasonSchedule")>()),
  moveFooterHtml: async () => "<p>footer</p>",
  sessionWhen: (d: Date) => d.toISOString(),
}));

const {
  inviteTemplates,
  isApprovalTransition,
  landInviteTemplates,
  setApplicationStatus,
  voteInviteEmail,
  voteInviteOutcomeLabel,
  VOTE_INVITE_NO_DATES_TEMPLATE,
  VOTE_INVITE_PAUSED_TEMPLATE,
  VOTE_INVITE_TEMPLATE,
} = await import("./approvalHandoff");
const { FUNDING_SAID_PUBLIC_SINCE } = await import("./public-projects");
const { emailText } = await import("../test-fixtures/emailText");
const { LIVE_PAUSE_NOTICE } = await import("@shared/livePause");
type SeasonPhase = import("@shared/seasonProgress").SeasonPhase;

const week = (n: number, start: string, status = "completed") => ({
  id: 100 + n,
  week: n,
  title: `Week ${n}: Village life`,
  startTime: new Date(start),
  endTime: new Date(Date.parse(start) + 2 * 3_600_000),
  status,
  manualOverride: 0,
});
/** The six weeks of Season Two that ran. */
const RAN = [
  "2026-09-26T18:00:00Z", "2026-10-07T17:00:00Z", "2026-10-14T17:00:00Z",
  "2026-10-21T17:00:00Z", "2026-10-28T17:00:00Z", "2026-11-04T18:00:00Z",
].map((start, i) => week(i + 1, start));
/** The seven the pause cancelled, on the days they were planned for. The last is December 23. */
const NEVER_MET = Array.from({ length: 7 }, (_, i) =>
  week(i + 7, new Date(Date.UTC(2026, 10, 11 + i * 7, 18)).toISOString(), "cancelled"));

/** December 26 is when the last planned week is over, whether or not it met. */
const BEFORE_THE_PLAN_ENDS = "2026-12-24T18:00:00Z";
const AFTER_THE_PLAN_ENDS = "2027-01-05T18:00:00Z";
const on = (day: string) => vi.setSystemTime(new Date(day));

/** Running, two days before Week 6. */
function running() {
  on("2026-11-02T18:00:00Z");
  seasonPaused = false;
  seasonRows = [...RAN.slice(0, 5), week(6, "2026-11-04T18:00:00Z", "upcoming"), week(7, "2026-11-11T18:00:00Z", "upcoming")];
}

async function approve() {
  selects.push([{ status: "submitted" }], [], []); // status read, thread lookup, invite lookup
  const res = await setApplicationStatus({ id: 7, status: "approved", adminUserId: 1 });
  expect(res.handoff?.invite).toBe("sent");
  const mail = sendEmail.mock.calls[0][0];
  return { subject: mail.subject as string, template: mail.template as string, html: mail.html as string, text: emailText(mail.html) };
}

beforeEach(() => {
  selects.length = 0;
  updates.length = 0;
  inserts.length = 0;
  seasonReadFails = false;
  settings.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  running();
  sendEmail.mockReset().mockResolvedValue({ id: "e1", status: "sent" });
  createForumPost.mockReset().mockResolvedValue(1);
  getApplicationById.mockReset().mockImplementation(async () => ({ ...app }));
});
afterEach(() => { vi.useRealTimers(); });

describe("isApprovalTransition", () => {
  it("is an approval only when the project moves into approved or active from outside", () => {
    expect(isApprovalTransition("submitted", "approved")).toBe(true);
    expect(isApprovalTransition("under_review", "active")).toBe(true);
    expect(isApprovalTransition("approved", "active")).toBe(false);
    expect(isApprovalTransition("active", "approved")).toBe(false);
    expect(isApprovalTransition("approved", "rejected")).toBe(false);
    expect(isApprovalTransition(null, "approved")).toBe(true);
  });
});

describe("setApplicationStatus", () => {
  it("runs the handoff once on approval: thread created, invite sent", async () => {
    selects.push([{ status: "submitted" }], [], []); // status read, invite lookup, thread lookup
    const res = await setApplicationStatus({ id: 7, status: "approved", adminUserId: 1 });
    expect(res.changed).toBe(true);
    expect(res.handoff).toEqual({ thread: "created", invite: "sent" });
    expect(createForumPost).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const mail = sendEmail.mock.calls[0][0];
    expect(mail.template).toBe("land_project_vote_invite");
    expect(mail.inquiryType).toBe("application");
    expect(mail.inquiryId).toBe(7);
  });

  it("the thread says no more about money, and leads to no more, than the map and the feed", async () => {
    const threadFor = async (row: object) => {
      selects.push([{ status: "submitted" }], [], []);
      createForumPost.mockClear();
      getApplicationById.mockImplementation(async () => ({ ...app, fundingNeeds: "40,000 for a well", currentFunding: "PRIVATE pension", ...row }));
      await setApplicationStatus({ id: 7, status: "approved", adminUserId: 1 });
      return createForumPost.mock.calls[0][0].content as string;
    };
    // Applied before the form said that funding answers are public.
    const before = await threadFor({ submittedAt: new Date("2026-10-21T00:00:00Z"), websiteUrl: "https://drive.google.com/drive/folders/PRIVATE" });
    expect(before).toContain("**Funding needs:** 40,000 for a well");
    expect(before).not.toMatch(/PRIVATE|Current funding|Not disclosed|Website/);
    // Applied after it.
    const after = await threadFor({ submittedAt: FUNDING_SAID_PUBLIC_SINCE, currentFunding: "Members' own savings", websiteUrl: "riverbend.example/farm" });
    expect(after).toContain("**Current funding:** Members' own savings\n**Funding needs:** 40,000 for a well");
    expect(after).toContain("**Website:** https://riverbend.example/farm");
    // An answer the map holds back is held back here, and an empty one leaves no label.
    const held = await threadFor({ id: 930001, fundingNeeds: "PRIVATE offer", websiteUrl: "None" });
    expect(held).not.toMatch(/PRIVATE|Funding needs|Website/);
    expect(await threadFor({ fundingNeeds: "  " })).not.toContain("Funding needs");
  });

  it("does nothing when the status is already the one asked for", async () => {
    selects.push([{ status: "approved" }]);
    const res = await setApplicationStatus({ id: 7, status: "approved", adminUserId: 1 });
    expect(res).toEqual({ previous: "approved", changed: false, handoff: null });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("skips the handoff when another admin moved the status first", async () => {
    selects.push([{ status: "submitted" }]);
    updates.push(0);
    const res = await setApplicationStatus({ id: 7, status: "approved", adminUserId: 1 });
    expect(res.changed).toBe(false);
    expect(res.handoff).toBeNull();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(createForumPost).not.toHaveBeenCalled();
  });

  it("re-approval after an Undo sends no second invite and makes no second thread", async () => {
    // Thread lookup finds the existing thread; email_logs finds the sent invite.
    selects.push([{ status: "submitted" }], [{ id: 1 }], [{ id: 7 }]);
    const res = await setApplicationStatus({ id: 7, status: "approved", adminUserId: 1 });
    expect(res.handoff).toEqual({ thread: "exists", invite: "already_sent" });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(createForumPost).not.toHaveBeenCalled();
  });

  it("a quiet approval sends no email and says so on the timeline", async () => {
    selects.push([{ status: "submitted" }], []);
    const res = await setApplicationStatus({ id: 7, status: "approved", adminUserId: 1, notify: false });
    expect(res.handoff?.invite).toBe("not_requested");
    expect(sendEmail).not.toHaveBeenCalled();
    expect(inserts).toContainEqual(expect.objectContaining({ description: "Approved without the approval letter" }));
  });

  it("carries a rate limit back to the admin instead of claiming the invite went out", async () => {
    sendEmail.mockResolvedValue({ id: null, status: "rate_limited" });
    selects.push([{ status: "submitted" }], [], []);
    const res = await setApplicationStatus({ id: 7, status: "approved", adminUserId: 1 });
    expect(res.handoff?.invite).toBe("rate_limited");
    expect(inserts).toContainEqual(expect.objectContaining({ eventType: "admin_action", description: voteInviteOutcomeLabel("rate_limited") }));
  });
});

describe("approving a project whose application cannot be read once its status has changed", () => {
  const lost = "Approval letter not sent: the site could not read what it needs to write it. Send it again in a few minutes.";
  const cannotRead: Array<[string, () => void]> = [
    ["the read fails", () => getApplicationById.mockRejectedValue(new Error("connection lost"))],
    ["there is no database to ask", () => getApplicationById.mockResolvedValue(undefined)],
  ];
  afterEach(() => { vi.restoreAllMocks(); });

  it.each(cannotRead)("when %s, keeps the approval and says the letter did not go", async (_when, breakIt) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    breakIt();
    selects.push([{ status: "submitted" }]);
    const res = await setApplicationStatus({ id: 7, status: "approved", adminUserId: 1 });
    expect(res).toEqual({ previous: "submitted", changed: true, handoff: { thread: "failed", invite: "read_failed" } });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(inserts).toContainEqual(expect.objectContaining({ eventType: "admin_action", description: lost }));
  });

  it("a quiet approval still says it was quiet, and a rejection says nothing about letters", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getApplicationById.mockRejectedValue(new Error("connection lost"));
    selects.push([{ status: "submitted" }]);
    const quietly = await setApplicationStatus({ id: 7, status: "approved", adminUserId: 1, notify: false });
    expect(quietly.handoff?.invite).toBe("not_requested");
    selects.push([{ status: "submitted" }]);
    const rejected = await setApplicationStatus({ id: 7, status: "rejected", adminUserId: 1 });
    expect(rejected).toEqual({ previous: "submitted", changed: true, handoff: null });
    expect(inserts).not.toContainEqual(expect.objectContaining({ description: lost }));
  });
});

describe("approving a project while the site cannot tell where the Season stands", () => {
  it("keeps the approval when the session rows cannot be read, and says the letter did not go", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    seasonReadFails = true;
    selects.push([{ status: "submitted" }], []);
    const res = await setApplicationStatus({ id: 7, status: "approved", adminUserId: 1 });
    expect(res).toEqual({ previous: "submitted", changed: true, handoff: { thread: "created", invite: "read_failed" } });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(inserts).toContainEqual(expect.objectContaining({
      eventType: "admin_action",
      description: "Approval letter not sent: the site could not read what it needs to write it. Send it again in a few minutes.",
    }));
    quiet.mockRestore();
  });

  // /season-schedule takes no votes in this state (takesTimeVotes), so a vote button would lead to a page without one.
  it("with no session rows, sends a welcome that leads to the status page, with no vote, session, reminder or date", async () => {
    seasonRows = [];
    const mail = await approve();
    expect(mail.subject).toBe("Riverbend <Farm> is accepted: welcome to Season Two");
    expect(mail.text).toContain("Open your status page [https://regencivics.earth/apply/status]");
    expect(mail.html).not.toContain("/season-schedule");
    expect(`${mail.subject}\n${mail.text}`).not.toMatch(/vote|reminder|every session|next session|your calendar|join the calls|on pause|dates/i);
    // The letter with the vote is owed as soon as there is a vote, dates or not.
    expect(landInviteTemplates("unknown")).toContain(mail.template);
    for (const phase of ["before", "running", "between"] as const) expect(landInviteTemplates(phase)).not.toContain(mail.template);
    expect(inserts).toContainEqual(expect.objectContaining({ eventType: "email_sent", description: expect.stringContaining("without the vote or the sessions") }));
  });
});

/** What only a running Season can say. None of it may reach someone while the calls are paused. */
const CALL_PROMISES =
  /vote for (?:your|a) (?:weekly )?call time|on the list for every session|before each one|add them to your calendar|next session is|last session|next season/i;

describe("approving a project while the calls are paused", () => {
  beforeEach(() => {
    seasonPaused = true;
    seasonRows = [...RAN, ...NEVER_MET];
  });

  // The Season has not finished, whatever its planned dates do.
  it.each([BEFORE_THE_PLAN_ENDS, AFTER_THE_PLAN_ENDS])("on %s sends the welcome with the recordings, and no vote, call or calendar", async (day) => {
    on(day);
    const mail = await approve();
    // Its own template: the vote invite is still owed once the calls are back.
    expect(mail.template).toBe(VOTE_INVITE_PAUSED_TEMPLATE);
    expect(sendEmail.mock.calls[0][0].inquiryId).toBe(7);
    expect(`${mail.subject}\n${mail.text}`).not.toMatch(CALL_PROMISES);
    expect(mail.text).toContain(LIVE_PAUSE_NOTICE.heading);
    expect(mail.text).toContain(LIVE_PAUSE_NOTICE.whenBack);
    expect(inserts).toContainEqual(expect.objectContaining({ eventType: "email_sent", description: expect.stringContaining("calls are paused") }));
  });
});

describe("approving a project when the calls are not paused", () => {
  it("with weeks on the calendar: the vote, the reminders and the next session", async () => {
    const mail = await approve();
    expect(mail.template).toBe(VOTE_INVITE_TEMPLATE);
    expect(mail.subject).toContain("vote for your call time");
    expect(mail.text).toContain("You are on the list for every session.");
    expect(mail.text).toContain("The next session is Week 6: Village life, 2026-11-04T18:00:00.000Z.");
  });

  // Six of the 13 weeks ran and the rest have no dates, so nothing has finished.
  it.each([BEFORE_THE_PLAN_ENDS, AFTER_THE_PLAN_ENDS])("on %s with no dates set: the vote, and that the dates will come by email", async (day) => {
    on(day);
    seasonRows = [...RAN, ...NEVER_MET];
    const mail = await approve();
    expect(mail.text).not.toMatch(/last session|next season|on pause/i);
    expect(mail.text).toContain("The next dates are not set yet. We will email you when they are.");
    expect(mail.text).toContain("Vote for a call time [https://regencivics.earth/season-schedule]");
    expect(mail.subject).toContain("vote for your call time");
    // Its own template: the letter with the dates is still owed once they are set.
    expect(mail.template).toBe(VOTE_INVITE_NO_DATES_TEMPLATE);
    expect(inserts).toContainEqual(expect.objectContaining({ eventType: "email_sent", description: expect.stringContaining("Send it again once they are set") }));
    // Nothing is on the calendar, so there is no session, reminder or calendar to offer.
    expect(mail.text).not.toMatch(/on the list for every session|before each one|your calendar|next session is/i);
    expect(mail.text).toContain(`${LIVE_PAUSE_NOTICE.recordingsLabel} [https://regencivics.earth/recordings]`);
  });

  it("once every week has run: no vote, and the Season has held its last session", async () => {
    on("2027-03-10T18:00:00Z");
    seasonRows = [...RAN, ...NEVER_MET.map((r) => ({ ...r, status: "completed" }))];
    const mail = await approve();
    expect(mail.text).toContain("Season Two has held its last session.");
    expect(`${mail.subject}\n${mail.text}`).not.toMatch(/vote for (?:your|a) (?:weekly )?call time/i);
  });
});

describe("approving a project while an admin has set the weekly time by hand", () => {
  it("gives the next session and asks for no vote, since none would count", async () => {
    settings.set("season_schedule:season-2:held", JSON.stringify({ key: "sun", hourPT: 9 }));
    const { subject, template, text } = await approve();
    expect(subject).toBe("Riverbend <Farm> is accepted: welcome to Season Two");
    expect(template).toBe(VOTE_INVITE_TEMPLATE);
    expect(text).toContain("The next session is Week 6: Village life");
    expect(text).not.toMatch(/vote|call moves with the group/i);
  });
});

describe("which letters count, so Admin can list the projects that are due one", () => {
  it("a letter that says the dates will come by email counts until there are dates", () => {
    for (const phase of ["before", "running", "finished"] as const) {
      expect(landInviteTemplates(phase)).toEqual([VOTE_INVITE_TEMPLATE]);
    }
    expect(landInviteTemplates("between")).toEqual([VOTE_INVITE_TEMPLATE, VOTE_INVITE_NO_DATES_TEMPLATE]);
    // The welcome has no vote, so it stops counting as soon as the vote is back.
    for (const phase of ["paused", "unknown"] as const) {
      expect(landInviteTemplates(phase)).toEqual([VOTE_INVITE_TEMPLATE, VOTE_INVITE_NO_DATES_TEMPLATE, VOTE_INVITE_PAUSED_TEMPLATE]);
    }
  });

  it("for the Circle, a break's welcome counts only while the break is on", () => {
    expect(inviteTemplates("invite", "welcome", true)).toEqual(["invite", "welcome"]);
    expect(inviteTemplates("invite", "welcome", false)).toEqual(["invite"]);
  });
});

describe("voteInviteEmail", () => {
  const base = {
    recipientName: "Sam",
    projectName: "Riverbend <Farm>",
    seasonName: "Season Two",
    phase: "running" as SeasonPhase,
    next: { title: "Week 4", start: new Date("2026-10-20T21:00:00Z") },
    footerHtml: "<p>footer</p>",
  };

  it("links the vote, the schedule and the status page, and escapes the project name", () => {
    const { subject, html } = voteInviteEmail(base);
    expect(subject).toContain("vote for your call time");
    expect(html).toContain("/season-schedule");
    expect(html).toContain("/schedule");
    expect(html).toContain("/apply/status");
    expect(html).toContain("Week 4");
    expect(html).toContain("Riverbend &lt;Farm&gt;");
    expect(html).not.toContain("<Farm>");
  });

  it("points to the next Season when this one has finished", () => {
    const { subject, html } = voteInviteEmail({ ...base, phase: "finished", next: null });
    expect(html).toContain("has held its last session");
    expect(html).not.toContain("Vote for a call time");
    expect(subject).toBe("Riverbend <Farm> is accepted: welcome to Season Two");
  });

  it("while the calls are paused: subject and text say so, in the site's own words", () => {
    const { subject, html } = voteInviteEmail({ ...base, phase: "paused" });
    expect(subject).toBe("Riverbend <Farm> is accepted: welcome to Season Two");
    const text = emailText(html);
    expect(text).toContain("Hi Sam,");
    expect(text).toContain("Riverbend <Farm> is accepted into the ReGen Civics incubator.");
    expect(text).toContain(LIVE_PAUSE_NOTICE.heading);
    expect(text).toContain(LIVE_PAUSE_NOTICE.whenBack);
    expect(text).toContain(`${LIVE_PAUSE_NOTICE.recordingsLabel} [https://regencivics.earth/recordings]`);
    expect(text).toContain("[https://regencivics.earth/apply/status]");
    expect(`${subject}\n${text}`).not.toMatch(CALL_PROMISES);
    expect(html).not.toContain("/season-schedule");
    expect(html).not.toContain("Week 4");
    // One button, so there is one obvious thing to do.
    expect(html.match(/display:inline-block;background:#1a472a/g)).toHaveLength(1);
  });

  it("while the calls run: subject and text invite the project to vote and join", () => {
    const { subject, html } = voteInviteEmail(base);
    const text = emailText(html);
    expect(subject).toBe("Riverbend <Farm> is accepted: vote for your call time");
    expect(text).toContain("Vote for a call time [https://regencivics.earth/season-schedule]");
    expect(text).toContain("The next session is Week 4");
    expect(text).not.toMatch(/on pause|recordings/i);
  });

  it("follows the writing rules: no em dashes", () => {
    for (const phase of ["unknown", "before", "running", "paused", "between", "finished"] as const) {
      const { subject, html } = voteInviteEmail({ ...base, phase });
      expect(subject + html).not.toMatch(/—/);
    }
  });
});
