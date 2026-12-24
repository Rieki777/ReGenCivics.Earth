import { beforeEach, describe, expect, it, vi } from "vitest";

// A fake database: selects resolve to queued results in order, updates report
// queued affectedRows, inserts are recorded and return an insertId.
const selects: unknown[][] = [];
const updates: number[] = [];
const inserts: unknown[] = [];
let executes = 0;

function chain(result: () => unknown) {
  const node: Record<string, unknown> = {};
  for (const m of ["from", "where", "leftJoin", "innerJoin", "orderBy", "limit", "set"]) node[m] = () => node;
  node.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
    try { return Promise.resolve(result()).then(resolve, reject); } catch (e) { return reject(e); }
  };
  return node;
}

const fakeDb = {
  select: () => chain(() => selects.shift() ?? []),
  update: () => chain(() => [{ affectedRows: updates.shift() ?? 1 }]),
  insert: () => ({ values: (v: unknown) => { inserts.push(v); return Promise.resolve([{ insertId: 55 }]); } }),
  // The organisations insert is raw SQL (see ensureOrganisation).
  execute: () => { executes += 1; return Promise.resolve([{ insertId: 55 }]); },
};

const app = {
  id: 9,
  userId: 90,
  contactEmail: "Ana@Seed.org",
  contactName: "Ana",
  organizationName: "Seed <Commons>",
  organizationUrl: "https://seed.org",
  roles: '["Funding"]',
  supportDescription: "We fund land projects.",
  toolRepoUrl: "https://github.com/seed/tool",
  status: "approved",
  organisationId: null,
};

const sendEmail = vi.fn();
const addCircleSignups = vi.fn();

vi.mock("../db", () => ({
  getDb: async () => fakeDb,
  logAdminAction: vi.fn(async () => undefined),
}));
vi.mock("../_core/email", () => ({
  sendEmail: (...args: unknown[]) => sendEmail(...args),
  toAbsoluteUrl: (path: string) => `https://regencivics.earth${path}`,
}));
vi.mock("../_core/notification", () => ({ notifyOwner: vi.fn(async () => true) }));
vi.mock("./memberBadges", () => ({ clearBadgeCache: vi.fn() }));
vi.mock("./toolLibrary", () => ({ applicationTools: vi.fn(async () => []), approveApplicationTools: vi.fn(async () => []) }));
// approvalHandoff is imported for real (its labels and transition rule); its
// own heavy imports are stubbed.
vi.mock("./seasonSchedule", () => ({
  moveFooterHtml: async () => "",
  seasonEpisodeRows: async () => [],
  sessionWhen: (d: Date) => d.toISOString(),
  stillRunning: () => true,
}));
vi.mock("./team-user", () => ({ getOrCreateTeamUserId: async () => 1, LAND_PROJECTS_CATEGORY_SLUG: "land-projects" }));
vi.mock("./livePause", () => ({ isSeriesPaused: async () => false }));
// The Circle's break switch (Admin > Events), off unless a test turns it on.
let circlePaused = false;
/** The database stops answering after the approval is written. */
let circleUnreadable = false;
vi.mock("./interopCircle", () => ({
  addCircleSignups: (...args: unknown[]) => addCircleSignups(...args),
  circleRosterIds: async () => rosterIds,
  isCirclePaused: async () => {
    if (circleUnreadable) throw new Error("read timed out");
    return circlePaused;
  },
  circleWhen: (d: Date) => d.toISOString(),
  resolveCircleState: async () => ({ slot: "wed" }),
  syncInteropCircle: async () => null,
  unsubscribeLink: async () => "https://regencivics.earth/interop-sessions?leave=t",
  // A break leaves no live week ahead: the ones on the calendar are cancelled.
  upcomingCircleRows: async () =>
    circlePaused ? [] : [{ id: 301, status: "upcoming", startTime: new Date("2026-10-14T23:00:00Z") }],
}));
/** The last week anyone signed up for, which a new week copies its people from. */
let rosterIds: number[] = [];
vi.mock("./approvalHandoff", async () => {
  const actual = await vi.importActual<typeof import("./approvalHandoff")>("./approvalHandoff");
  return {
    ...actual,
    idsWithInvite: vi.fn(async (_t: string, _k: string, ids: number[]) => (invited ? new Set(ids) : new Set())),
    inviteLogState: vi.fn(),
  };
});
let invited = false;

const { circleInviteEmail, sendCircleInviteById, setAllianceApplicationStatus, CIRCLE_INVITE_PAUSED_TEMPLATE, CIRCLE_INVITE_TEMPLATE } =
  await import("./allianceApproval");
const { voteInviteOutcomeLabel } = await import("./approvalHandoff");
const { emailText } = await import("../test-fixtures/emailText");
const { INTEROP_PAUSED_NOTICE } = await import("@shared/interopCircle");

beforeEach(() => {
  selects.length = 0;
  updates.length = 0;
  inserts.length = 0;
  executes = 0;
  invited = false;
  circlePaused = false;
  circleUnreadable = false;
  rosterIds = [];
  sendEmail.mockReset().mockResolvedValue({ id: "e1", status: "sent" });
  addCircleSignups.mockReset().mockResolvedValue(undefined);
});

describe("setAllianceApplicationStatus", () => {
  it("on approval registers the organization, joins the Circle, files the tool and emails the invite", async () => {
    // status read, app read, organisation lookup, register-by-email lookup
    selects.push([{ status: "submitted" }], [{ ...app }], [], []);
    const res = await setAllianceApplicationStatus({ id: 9, status: "approved", adminUserId: 1 });
    expect(res.changed).toBe(true);
    expect(res.handoff).toEqual({ organisation: "created", circle: "joined", tools: 0, invite: "sent" });
    expect(addCircleSignups).toHaveBeenCalledWith(fakeDb, [301], [{ email: "ana@seed.org", name: "Ana" }]);
    expect(executes).toBe(1);
    expect(inserts).toContainEqual(expect.objectContaining({ email: "ana@seed.org", repoUrl: "https://github.com/seed/tool" }));
    const mail = sendEmail.mock.calls[0][0];
    expect(mail.template).toBe(CIRCLE_INVITE_TEMPLATE);
    expect(mail.inquiryType).toBe("alliance_application");
    expect(mail.inquiryId).toBe(9);
  });

  it("re-approval sends no second invite and makes no second registry row", async () => {
    invited = true;
    selects.push([{ status: "rejected" }], [{ ...app, organisationId: 55 }], [{ id: 55 }], [{ id: 3 }]);
    const res = await setAllianceApplicationStatus({ id: 9, status: "approved", adminUserId: 1 });
    expect(res.handoff).toEqual({ organisation: "exists", circle: "joined", tools: 0, invite: "already_sent" });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(executes).toBe(0);
  });

  it("keeps the approval when the Circle can't be read, and says that no letter went", async () => {
    circleUnreadable = true;
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    selects.push([{ status: "submitted" }], [{ ...app }], [], []);
    const res = await setAllianceApplicationStatus({ id: 9, status: "approved", adminUserId: 1 });
    expect(res.changed).toBe(true);
    expect(res.handoff?.invite).toBe("read_failed");
    expect(sendEmail).not.toHaveBeenCalled();
    expect(inserts).toContainEqual(expect.objectContaining({ eventType: "admin_action", description: voteInviteOutcomeLabel("read_failed") }));
  });

  it("does nothing when another admin moved the status first", async () => {
    selects.push([{ status: "submitted" }]);
    updates.push(0);
    const res = await setAllianceApplicationStatus({ id: 9, status: "approved", adminUserId: 1 });
    expect(res).toEqual({ previous: "submitted", changed: false, handoff: null });
    expect(addCircleSignups).not.toHaveBeenCalled();
  });

  it("a quiet approval still joins the Circle but sends no email", async () => {
    selects.push([{ status: "submitted" }], [{ ...app }], [], []);
    const res = await setAllianceApplicationStatus({ id: 9, status: "approved", adminUserId: 1, notify: false });
    expect(res.handoff?.invite).toBe("not_requested");
    expect(res.handoff?.circle).toBe("joined");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("moving between approved and active is not a new approval", async () => {
    selects.push([{ status: "approved" }], [{ ...app, status: "active" }]);
    const res = await setAllianceApplicationStatus({ id: 9, status: "active", adminUserId: 1 });
    expect(res.handoff).toBeNull();
    expect(addCircleSignups).not.toHaveBeenCalled();
  });
});

/** What only a running Circle can say. None of it may reach a partner while it is on a break. */
const CALL_PROMISES =
  /vote for (?:the circle|a call time)|every upcoming week|the day before and an hour before|first session is|being set now|subscribe to the circle calendar|\.ics/i;

describe("approving a partner while the Circle is on a break", () => {
  beforeEach(() => {
    circlePaused = true;
    rosterIds = [244];
  });

  it("keeps their place for when it comes back, files the tool, and sends the welcome", async () => {
    selects.push([{ status: "submitted" }], [{ ...app }], [], []);
    const res = await setAllianceApplicationStatus({ id: 9, status: "approved", adminUserId: 1 });
    expect(res.handoff).toEqual({ organisation: "created", circle: "joined", tools: 0, invite: "sent" });
    // "Everyone signed up will hear from us first" only holds if they are signed up.
    expect(addCircleSignups).toHaveBeenCalledWith(fakeDb, [244], [{ email: "ana@seed.org", name: "Ana" }]);
    expect(inserts).toContainEqual(expect.objectContaining({ email: "ana@seed.org", repoUrl: "https://github.com/seed/tool" }));
    const mail = sendEmail.mock.calls[0][0];
    // Its own template: the vote invite is still owed once the Circle is back.
    expect(mail.template).toBe(CIRCLE_INVITE_PAUSED_TEMPLATE);
    expect(`${mail.subject}\n${emailText(mail.html)}`).not.toMatch(CALL_PROMISES);
    expect(emailText(mail.html)).toContain(INTEROP_PAUSED_NOTICE);
  });

  it("files the tool even when no Circle week has ever had a sign-up", async () => {
    rosterIds = [];
    selects.push([{ status: "submitted" }], [{ ...app }], [], []);
    const res = await setAllianceApplicationStatus({ id: 9, status: "approved", adminUserId: 1 });
    expect(res.handoff?.circle).toBe("no_sessions");
    expect(addCircleSignups).not.toHaveBeenCalled();
    expect(inserts).toContainEqual(expect.objectContaining({ email: "ana@seed.org" }));
  });
});

/** What only someone on the Circle's list can be told. */
const SIGNED_UP = /you are signed up|your first session|leave the circle/i;
const NOT_SIGNED_UP = "You are not signed up for the calls.";

describe("what the letter says about their sign-up", () => {
  const letter = () => {
    expect(sendEmail).toHaveBeenCalledTimes(1);
    return emailText(sendEmail.mock.calls[0][0].html);
  };
  const approve = () => {
    selects.push([{ status: "submitted" }], [{ ...app }], [], []);
    return setAllianceApplicationStatus({ id: 9, status: "approved", adminUserId: 1 });
  };
  /** Admin's Send button: the application, then their latest Circle sign-up. */
  const send = (latestSignup: unknown[], force = false) => {
    selects.push([{ ...app }], latestSignup);
    return sendCircleInviteById(9, { adminUserId: 1, force });
  };

  for (const paused of [false, true]) {
    describe(paused ? "on a break" : "while the Circle runs", () => {
      beforeEach(() => {
        circlePaused = paused;
        rosterIds = [244];
      });

      it("an approval that signed them up says so, with the way to leave", async () => {
        await approve();
        expect(letter()).toContain("You are signed up");
        expect(letter()).toContain("Leave the Circle [https://regencivics.earth/interop-sessions?leave=t]");
      });

      it("a sign-up that failed is not called one, and the letter says what they can do", async () => {
        addCircleSignups.mockRejectedValue(new Error("lost the connection"));
        const res = await approve();
        expect(res.handoff).toMatchObject({ circle: "failed", invite: "sent" });
        expect(letter()).toContain(NOT_SIGNED_UP);
        expect(letter()).toContain("[https://regencivics.earth/interop-sessions#join]");
        expect(letter()).not.toMatch(SIGNED_UP);
      });

      it("a tool that could not be filed takes nothing from the sign-up", async () => {
        const insert = vi.spyOn(fakeDb, "insert").mockImplementation(() => { throw new Error("lost the connection"); });
        const res = await approve();
        insert.mockRestore();
        expect(res.handoff?.circle).toBe("joined");
        expect(letter()).toContain("You are signed up");
      });

      it("Admin's send signs them up first, then says so", async () => {
        expect(await send([])).toBe("sent");
        expect(addCircleSignups).toHaveBeenCalledWith(fakeDb, [paused ? 244 : 301], [{ email: "ana@seed.org", name: "Ana" }]);
        expect(letter()).toContain("You are signed up");
      });

      it("sending it again leaves someone who has left out of the Circle", async () => {
        invited = true;
        expect(await send([{ cancelledAt: new Date("2026-11-01T00:00:00Z") }], true)).toBe("sent");
        expect(addCircleSignups).not.toHaveBeenCalled();
        expect(letter()).toContain(NOT_SIGNED_UP);
        expect(letter()).not.toMatch(SIGNED_UP);
      });
    });
  }

  it("on a break with no week to hold their place, says they are not signed up", async () => {
    circlePaused = true;
    const res = await approve();
    expect(res.handoff?.circle).toBe("no_sessions");
    expect(letter()).toContain(NOT_SIGNED_UP);
    expect(letter()).not.toMatch(SIGNED_UP);
  });

  it("a letter that does not go out signs nobody up", async () => {
    invited = true;
    expect(await send([])).toBe("already_sent");
    expect(addCircleSignups).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

it("what Admin reads after a send is about the letter: during a break it is a welcome, without the vote", () => {
  for (const outcome of ["sent", "already_sent", "no_email", "not_approved", "not_requested", "held", "rate_limited", "provider_error"] as const) {
    expect(voteInviteOutcomeLabel(outcome)).toMatch(/approval letter/i);
    expect(voteInviteOutcomeLabel(outcome)).not.toMatch(/vote/i);
  }
});

describe("circleInviteEmail", () => {
  const base = {
    recipientName: "Ana",
    organizationName: "Seed <Commons>",
    signedUp: true,
    paused: false,
    slotLabel: "Wednesdays, 4pm PT",
    next: new Date("2026-10-14T23:00:00Z"),
    footerHtml: "<p>footer</p>",
  };

  it("links the Circle vote, the calendar and the status page, and escapes the name", () => {
    const { subject, html } = circleInviteEmail(base);
    expect(subject).toContain("vote for the Circle's call time");
    expect(html).toContain("/interop-sessions");
    expect(html).toContain("/calendar/interop-circle.ics");
    expect(html).toContain("/apply/alliance/status");
    expect(html).toContain("Wednesdays, 4pm PT");
    expect(html).toContain("Seed &lt;Commons&gt;");
    expect(html).not.toContain("<Commons>");
  });

  it("still reads when no Circle week is on the calendar", () => {
    const { html } = circleInviteEmail({ ...base, slotLabel: null, next: null });
    expect(html).toContain("being set now");
  });

  it("on a break: subject and text say so, in the site's own words", () => {
    const { subject, html } = circleInviteEmail({ ...base, paused: true });
    expect(subject).toBe("Seed <Commons> is an Alliance Partner: welcome to the Alliance");
    const text = emailText(html);
    expect(text).toContain("Hi Ana,");
    expect(text).toContain(INTEROP_PAUSED_NOTICE);
    expect(text).toContain("Watch the Season 2 recordings [https://regencivics.earth/recordings]");
    expect(text).toContain("Open your status page [https://regencivics.earth/apply/alliance/status]");
    expect(`${subject}\n${text}`).not.toMatch(CALL_PROMISES);
    expect(text).not.toContain("Wednesdays, 4pm PT");
    // One button, so there is one obvious thing to do.
    expect(html.match(/display:inline-block;background:#1a472a/g)).toHaveLength(1);
  });

  it("while the Circle runs: subject and text invite the partner to vote and join", () => {
    const { subject, html } = circleInviteEmail(base);
    const text = emailText(html);
    expect(subject).toBe("Seed <Commons> is an Alliance Partner: vote for the Circle's call time");
    expect(text).toContain("Vote for a call time [https://regencivics.earth/interop-sessions]");
    expect(text).toContain("You are signed up for every upcoming week.");
    expect(text).not.toMatch(/taking a break|recordings/i);
  });

  it("not signed up: says where to sign up, and names the next session as the Circle's", () => {
    const running = emailText(circleInviteEmail({ ...base, signedUp: false }).html);
    expect(running).toContain(
      `${NOT_SIGNED_UP} Sign up on the Circle page [https://regencivics.earth/interop-sessions#join] for every upcoming week. A reminder with the link to join arrives the day before and an hour before each session, and a recap follows it.`,
    );
    expect(running).toContain("Right now the Circle meets Wednesdays, 4pm PT. The next session is 2026-10-14T23:00:00.000Z.");
    // The Circle page takes no sign-ups during a break, so the letter offers it for afterwards.
    const onBreak = emailText(circleInviteEmail({ ...base, signedUp: false, paused: true }).html);
    expect(onBreak).toContain(
      `${INTEROP_PAUSED_NOTICE} ${NOT_SIGNED_UP} When they are back, you can sign up on the Circle page [https://regencivics.earth/interop-sessions#join].`,
    );
    for (const text of [running, onBreak]) expect(text).not.toMatch(SIGNED_UP);
  });

  it("numbers its sections in order with and without tools, in both states", () => {
    const tools = [{ name: "Commons Treasury", slug: "commons-treasury" }];
    for (const paused of [true, false]) {
      for (const withTools of [true, false]) {
        const { html } = circleInviteEmail({ ...base, paused, tools: withTools ? tools : [] });
        const numbers = [...html.matchAll(/<h3[^>]*>(\d)\. /g)].map((m) => Number(m[1]));
        expect(numbers).toEqual(numbers.map((_, i) => i + 1));
        expect(numbers).toHaveLength(withTools ? 4 : 3);
      }
    }
  });

  it("uses no em dash", () => {
    for (const paused of [true, false]) {
      for (const signedUp of [true, false]) {
        const { subject, html } = circleInviteEmail({ ...base, paused, signedUp });
        expect(subject + html).not.toContain(String.fromCharCode(0x2014));
      }
    }
  });
});
