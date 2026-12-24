import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { Season2Calendar } from "./Season2Calendar";
import {
  openAccessGoogleUrl,
  NEW_MOON_SESSIONS,
  parseCompactUtc,
  SEEDS_YOUTUBE_SUBSCRIBE_URL,
} from "@/lib/seasonEvents";
import { CALENDAR_FEEDS, formatRangeWithReference } from "@/lib/calendarLinks";
import { CALENDAR_LABELS } from "./CalendarCta";
import { SEASON2_CURRICULUM, episodeTitle } from "@shared/season2Curriculum";

vi.mock("@/components/AnimatedSection", () => ({
  AnimatedSection: ({ children, as: Tag = "div", ...rest }: { children: React.ReactNode; as?: string } & Record<string, unknown>) => {
    const Comp = (Tag || "div") as "div";
    return <Comp {...rest}>{children}</Comp>;
  },
}));

vi.mock("wouter", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

// The live schedule comes from the server; before it answers, the hook serves
// every week on the time the Season opened on, which is what these tests pin.
vi.mock("@/hooks/useSeasonSchedule", async () => {
  const { SEASON_SCHEDULES, seasonSessionsOn, seasonSlot } = await import("@shared/seasonSchedule");
  const config = SEASON_SCHEDULES["Season 2"];
  return {
    useSeasonSchedule: () => ({
      config,
      sessions: seasonSessionsOn(config, config.opening).map((s) => ({ ...s, title: null, status: "upcoming" })),
      scheduled: seasonSlot(config.opening.key, config.opening.hourPT),
      loaded: false,
      // Before the vote's decision the opening time is the real one.
      ready: true,
      data: undefined,
      query: {},
    }),
  };
});

// The pause state comes from the server. Running by default; the pause tests
// below flip it.
const pauseState = vi.hoisted(() => ({ season2: false, open_access: false }));
vi.mock("@/components/LivePauseNotice", () => ({
  useLivePause: () => ({ ...pauseState, any: pauseState.season2 || pauseState.open_access }),
  LivePauseNotice: () => <div role="note">Live sessions are on pause</div>,
}));

/** Where Season Two's sessions stand while the pause is off. */
const season = vi.hoisted(() => ({ phase: "running", setByHand: false, span: null as string | null, back: null as string | null }));
vi.mock("@/components/CallTimeVoteNudge", () => {
  const phase = () => (pauseState.season2 ? "paused" : season.phase);
  return {
    useSeasonCalls: phase,
    useSeasonStanding: () => ({ phase: phase(), voteOpen: !season.setByHand && ["before", "running", "between"].includes(phase()), setByHand: season.setByHand, span: season.span, back: season.back }),
  };
});

const WEEK_1 = episodeTitle(SEASON2_CURRICULUM[0]!);
const WEEK_13 = episodeTitle(SEASON2_CURRICULUM[12]!);

describe("the line about the thirteen weeks", () => {
  const line = () => screen.getByText(/Thirteen weekly sessions/).textContent;
  afterEach(() => { season.span = null; season.back = null; season.setByHand = false; pauseState.open_access = false; });

  it("Season Two back while Open Access is still paused: its dates, one line about the other calls, and no pause notice", () => {
    pauseState.open_access = true;
    season.back = "Weeks 7 to 13 run January 27 through March 17, 2027.";
    render(<Season2Calendar />);
    expect(line()).toMatch(/^Thirteen weekly sessions\. Weeks 7 to 13 run January 27 through March 17, 2027\. Selection Day/);
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.getByText("The monthly Open Access calls are still on pause.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Season Two episodes" })).toBeInTheDocument();
  });

  it("gives the live dates, each with its own year, and none before they load", () => {
    render(<Season2Calendar />);
    expect(line()).toMatch(/^Thirteen weekly sessions\. Selection Day/);
    season.span = "September 26 through December 23, 2026";
    render(<Season2Calendar />);
    expect(screen.getAllByText(/Thirteen weekly sessions/)[1]).toHaveTextContent("Thirteen weekly sessions, September 26 through December 23, 2026. Selection Day");
  });

  it("credits the vote only while the vote decides", () => {
    render(<Season2Calendar />);
    expect(line()).toMatch(/The land projects pick the weekly time on the Season Schedule, and every date here follows it\./);
    cleanup();
    season.setByHand = true;
    render(<Season2Calendar />);
    expect(line()).toMatch(/Every week is on the Season Schedule\.$/);
    expect(line()).not.toMatch(/pick the weekly time/);
  });
});

describe("Season2Calendar", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-02T15:00:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
    pauseState.season2 = false;
    pauseState.open_access = false;
    season.phase = "running";
    season.setByHand = false;
    season.span = null;
  });

  it("shows only the pause notice, with no calendar links, when both series are paused", () => {
    pauseState.season2 = true;
    pauseState.open_access = true;
    const { container } = render(<Season2Calendar />);
    expect(screen.getByRole("note")).toHaveTextContent("Live sessions are on pause");
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.filter((h) => /calendar|webcal|\.ics/i.test(h))).toEqual([]);
    expect(screen.queryByText(/NEXT SESSION/)).toBeNull();
  });

  it("hides only the paused series' dates and every feed link when one series is paused", () => {
    pauseState.open_access = true;
    const { container } = render(<Season2Calendar />);
    expect(screen.getByText("The monthly Open Access calls are still on pause.")).toBeInTheDocument();
    expect(screen.queryByText(/NEXT SESSION/)).toBeNull();
    expect(screen.getByText("Season Two episodes")).toBeInTheDocument();
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.some((h) => h.includes(CALENDAR_FEEDS.all.webcalUrl))).toBe(false);
    expect(hrefs.some((h) => h.includes(CALENDAR_FEEDS.openAccess.webcalUrl))).toBe(false);
  });

  /** Both lists ship collapsed; open them so the sweeping assertions see every card. */
  function expandAll() {
    for (const re of [/Show \d+ more sessions/i, /Show \d+ more episodes/i]) {
      fireEvent.click(screen.getByRole("button", { name: re }));
    }
  }

  it.each(["between", "finished"])("offers no Season Two dates when its sessions are %s, and keeps the Open Access ones", (phase) => {
    season.phase = phase;
    const { container } = render(<Season2Calendar />);
    expect(screen.getByRole("heading", { name: "Open Access Sessions" })).toBeInTheDocument();
    expect(screen.queryByText(WEEK_1)).toBeNull();
    expect(container.textContent).not.toMatch(/Thirteen weekly sessions|All 13 weekly episodes|all thirteen Season Two episodes/);
    const said = "Season Two's next sessions have no dates yet. If your project is in the Season, we will email you when the next dates are set.";
    if (phase === "between") expect(container).toHaveTextContent(said);
    else expect(container).not.toHaveTextContent(said);
  });

  it.each(["unknown", "between"])("while the Season's sessions are %s, asks nobody to put the Season on a calendar", (phase) => {
    season.phase = phase;
    const { container } = render(<Season2Calendar />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Put the open sessions on your calendar");
    expect(container.textContent).not.toMatch(/Thirteen weekly sessions|All 13 weekly episodes|Season Two episode/);
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href") ?? "");
    expect(hrefs).not.toContain(CALENDAR_FEEDS.season2.webcalUrl);
    expect(hrefs).not.toContain(CALENDAR_FEEDS.all.webcalUrl);
    expect(hrefs).toContain(CALENDAR_FEEDS.openAccess.webcalUrl);
    // What "between" says, only a page that knows can say.
    if (phase === "unknown") expect(container.textContent).not.toMatch(/no dates yet/);
  });

  it("with nothing to add, invites nobody to add it", () => {
    season.phase = "between";
    pauseState.open_access = true;
    render(<Season2Calendar />);
    expect(screen.getAllByRole("heading", { level: 2 })[0]).toHaveTextContent("Season Two sessions");
    expect(screen.queryByText(/on your calendar|Subscribe once/)).toBeNull();
  });

  it("says what the next session is about and who the sessions are for", () => {
    render(<Season2Calendar />);

    // Sept 10 has a topic set; it must surface on the card, not just the date.
    expect(screen.getByText("All things Season Two")).toBeInTheDocument();
    expect(screen.getByText(/Come ask your questions and meet some of the cohort/i)).toBeInTheDocument();
    expect(screen.getByText(/More of them show up on selection day/i)).toBeInTheDocument();

    // And the standing pitch says who it is for and that it costs nothing.
    expect(screen.getByText(/A monthly session for anyone and everyone/i)).toBeInTheDocument();
    expect(screen.getByText(/Free, no commitment, no pitch required/i)).toBeInTheDocument();
  });

  it("collapses every date after the first by default", () => {
    render(<Season2Calendar />);

    // One Open Access card (the next one) and one episode card (Week 1).
    expect(screen.getAllByText("Open Access Session").length).toBe(1);
    expect(screen.getByText(WEEK_1)).toBeInTheDocument();
    expect(screen.queryByText(WEEK_13)).toBeNull();

    // The subscribe-once CTA stays the primary action while collapsed.
    expect(screen.getByText("All 13 weekly episodes")).toBeInTheDocument();

    const sessionsToggle = screen.getByRole("button", { name: /Show \d+ more sessions/i });
    expect(sessionsToggle).toHaveAttribute("aria-expanded", "false");

    expandAll();

    expect(screen.getAllByText("Open Access Session").length).toBeGreaterThan(1);
    expect(screen.getByText(WEEK_13)).toBeInTheDocument();
    expect(sessionsToggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("button", { name: /Show fewer dates/i }).length).toBe(2);
  });

  /**
   * This test used to assert the opposite: that every card carried a single
   * "Subscribe" link pointing at CALENDAR_SUBSCRIBE_WEBCAL. It passed for as
   * long as Google Calendar users were unable to subscribe at all, because
   * `webcal://` is an OS protocol handler Google's web app never sees. The rule
   * worth pinning is that no subscribe control offers only one destination.
   */
  it("never offers a subscribe link without both Google and Apple", () => {
    render(<Season2Calendar />);
    expandAll();

    expect(screen.queryByRole("link", { name: "Subscribe" })).toBeNull();

    const google = screen.getAllByRole("link", { name: CALENDAR_LABELS.google });
    const apple = screen.getAllByRole("link", { name: CALENDAR_LABELS.apple });
    expect(google.length).toBe(apple.length);
    expect(google.length).toBeGreaterThan(0);

    // The "all 13 weekly episodes" card subscribes to the Season 2 feed, and
    // its Apple counterpart points at the same feed over webcal.
    const hrefs = google.map((a) => a.getAttribute("href"));
    expect(hrefs).toContain(CALENDAR_FEEDS.season2.googleUrl);
    expect(apple.map((a) => a.getAttribute("href"))).toContain(CALENDAR_FEEDS.season2.webcalUrl);
  });

  it("points one-shot Google links at the 11:00 PT instants, not 8am PT or 1pm ET", () => {
    render(<Season2Calendar />);
    expandAll();

    const hrefs = screen
      .getAllByRole("link", { name: /Google Calendar/ })
      .map((a) => a.getAttribute("href") ?? "");

    const sep10 = NEW_MOON_SESSIONS.find((s) => s.date === "2026-09-10")!;
    expect(hrefs).toContain(openAccessGoogleUrl(sep10));
    expect(hrefs.some((h) => h.includes("dates=20261011T180000Z/20261011T200000Z"))).toBe(true);
    expect(hrefs.some((h) => h.includes("dates=20260926T180000Z/20260926T200000Z"))).toBe(true);
    expect(hrefs.some((h) => h.includes("dates=20261219T190000Z/20261219T210000Z"))).toBe(true);

    expect(hrefs.some((h) => h.includes("T150000Z"))).toBe(false);
    expect(hrefs.some((h) => h.includes("20260910T170000Z"))).toBe(false);
    expect(hrefs.some((h) => h.includes("20261010T170000Z"))).toBe(false);

    expect(screen.getByText(WEEK_1)).toBeInTheDocument();
    expect(screen.getByText(WEEK_13)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /See the full season schedule/i })).toHaveAttribute("href", "/schedule");
  });

  /**
   * Times are rendered in the reader's zone now, so this asserts the wiring
   * rather than a fixed string: whatever zone the test runs in, the card shows
   * what our own formatter produces for that instant. The formatter's output
   * per zone is pinned in lib/calendarLinks.test.ts, which passes zones
   * explicitly instead of depending on the machine.
   */
  it("shows the next session's time in the reader's own zone", () => {
    render(<Season2Calendar />);
    const sep10 = NEW_MOON_SESSIONS.find((s) => s.date === "2026-09-10")!;
    const expected = formatRangeWithReference(
      parseCompactUtc(sep10.startUtc),
      parseCompactUtc(sep10.endUtc),
    );
    expect(screen.getByText(expected)).toBeInTheDocument();
    expect(screen.queryByText(/8:00 AM/)).toBeNull();
  });

  it("offers all three feeds, with everything at the top", () => {
    // Rye, 2026-09-07: the everything feed leads, the open-sessions feed sits
    // with the open sessions, and the season feed with the episodes. A reader
    // who has decided they want the season should not have to scroll past two
    // sections of individual dates to find the button that adds all of it.
    render(<Season2Calendar />);

    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toContain(CALENDAR_FEEDS.all.googleUrl);
    expect(hrefs).toContain(CALENDAR_FEEDS.all.webcalUrl);
    expect(hrefs).toContain(CALENDAR_FEEDS.openAccess.googleUrl);
    expect(hrefs).toContain(CALENDAR_FEEDS.openAccess.webcalUrl);
    expect(hrefs).toContain(CALENDAR_FEEDS.season2.googleUrl);
    expect(hrefs).toContain(CALENDAR_FEEDS.season2.webcalUrl);

    // "Everything" comes before the Open Access heading in document order.
    const everything = screen.getByText("Everything");
    const openHeading = screen.getByText("Open Access Sessions");
    expect(
      everything.compareDocumentPosition(openHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("points people who are not in the cohort at the livestream", () => {
    // Weeks 2 to 13 are cohort working sessions, so for everyone else the
    // livestream is how they attend. The calendar says when; this says where.
    render(<Season2Calendar />);
    const yt = screen.getByRole("link", { name: /Subscribe on YouTube/i });
    expect(yt.getAttribute("href")).toBe(SEEDS_YOUTUBE_SUBSCRIBE_URL);
    expect(yt.className).toContain("min-h-[44px]");
  });
});
