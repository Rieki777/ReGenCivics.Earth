/**
 * Season 2's card on Admin > Events, from a pause to the letter that ends it.
 * What the server does with each press: server/live-return.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/trpc", async () => ({ trpc: (await import("../../../../harness/trpc-stub")).trpc }));

import { mockData, mutationLog } from "../../../../harness/trpc-stub";
import { renderHook } from "@testing-library/react";
import { RETURN_STATE } from "../../../../harness/seasonFixtures";
import { AdminLivePause, useLivePauseFirst } from "./AdminLivePause";
import { AdminSeasonSchedule } from "./AdminSeasonSchedule";

const PAUSED = { paused: true, sessions: [] as unknown[] };
const text = () => document.body.textContent ?? "";
const sent = (path: string) => mutationLog.filter((m) => m.path === path).map((m) => m.input);
const LETTER = {
  ready: true, returnId: 77, facts: { slotLabel: "Wednesdays at 10am Pacific", voteOpen: true, sessions: [{ title: "Week 7", week: 7, start: "2027-01-06T18:00:00.000Z" }] },
  letter: { subject: "Season Two is back: Wednesdays at 10am Pacific", html: "<head></head><p>The letter</p>" }, replacing: null as null | Record<string, unknown>,
  reminders: { next: "2026-12-30T18:00:00.000Z" as string | null, started: false },
  people: [
    { email: "maya@example.org", name: "Maya", reason: "project", fate: null, earlier: null as string | null },
    { email: "kai@example.org", name: null, reason: "project", fate: null, earlier: null as string | null },
    { email: "asked@example.org", name: null, reason: "asked", fate: null, earlier: null as string | null },
  ],
  maybe: [{ email: "someone@example.org", name: null, reason: "maybe", fate: null, earlier: null }], maybeIncluded: false, maybeLeft: 1,
  unconfirmed: 1, sent: 0, left: 3, failed: [], outdatedWeeks: [] as number[], cameBack: 0, leftOut: [] as { project: string; season: number | null }[], pressedAt: null, sending: false,
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T18:00:00Z") });
  mutationLog.length = 0;
  mockData["events.adminLivePause"] = ({ series }: { series: string }) => (series === "season2" ? PAUSED : { paused: true, sessions: [] });
  mockData["liveReturn.adminState"] = RETURN_STATE;
  mockData["liveReturn.adminLetter"] = { ready: false, why: "paused" };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  for (const k of Object.keys(mockData)) delete mockData[k];
});

describe("bringing the sessions back", () => {
  const back = () => within(screen.getByRole("region", { name: "Bring the sessions back" }));
  const save = () => back().getByRole("button", { name: "Save the dates and end the pause" });

  it("lists seven weeks at the vote's time, and one press sends exactly what it lists", () => {
    render(<AdminLivePause />);
    expect(back().getByRole("combobox", { name: "Weekly time" })).toHaveDisplayValue("The vote's time");
    expect(text()).toContain("Wednesdays at 10am Pacific. The vote keeps moving these weeks, counted from the dates below.");
    // Eight days on, on the vote's weekday: every reminder can still go out.
    expect(back().getByLabelText("First date")).toHaveValue("2027-01-06");
    expect(back().getAllByRole("listitem")).toHaveLength(7);
    expect(back().getAllByRole("listitem")[0]).toHaveTextContent(/Week 7: .*Wed, Jan 6, 2027, 10:00 AM PST/);
    expect(text()).toContain("Weeks 7 to 13: January 6 through February 17, 2027.");
    fireEvent.click(save());
    expect(sent("liveReturn.adminBringBack")).toEqual([{
      slot: { key: "wed", hourPT: 10 }, byHand: false,
      weeks: ["2027-01-06", "2027-01-13", "2027-01-20", "2027-01-27", "2027-02-03", "2027-02-10", "2027-02-17"].map((day, i) => ({ week: 7 + i, day })),
    }]);
  });

  it("skipping a date moves the weeks after it along, and it can be taken back", () => {
    render(<AdminLivePause />);
    fireEvent.click(back().getByRole("button", { name: /^Skip Wed, Jan 13/ }));
    expect(back().getAllByRole("listitem")).toHaveLength(8);
    expect(back().getAllByRole("listitem")[1]).toHaveTextContent(/^Skipped/);
    expect(back().getAllByRole("listitem")[2]).toHaveTextContent(/Week 8: .*Jan 20/);
    fireEvent.click(back().getByRole("button", { name: /^Use Wed, Jan 13/ }));
    expect(back().getAllByRole("listitem")).toHaveLength(7);
  });

  it("a skipped week is not held free if the vote changes the day, and it says how to hold it", () => {
    render(<AdminLivePause />);
    const said = "If the vote picks another day, a session can land in a week you skipped. To hold these dates, choose A time I set.";
    expect(text()).not.toContain(said);
    fireEvent.click(back().getByRole("button", { name: /^Skip Wed, Jan 13/ }));
    expect(text()).toContain(said);
    fireEvent.change(back().getByRole("combobox", { name: "Weekly time" }), { target: { value: "hand" } });
    expect(text()).not.toContain(said);
  });

  it("says when dates are on short notice or run past the round, and saves them all the same", () => {
    render(<AdminLivePause />);
    fireEvent.change(back().getByLabelText("First date"), { target: { value: "2026-12-30" } });
    expect(text()).toContain("The first session is less than a week away, so nobody gets the 7-day reminder for it.");
    fireEvent.change(back().getByLabelText("First date"), { target: { value: "2027-02-10" } });
    expect(text()).toContain("Week 13 falls after the crowdpooling round opens on March 20.");
    fireEvent.click(save());
    expect(sent("liveReturn.adminBringBack")).toHaveLength(1);
  });

  it("with a pinned time it does not say the vote moves these weeks", () => {
    mockData["liveReturn.adminState"] = { ...RETURN_STATE, votedBy: "pin" };
    render(<AdminLivePause />);
    expect(text()).toContain("It is pinned, so there is no vote on it.");
    expect(text()).not.toContain("The vote keeps moving these weeks");
  });

  it("a time the admin sets takes its weekday from the first date, and says the vote stops", () => {
    render(<AdminLivePause />);
    fireEvent.change(back().getByRole("combobox", { name: "Weekly time" }), { target: { value: "hand" } });
    fireEvent.change(back().getByLabelText("First date"), { target: { value: "2027-01-31" } });
    fireEvent.change(back().getByRole("combobox", { name: "Pacific hour" }), { target: { value: "9" } });
    expect(text()).toContain("Sundays at 9am Pacific");
    expect(text()).toContain("While you set the time, the pages ask for no votes.");
    expect(text()).toContain("That can move every week and email the projects at once.");
    fireEvent.click(save());
    expect(sent("liveReturn.adminBringBack")[0]).toMatchObject({ slot: { key: "sun", hourPT: 9 }, byHand: true, weeks: expect.arrayContaining([{ week: 7, day: "2027-01-31" }]) });
  });

  it("says when another live call is on at the same time", () => {
    render(<AdminLivePause />);
    expect(back().getAllByRole("listitem")[0]).toHaveTextContent("Same time as ReGen Civics Open Access Session");
    expect(back().getAllByRole("listitem")[1]).not.toHaveTextContent("Same time as");
  });

  it("with no first date it says what is missing and sends nothing", () => {
    render(<AdminLivePause />);
    fireEvent.change(back().getByLabelText("First date"), { target: { value: "" } });
    expect(save()).toHaveAccessibleDescription("Pick the first date.");
    fireEvent.click(save());
    expect(sent("liveReturn.adminBringBack")).toEqual([]);
  });

  it("offers Resume only while the old dates are still ahead, and new dates either way", () => {
    render(<AdminLivePause />);
    const season = () => screen.getByText("Season 2").closest('[class*="bg-[#0a1f14]"]') as HTMLElement;
    expect(within(season()).queryByRole("button", { name: /Resume/ })).toBeNull();
    cleanup();
    mockData["events.adminLivePause"] = { paused: true, sessions: [{ id: 1, title: "Week 8", startTime: "2026-12-30T18:00:00Z", status: "cancelled" }] };
    render(<AdminLivePause />);
    expect(within(season()).getByRole("button", { name: "Resume with the old dates" })).toBeInTheDocument();
    expect(back().getByLabelText("First date")).toBeInTheDocument();
  });

  it("is gone once sessions are ahead", () => {
    mockData["liveReturn.adminState"] = { ...RETURN_STATE, canReturn: false };
    render(<AdminLivePause />);
    expect(screen.queryByRole("region", { name: "Bring the sessions back" })).toBeNull();
  });
});

describe("the letter", () => {
  const letter = () => within(screen.getByRole("region", { name: "Tell people the dates are set" }));
  const show = (over: Record<string, unknown> = {}) => {
    mockData["events.adminLivePause"] = { paused: false, sessions: [{ id: 1, title: "Week 7", startTime: "2027-01-06T18:00:00Z", status: "upcoming" }] };
    mockData["liveReturn.adminState"] = { ...RETURN_STATE, canReturn: false };
    mockData["liveReturn.adminLetter"] = { ...LETTER, ...over };
    render(<AdminLivePause />);
  };

  it("is not there before the sessions are back", () => {
    render(<AdminLivePause />);
    expect(screen.queryByRole("region", { name: "Tell people the dates are set" })).toBeNull();
  });

  it("shows itself, how many get it and why, and sends nothing until it is asked twice", () => {
    show();
    expect(text()).toContain("Nobody has been told about these dates yet. This letter goes to 3 people, once each, when you send it.");
    // Links open beside the page: inside the frame, one tap replaced the letter with Google's error.
    expect(letter().getByTitle("The letter as people will read it")).toHaveAttribute("srcdoc", '<head><base target="_blank"></head><p>The letter</p>');
    expect(letter().getByTitle("The letter as people will read it")).toHaveAttribute("sandbox", "allow-popups allow-popups-to-escape-sandbox");
    expect(letter().getByText("Accepted projects in the Season").closest("li")).toHaveTextContent(/^2/);
    expect(letter().getByText("Asked for the dates on the schedule page").closest("li")).toHaveTextContent(/^1/);
    expect(text()).toContain("One more person asked on the schedule page and never pressed the link that confirms their address");
    fireEvent.click(letter().getByRole("button", { name: "See who gets it" }));
    expect(letter().getByText(/Maya, maya@example.org/)).toBeVisible();

    fireEvent.click(letter().getByRole("button", { name: "Send to 3 people" }));
    expect(sent("liveReturn.adminSendLetter")).toEqual([]);
    fireEvent.click(letter().getByRole("button", { name: "Yes, send it" }));
    expect(sent("liveReturn.adminSendLetter")).toEqual([{ series: "season2", returnId: 77, facts: LETTER.facts, maybe: false }]);
  });

  it("says how to put a wrong date right, and by when to send", () => {
    show();
    expect(text()).toContain("Wrong date? Pause Season 2 and pick again; that writes to nobody. The first reminder goes out Wednesday, December 30, so send this before then.");
  });

  it("holding Enter on Send does not also answer yes: the focus lands on the way out", () => {
    show();
    fireEvent.click(letter().getByRole("button", { name: "Send to 3 people" }));
    expect(document.activeElement).toHaveTextContent("Not yet");
  });

  describe("when some people had a letter about earlier dates", () => {
    const again = (n: number) => ({
      people: LETTER.people.map((p, i) => (i < n ? { ...p, earlier: "2026-12-15T18:00:00.000Z" } : p)),
      replacing: { subject: "New dates for Season Two: Wednesdays at 10am Pacific", html: "<head></head><p>These dates replace</p>", letterOf: "2026-12-15T18:00:00.000Z" },
    });

    it("says who, and shows both letters", () => {
      show(again(2));
      expect(text()).toContain("Two of them had a letter on December 15. Sending this writes to them again, and says these dates replace the ones they have.");
      expect(letter().getByTitle("The letter for people who had an earlier one")).toBeInTheDocument();
      expect(letter().getByTitle("The letter as people will read it")).toBeInTheDocument();
      expect(text()).toContain("For the 2 people who had a letter on December 15");
      expect(text()).toContain("For 1 person hearing for the first time");
      fireEvent.click(letter().getByRole("button", { name: "See who gets it" }));
      expect(letter().getByText(/Maya, maya@example.org/)).toHaveTextContent("had a letter on December 15");
    });

    it("shows only the one that replaces when everyone had one", () => {
      show(again(3));
      expect(text()).toContain("All of them had a letter on December 15.");
      expect(letter().queryByTitle("The letter as people will read it")).toBeNull();
    });
  });

  describe("when a week has changed since the letter went out", () => {
    const had = (n: number) => ({
      pressedAt: "2026-12-23T17:00:00Z", outdatedWeeks: [8], replacing: { subject: "New dates for Season Two: Wednesdays at 10am Pacific", html: "<head></head><p>These dates replace</p>", letterOf: "2026-12-23T17:00:00Z" },
      people: LETTER.people.map((p, i) => (i < n ? { ...p, outdated: true, earlier: "2026-12-23T17:00:00Z" } : { ...p, fate: "sent" })), sent: 3 - n, left: n,
    });

    it("says how many hold the old date, shows the letter they would get, and offers it to them alone", () => {
      show(had(2) as never);
      expect(text()).toContain("Sent to 3 people.");
      expect(text()).not.toContain("not had it yet");
      expect(text()).toContain("Two of them hold an old date: Week 8 has changed since. Sending now writes to those people again, and says these dates replace the ones they have.");
      expect(letter().getByTitle("The letter for people who had an earlier one")).toBeInTheDocument();
      expect(letter().queryByTitle("The letter as people will read it")).toBeNull();
      fireEvent.click(letter().getByRole("button", { name: "Send to 2 people" }));
      fireEvent.click(letter().getByRole("button", { name: "Yes, send it" }));
      expect(sent("liveReturn.adminSendLetter")).toHaveLength(1);
    });

    it("puts the card back above the events list", () => {
      mockData["events.adminLivePause"] = { paused: false, sessions: [] };
      mockData["liveReturn.adminLetter"] = { ...LETTER, ...had(1) };
      expect(renderHook(() => useLivePauseFirst()).result.current).toBe(true);
    });
  });

  it("says when the mail service gave letters back, and that the site tries again", () => {
    show({ pressedAt: "2026-12-23T17:00:00Z", sent: 1, left: 2, cameBack: 2 });
    expect(text()).toContain("Sent to 1 person.");
    expect(text()).not.toContain("not had it yet");
    expect(text()).toContain("The mail service took the letter for 2 people and then reported that it never went out");
    expect(text()).toContain("The site tries again every hour, for a day after you pressed Send.");
  });

  it("names the accepted projects that another Season's number keeps off the list", () => {
    show({ leftOut: [{ project: "Far Hill", season: 3 }, { project: "Nowhere Farm", season: null }] });
    expect(text()).toContain("Not on the list, because their applications carry another Season's number: Far Hill (Season 3), Nowhere Farm (no Season).");
  });

  it("leaves out the people who may have asked, unless the admin ticks them", () => {
    show();
    const tick = () => letter().getByRole("checkbox", { name: /Also send it to one person who may have asked/ });
    expect(tick()).not.toBeChecked();
    fireEvent.click(letter().getByRole("button", { name: "See who gets it" }));
    expect(letter().queryByText(/someone@example.org/)).toBeNull();
    fireEvent.click(tick());
    expect(text()).toContain("This letter goes to 4 people");
    expect(letter().getByText(/someone@example.org/)).toBeVisible();
    fireEvent.click(letter().getByRole("button", { name: "Send to 4 people" }));
    fireEvent.click(letter().getByRole("button", { name: "Yes, send it" }));
    expect(sent("liveReturn.adminSendLetter")).toEqual([{ series: "season2", returnId: 77, facts: LETTER.facts, maybe: true }]);
  });

  it("changing the tick takes back the last question, so nobody agrees to another number", () => {
    show();
    fireEvent.click(letter().getByRole("button", { name: "Send to 3 people" }));
    fireEvent.click(letter().getByRole("checkbox"));
    expect(letter().queryByRole("button", { name: "Yes, send it" })).toBeNull();
    expect(letter().getByRole("button", { name: "Send to 4 people" })).toBeInTheDocument();
  });

  it("Not yet takes the question back, and the keyboard is not lost", () => {
    show();
    fireEvent.click(letter().getByRole("button", { name: "Send to 3 people" }));
    fireEvent.click(letter().getByRole("button", { name: "Not yet" }));
    expect(letter().getByRole("button", { name: "Send to 3 people" })).toBeInTheDocument();
    expect(document.activeElement).toHaveTextContent("Send to 3 people");
  });

  it("while it goes out it counts, cannot be sent again, and can be stopped with the sessions left alone", () => {
    show({ pressedAt: "2026-12-23T17:59:00Z", sending: true, sent: 1, left: 2 });
    expect(text()).toContain("Sending. 1 of 3 people has it. The site carries on if you leave this page, and tries for a day if the mail service is down.");
    expect(letter().queryByRole("button", { name: /Send to|Yes, send it/ })).toBeNull();
    // The decision is made, so the letter folds away. It is one press from here.
    expect(letter().getByRole("button", { name: "Read the letter" })).toHaveAttribute("aria-expanded", "false");
    // Right under the count, before the list of who gets it.
    const stop = letter().getByRole("button", { name: "Stop sending" });
    expect(stop.compareDocumentPosition(letter().getByText("Accepted projects in the Season")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(stop);
    expect(sent("liveReturn.adminStopLetter")).toEqual([{ series: "season2" }]);
    expect(sent("events.adminSetLivePause")).toEqual([]);
  });

  it("afterwards, or once stopped, it says who has it, who can't get it, and offers the ones left", () => {
    show({ pressedAt: "2026-12-23T17:00:00Z", sent: 1, left: 1, failed: ["old@example.org"] });
    expect(text()).toContain("Sent to 1 person. One person on the list has not had it yet.");
    expect(text()).toContain("Wrong date? Pause Season 2 and pick again. The one person who has this letter then gets one that says the new dates replace it. For a single week, change that session in the events list");
    expect(letter().queryByRole("button", { name: "Stop sending" })).toBeNull();
    expect(text()).toContain("The mail service would not deliver to old@example.org.");
    expect(letter().getByRole("button", { name: "Send to 1 person" })).toBeInTheDocument();
  });
});

it("pausing asks first: on a phone the button sits right above the letter", () => {
  mockData["events.adminLivePause"] = { paused: false, sessions: [{ id: 1, title: "Week 7", startTime: "2027-01-06T18:00:00Z", status: "upcoming" }] };
  mockData["liveReturn.adminState"] = { ...RETURN_STATE, canReturn: false };
  render(<AdminLivePause />);
  fireEvent.click(screen.getByRole("button", { name: "Pause Season 2" }));
  expect(sent("events.adminSetLivePause")).toEqual([]);
  // No letter has gone out, so pausing writes to nobody and costs no letter.
  expect(text()).toContain("Coming back takes new dates.");
  fireEvent.click(screen.getByRole("button", { name: "Yes, pause" }));
  expect(sent("events.adminSetLivePause")).toEqual([{ series: "season2", paused: true }]);
});

it("pausing once the letter is out says that coming back takes another", () => {
  mockData["events.adminLivePause"] = { paused: false, sessions: [{ id: 1, title: "Week 7", startTime: "2027-01-06T18:00:00Z", status: "upcoming" }] };
  mockData["liveReturn.adminState"] = { ...RETURN_STATE, canReturn: false };
  mockData["liveReturn.adminLetter"] = { ...LETTER, pressedAt: "2026-12-23T17:00:00Z", sent: 3, left: 0 };
  render(<AdminLivePause />);
  fireEvent.click(screen.getByRole("button", { name: "Pause Season 2" }));
  expect(text()).toContain("Coming back takes new dates and another letter.");
});

describe("where the card sits", () => {
  const place = () => renderHook(() => useLivePauseFirst()).result.current;
  const running = { paused: false, sessions: [] };
  const done = { ...LETTER, pressedAt: "2026-12-23T17:00:00Z", sent: 3, left: 0 };

  it("above the events list while Season 2 is paused, and while its letter has someone to reach", () => {
    expect(place()).toBe(true);
    mockData["events.adminLivePause"] = running;
    for (const letter of [LETTER, { ...done, sending: true, left: 2 }, { ...done, left: 2 }]) {
      mockData["liveReturn.adminLetter"] = letter;
      expect(place()).toBe(true);
    }
    mockData["liveReturn.adminLetter"] = done;
    expect(place()).toBe(false);
  });

  it("where it was when the page opened, whatever is pressed on it", () => {
    const above = renderHook(() => useLivePauseFirst());
    mockData["events.adminLivePause"] = running;
    mockData["liveReturn.adminLetter"] = done;
    above.rerender();
    expect(above.result.current).toBe(true);
    // Paused from its lower place: it does not leave from under the thumb.
    const below = renderHook(() => useLivePauseFirst());
    expect(below.result.current).toBe(false);
    mockData["events.adminLivePause"] = PAUSED;
    below.rerender();
    expect(below.result.current).toBe(false);
  });

  it("not decided before both answers are in", () => {
    mockData["events.adminLivePause"] = running;
    mockData["liveReturn.adminLetter"] = LETTER;
    mockData["liveReturn.adminLetter.loading"] = true;
    const { result, rerender } = renderHook(() => useLivePauseFirst());
    expect(result.current).toBe(false);
    delete mockData["liveReturn.adminLetter.loading"];
    rerender();
    expect(result.current).toBe(true);
  });
});

it("notes filed while no session was ahead are not called after the Season", () => {
  mockData["seasonSchedule.adminFeedback"] = [{ id: 1, week: null, displayName: "Jo", projectName: null, topic: "How do we keep going?", facilitation: null, isPublic: false, createdAt: "2026-11-20T18:00:00Z" }];
  mockData["seasonSchedule.adminState"] = {
    name: "Season Two", offered: [RETURN_STATE.voted], tally: { slots: [], counts: {}, voters: 0, projects: 0 }, leader: null, leaderSince: null, pinned: null,
    held: { key: "sun", hourPT: 9 }, setByHand: true, scheduled: { ...RETURN_STATE.voted, key: "sun", label: "Sundays at 9am Pacific" }, applied: null,
    followsFrom: "2026-10-02T00:00:00Z", defaultFollowsFrom: "2026-10-02T00:00:00Z", following: true, decidedAt: "2026-10-02T00:00:00Z", selectionVideos: false,
    revealNamesAt: 7, opening: { key: "sat", hourPT: 11 }, sessions: [],
  };
  render(<AdminSeasonSchedule />);
  expect(text()).toContain("While no session was ahead");
  expect(text()).not.toContain("After the Season");
  expect(text()).toContain("Sundays at 9am Pacific (set by hand)");
});
