/**
 * /apply/status (build spec bundle 1, sections 16.3 and 16.4): a signed-out
 * reader gets a way to sign in and come back, and an accepted founder's
 * status card links every next step, with the wizard opened on their project.
 * No line promises an emailed decision (section 15, question 11).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

type App = {
  id: number;
  projectName: string;
  status: string;
  location: string;
  season?: number | null;
  submittedAt?: string | null;
};

const h = vi.hoisted(() => ({
  user: { id: 1, role: "user" } as { id: number; role: string } | null,
  apps: [] as App[],
  voted: null as boolean | null,
  /** events.livePause; undefined is a request that has not answered. */
  pause: undefined as { season2: boolean; open_access: boolean } | undefined,
  /** seasonSchedule.state, the Season's own rows. */
  season: undefined as unknown,
}));

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({}),
    events: { livePause: { useQuery: () => ({ data: h.pause, isLoading: h.pause === undefined }) } },
    applications: {
      myApplications: { useQuery: () => ({ data: h.apps, isLoading: false }) },
    },
    tools: {
      options: { useQuery: () => ({ data: [{ id: 1, name: "Hylo", slug: "hylo", toolKind: null }] }) },
      projectTools: { useQuery: () => ({ data: [] }) },
      setProjectTools: { useMutation: () => ({ mutate: () => {}, isPending: false, isError: false }) },
    },
    seasonSchedule: {
      state: { useQuery: () => ({ data: h.season }) },
      linkMyVote: {
        useMutation: (opts?: { onSuccess?: (r: { voted: boolean }) => void }) => ({
          mutate: () => { if (h.voted !== null) opts?.onSuccess?.({ voted: h.voted }); },
        }),
      },
    },
  },
}));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user, loading: false }) }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));

import ApplyStatus from "./ApplyStatus";
import { PAUSED_SEASON_STATE, RUNNING_NOW, RUNNING_SEASON_STATE } from "../../../harness/seasonFixtures";
import { projectPathForApplication } from "@shared/projectKey";
import { READINESS_HREF } from "@shared/crowdpoolReadiness";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { VILLAGE_OS_OFFER, VILLAGE_OS_PATH } from "@shared/villageOsOffer";

/** Before the Season 2 opening day (March 2027), so the default day shows. */
const BEFORE_OPENING = new Date(Date.UTC(2026, 9, 9));

function app(over: Partial<App>): App {
  return { id: 7, projectName: "Hill Farm", status: "submitted", location: "Vermont", season: 2, ...over };
}

const hrefOf = (name: string | RegExp) => screen.getByRole("link", { name }).getAttribute("href");

describe("/apply/status", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(RUNNING_NOW) });
    h.voted = null;
    h.pause = { season2: false, open_access: false };
    h.season = RUNNING_SEASON_STATE;
    h.user = { id: 1, role: "user" };
    h.apps = [];
  });
  afterEach(() => { vi.useRealTimers(); });

  it("gives a signed-out reader Sign in, back to this page, above Return to Apply", () => {
    h.user = null;
    render(<ApplyStatus />);
    const signIn = screen.getByRole("link", { name: "Sign in" });
    expect(signIn).toHaveAttribute("href", "/sign-in?returnTo=%2Fapply%2Fstatus");
    const back = screen.getByRole("link", { name: "Return to Apply" });
    expect(back).toHaveAttribute("href", "/apply");
    expect(signIn.compareDocumentPosition(back) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("links an approved founder's four next steps, with the wizard opened on their project", () => {
    h.apps = [app({ id: 7, status: "approved" })];
    render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(hrefOf(/Join the sessions/)).toBe("/season-schedule");
    expect(hrefOf(/What the review checks/)).toBe(READINESS_HREF);
    expect(hrefOf(/Open your project page/)).toBe(projectPathForApplication(7, "Hill Farm"));
    expect(hrefOf(/Start your campaign/)).toBe("/create-campaign?application=7");
    expect(screen.getByText("Crowdpooling opens together on 20 March 2027 by default.")).toBeInTheDocument();
    expect(screen.getByText("Hill Farm is accepted. Being accepted means your project meets the minimum criteria to take part in crowdpooling.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Join the Community/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Play the Game/ })).toBeNull();
  });

  it("offers Village OS hosting to an accepted Season 2 project, and not to another season", () => {
    h.apps = [app({ status: "active", season: 2 })];
    const { unmount } = render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(hrefOf(/Get your Village OS/)).toBe(VILLAGE_OS_PATH);
    expect(screen.getByText(VILLAGE_OS_OFFER.board.hostedLine)).toBeInTheDocument();
    expect(screen.getByText("Hill Farm is taking part in Season 2. Start or check your campaign from your project page.")).toBeInTheDocument();
    unmount();
    h.apps = [app({ status: "approved", season: 1 })];
    render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(screen.queryByRole("link", { name: /Get your Village OS/ })).toBeNull();
  });

  it("links the Village OS 1.0 profile for a Season 2 project that applied, and not for another season", () => {
    h.apps = [app({ status: "submitted", season: 2 })];
    const { unmount } = render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(hrefOf("Open your Village OS 1.0")).toBe("/apply/village?a=7");
    unmount();
    for (const other of [app({ status: "approved", season: 1 }), app({ status: "submitted", season: 3 })]) {
      h.apps = [other];
      const view = render(<ApplyStatus now={BEFORE_OPENING} />);
      expect(screen.queryByRole("link", { name: "Open your Village OS 1.0" })).toBeNull();
      view.unmount();
    }
  });

  it("names the accepted and taking-part steps for what they mean", () => {
    h.apps = [app({ status: "active" })];
    render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(screen.getByText("Accepted")).toBeInTheDocument();
    expect(screen.getByText("Meets the minimum criteria to take part in crowdpooling")).toBeInTheDocument();
    expect(screen.getByText("Taking part")).toBeInTheDocument();
    expect(screen.getByText("In this season's sessions and crowdpooling round")).toBeInTheDocument();
  });

  it("promises no decision email while an application is in review", () => {
    for (const status of ["submitted", "under_review"]) {
      h.apps = [app({ status })];
      const { container, unmount } = render(<ApplyStatus now={BEFORE_OPENING} />);
      expect(container.textContent).not.toMatch(/in touch|1.2 weeks|email you|notified/i);
      // Other statuses keep today's two links.
      expect(hrefOf(/Join the Community/)).toBe("/community");
      expect(screen.queryByRole("link", { name: /Start your campaign/ })).toBeNull();
      unmount();
    }
  });

  it("tells a paused founder to write to us, and offers no campaign links", () => {
    h.apps = [app({ status: "inactive" })];
    render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(screen.getByRole("link", { name: "Write to us" })).toHaveAttribute("href", "/connect");
    expect(screen.queryByRole("link", { name: /Start your campaign/ })).toBeNull();
  });

  /** Each timeline step's label and state, in order. */
  function steps(container: HTMLElement): string[] {
    return Array.from(container.querySelectorAll("[data-step-state]")).map(
      (el) => `${el.querySelector("p")?.textContent}:${el.getAttribute("data-step-state")}`,
    );
  }

  it("never marks Accepted as the current step of a rejected application", () => {
    h.apps = [app({ status: "rejected" })];
    const { container } = render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(steps(container)).toEqual([
      "Draft:complete",
      "Submitted:complete",
      "Under Review:complete",
      "Accepted:pending",
      "Taking part:pending",
    ]);
    expect(container.querySelector('[aria-current="step"]')).toBeNull();
  });

  it("reads a paused application's steps as complete up to Accepted", () => {
    h.apps = [app({ status: "inactive" })];
    const { container } = render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(steps(container)).toEqual([
      "Draft:complete",
      "Submitted:complete",
      "Under Review:complete",
      "Accepted:complete",
      "Taking part:pending",
    ]);
  });

  it("marks Under Review current when changes are requested, with the steps before it complete", () => {
    h.apps = [app({ status: "changes_requested" })];
    const { container } = render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(steps(container)).toEqual([
      "Draft:complete",
      "Submitted:complete",
      "Under Review:current",
      "Accepted:pending",
      "Taking part:pending",
    ]);
  });

  it("ticks a step the project has reached, and keeps the clock for one it is waiting on", () => {
    const icons = (status: string) => {
      h.apps = [app({ status })];
      const { container, unmount } = render(<ApplyStatus now={BEFORE_OPENING} />);
      const current = container.querySelector('[data-step-state="current"]')!;
      const found = { clock: current.querySelectorAll(".lucide-clock").length, tick: current.querySelectorAll(".lucide-circle-check, .lucide-check-circle-2, .lucide-circle-check-big").length };
      unmount();
      return found;
    };
    expect(icons("under_review")).toEqual({ clock: 1, tick: 0 });
    expect(icons("approved")).toEqual({ clock: 0, tick: 1 });
    expect(icons("active")).toEqual({ clock: 0, tick: 1 });
  });

  it("drops the default day once crowdpooling has opened", () => {
    h.apps = [app({ status: "approved" })];
    render(<ApplyStatus now={new Date(Date.UTC(2027, 3, 1))} />);
    expect(screen.queryByText(/opens together on/)).toBeNull();
  });

  it("uses no em dash", () => {
    h.apps = [app({ status: "approved" })];
    const { container } = render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(container.textContent).not.toContain(String.fromCharCode(0x2014));
  });

  it("asks an accepted founder who has not voted to vote for the Season's call time", () => {
    h.apps = [app({ status: "approved" })];
    h.voted = false;
    render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(screen.getByText(/haven't voted for a call time yet/)).toBeDefined();
    expect(hrefOf(/Vote for your Season's call time/)).toBe("/season-schedule");
  });

  it("says so once they have voted", () => {
    h.apps = [app({ status: "approved" })];
    h.voted = true;
    render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(screen.queryByText(/haven't voted/)).toBeNull();
    expect(screen.getByText(/You have voted for your Season's call time/)).toBeDefined();
  });

  it("while the calls are paused: the recordings take the place of the vote and the sessions", () => {
    h.apps = [app({ status: "approved" })];
    h.voted = false;
    h.pause = { season2: true, open_access: true };
    h.season = PAUSED_SEASON_STATE;
    render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(screen.getByText(LIVE_PAUSE_NOTICE.heading)).toBeInTheDocument();
    expect(screen.getByText(LIVE_PAUSE_NOTICE.whenBack)).toBeInTheDocument();
    expect(hrefOf(new RegExp(LIVE_PAUSE_NOTICE.recordingsLabel))).toBe("/recordings");
    expect(screen.queryByText(/voted/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Join the sessions/ })).toBeNull();
    // The steps that don't need a call stay.
    expect(hrefOf(/Start your campaign/)).toBe("/create-campaign?application=7");
  });

  it("before the first session: the vote and the sessions are there", () => {
    vi.setSystemTime(new Date("2026-09-20T18:00:00Z"));
    h.apps = [app({ status: "approved" })];
    h.voted = false;
    h.season = { ...RUNNING_SEASON_STATE, sessions: RUNNING_SEASON_STATE.sessions.map((s) => ({ ...s, status: "upcoming" })) };
    render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(hrefOf(/Vote for your Season's call time/)).toBe("/season-schedule");
    expect(screen.getByRole("link", { name: /Join the sessions/ })).toBeInTheDocument();
  });

  // Six weeks ran and seven are still to come, whatever the planned dates do.
  it.each(["2026-12-23T18:00:00Z", "2027-01-05T18:00:00Z"])("on %s with no dates set: the vote, and that the dates will come by email", (day) => {
    vi.setSystemTime(new Date(day));
    h.apps = [app({ status: "approved" })];
    h.voted = false;
    h.season = PAUSED_SEASON_STATE;
    render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(screen.getByText("The next dates are not set yet. We will email you when they are.")).toBeInTheDocument();
    expect(hrefOf(/Vote for your Season's call time/)).toBe("/season-schedule");
    expect(screen.queryByRole("link", { name: /Join the sessions/ })).toBeNull();
  });

  it("once every week has run: no vote and no sessions to join", () => {
    vi.setSystemTime(new Date("2027-03-10T18:00:00Z"));
    h.apps = [app({ status: "approved" })];
    h.voted = true;
    h.season = { ...RUNNING_SEASON_STATE, sessions: RUNNING_SEASON_STATE.sessions.map((s) => ({ ...s, status: "completed" })) };
    render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(screen.queryByText(/voted/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Join the sessions/ })).toBeNull();
  });

  it.each([
    ["the pause has not answered", () => { h.pause = undefined; }],
    ["the sessions have not loaded", () => { h.season = undefined; }],
  ])("offers neither the vote nor the pause while %s", (_what, arrange) => {
    h.apps = [app({ status: "approved" })];
    h.voted = false;
    arrange();
    render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(screen.queryByText(/voted/)).toBeNull();
    expect(screen.queryByText(LIVE_PAUSE_NOTICE.heading)).toBeNull();
  });

  it("lets the project pick the library tools it uses", () => {
    h.apps = [app({ status: "approved" })];
    render(<ApplyStatus now={BEFORE_OPENING} />);
    expect(screen.getByText("Tools your project uses")).toBeDefined();
    expect(screen.getByRole("button", { name: /Hylo/ }).getAttribute("aria-pressed")).toBe("false");
  });
});
