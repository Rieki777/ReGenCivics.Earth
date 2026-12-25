/**
 * Season Two page: asserts the load-bearing intentions of the 2026-09 remake
 * actually render, so a future edit cannot quietly drop one.
 *
 * The intentions (Rye, 2026-09-02):
 *  - showcase framing, and selection for RANGE across maturity/scale/approach
 *  - the graduation gate sits at the END of the season, >= 9 of 13
 *  - crowdpooling is the second filter, decided by the public
 *  - the cohort is the start of a cooperative network of land projects
 *    (2026-09-27: the fund became the cooperative, ADR-62)
 *  - a land project standing alone is one organ (organ framing, no fund)
 *  - 13 weeks, and not every project graduates
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { originalOfPicture } from "@shared/pictureAddress";
import Season2 from "./Season2";

vi.mock("@/components/AnimatedSection", () => ({
  AnimatedSection: ({ children, as: Tag = "div", ...rest }: { children: React.ReactNode; as?: string } & Record<string, unknown>) => {
    const Comp = (Tag || "div") as "div";
    return <Comp {...rest}>{children}</Comp>;
  },
}));

vi.mock("@/components/ReadableScrim", () => ({
  ReadableScrim: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/StickyThumbCta", () => ({ StickyThumbCta: () => null }));

// jsdom cannot play media; render the real src so placement stays assertable.
vi.mock("@/components/ViewportTriggeredVideo", () => ({
  ViewportTriggeredVideo: ({ src, ariaLabel, className }: { src: string; ariaLabel?: string; className?: string }) => (
    <video data-testid="vtv" src={src} aria-label={ariaLabel} className={className} />
  ),
}));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
// Live sessions running; the paused page has its own tests (Season2Status.test.tsx).
vi.mock("@/components/LivePauseNotice", () => ({
  useLivePause: () => ({ season2: false, open_access: false, any: false, loading: false }),
}));
vi.mock("@/components/CallTimeVoteNudge", () => ({ useSeasonStanding: () => ({ phase: "running", voteOpen: true, setByHand: false, span: "September 26 through December 19, 2026", back: null }) }));
vi.mock("@/components/Season2Calendar", () => ({ Season2Calendar: () => null }));

vi.mock("wouter", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

const body = () => document.body.textContent ?? "";

describe("Season2 page", () => {
  beforeEach(() => {
    // jsdom has no matchMedia; the page calls it for prefers-reduced-motion.
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-02T15:00:00.000Z"));
    render(<Season2 />);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("leads with the showcase framing, not a deficit framing", () => {
    expect(
      screen.getByRole("heading", { name: /Thirteen of the strongest plays in the\s+Infinite Game/i }),
    ).toBeTruthy();
    expect(body()).not.toMatch(/can't afford to\s+ignore/i);
  });

  it("renders the four-step season arc", () => {
    for (const step of ["Selected", "Built", "Graduated", "Pooled and funded"]) {
      expect(screen.getByRole("heading", { name: step })).toBeTruthy();
    }
  });

  it("puts the graduation gate at the end of the season, at nine of thirteen", () => {
    expect(body()).toMatch(/at least nine projects to graduate/i);
    expect(body()).toMatch(/we want all thirteen/i);
    // The old per-step gate must not come back.
    expect(body()).not.toMatch(/finalized their models for a given step/i);
  });

  it("states the thirteen weeks and that not every project graduates", () => {
    expect(body()).toMatch(/Thirteen weekly sessions, September 26 through December 19, 2026/i);
    expect(screen.getByRole("heading", { name: /Not every project graduates/i })).toBeTruthy();
  });

  it("frames crowdpooling as the second filter decided in public", () => {
    expect(
      screen.getByRole("heading", { name: /The world decides which projects are\s+worth pooling into/i }),
    ).toBeTruthy();
    expect(body()).toMatch(/nine forms of capital/i);
  });

  it("connects the graduated cohort to the cooperative network in design", () => {
    expect(screen.getByRole("heading", { name: /The cohort becomes\s+a network/i })).toBeTruthy();
    expect(body()).toMatch(/The cohort is the start of a cooperative network of land projects/i);
  });

  it("carries the organ framing and no fund or investment language", () => {
    expect(body()).toMatch(/A land project standing alone is one organ/i);
    // fund-claims-allow: the test names the retired phrases in order to assert they are gone
    for (const banned of [/index fund/i, /earmark/i, /investable/i, /ReGen Civics Fund/i]) {
      expect(body()).not.toMatch(banned);
    }
  });

  it("names ReGen Civics as the body, with land projects as the first organs", () => {
    expect(body()).toMatch(/ReGen Civics is the body we're building/i);
    expect(body()).toMatch(/Thirteen land projects are not the body on their own/i);
    expect(body()).toMatch(/other organs in the same body, and we grow\s+those in a future season/i);
    expect(body()).toMatch(/Today we start with land/i);
    // The cohort was never the body. This claim was wrong and must not return.
    expect(body()).not.toMatch(/projects presenting themselves as a network[\s\S]{0,40}is a body/i);
  });

  it("offers travel paths across the network", () => {
    expect(screen.getByRole("heading", { name: /Travel Paths Across the Network/i })).toBeTruthy();
    // The tile spells out the benefit; the fund section names it "freedom of movement".
    expect(body()).toMatch(/see the world and stay among their own network the whole way/i);
    expect(body()).toMatch(/travel, stay, and work at other projects in the alliance/i);
  });

  it("links the live campaigns page from the crowdpooling story", () => {
    const link = screen.getByRole("link", { name: /Browse live campaigns/i });
    expect(link.getAttribute("href")).toBe("/campaigns");
  });

  it("selects for range across maturity levels rather than ranking applicants", () => {
    expect(body()).toMatch(/different maturity levels/i);
    // An earlier-stage project is a real candidate, never "behind".
    expect(body()).not.toMatch(/competing from behind/i);
  });

  it("states the Season One selection rate", () => {
    expect(body()).toMatch(/13 projects out of the 43 that applied/i);
  });

  it("closes on the play CTA", () => {
    expect(
      screen.getByRole("heading", { name: /Show us your play in the Infinite Game to\s+regenerate our Earth/i }),
    ).toBeTruthy();
  });

  it("showcases the /land and /game animations in their spots", () => {
    const srcs = screen.getAllByTestId("vtv").map((v) => v.getAttribute("src"));

    // The game-board film sits where the static Infinite Games art used to be.
    expect(srcs).toContain("https://assets.regencivics.earth/TfYrpbnmJmpWuEeg.mp4");
    // Both quest animations from /game.
    expect(srcs).toContain("https://assets.regencivics.earth/ckVBEXxJKsydomeb.mp4");
    expect(srcs).toContain("https://assets.regencivics.earth/zpwWWhxtucLzomsE.mp4");
    // The land-transformation film carries the Renaissance band.
    expect(srcs).toContain("https://assets.regencivics.earth/XsPbGgILnGYjlRUh.mp4");

    // Videos go direct to R2: /api/img only 302-redirects for mp4.
    for (const src of srcs) expect(src).not.toMatch(/\/api\/img/);

    expect(screen.getByRole("heading", { name: /Every game is made of\s+quests/i })).toBeTruthy();
  });

  it("shows the ReGen Game path map on the roadmap", () => {
    const img = screen.getByAltText(/ReGen Game path map/i) as HTMLImageElement;
    expect(originalOfPicture(img.getAttribute("src")!)).toBe("/season2/game-journey.jpg");
    // The old portrait art was capped at 280px; the journey map runs full width.
    expect(img.className).toMatch(/w-full/);
    expect(img.className).not.toMatch(/max-w-\[280px\]/);
  });

  it("says it is free, and why, before the reader has to scroll for it", () => {
    // In the hero itself, not buried in the FAQ.
    expect(body()).toMatch(/Free to apply\. Free to take part\./i);
    expect(
      screen.getByRole("heading", { name: /Free to enter\.\s+Open-sourced on the way out\./i }),
    ).toBeTruthy();
    expect(body()).toMatch(/No fee to apply\. No fee to take part\./i);
    expect(body()).toMatch(/charging admission to the\s+on-ramp would be working against the goal/i);
  });

  it("names the funding gap and the civilizational goal", () => {
    expect(body()).toMatch(/Governments should be funding this work\. They are not, yet\./i);
    expect(body()).toMatch(/billions to\s+trillions this transition needs/i);
    expect(body()).toMatch(/a civilizational shift/i);
  });

  it("names the weight founders carry and money as permission", () => {
    expect(body()).toMatch(/Most land projects rest on one or two people carrying everything/i);
    expect(body()).toMatch(/acknowledgment systems track every kind of contribution/i);
    expect(body()).toMatch(/freedom\s+of movement/i);
    expect(body()).toMatch(/wait for funding to give it permission to start/i);
  });

  it("keeps the copy free of em-dashes", () => {
    expect(body()).not.toContain("—");
  });
});
