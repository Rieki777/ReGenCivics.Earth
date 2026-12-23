/**
 * /bounties, open and empty. Until 2026-12-23 the board was five invented
 * bounties. Without them the page said "0 open, 0 $ReGen available" above a row
 * of filters with nothing to filter, and gave the same "quiet" message when the
 * board had failed to load or a filter matched nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("wouter", async (original) => ({ ...(await original<typeof import("wouter")>()), useParams: () => ({ id: "41" }) }));

import { mockData, mutationLog } from "../../../harness/trpc-stub";
import { HOW_A_BOUNTY_STARTS } from "@shared/bountyCopy";
import Bounties from "./Bounties";
import BountyDetail from "./BountyDetail";

const body = () => document.body.textContent ?? "";
const bounty = (id: number, more: object = {}) => ({
  id, sourceType: "call_task", title: `Bounty ${id}`, body: "What needs doing.", tokenType: "regen", tier: "small", workStatus: "accepted",
  roleSlug: "incubator-guide", roleName: "Incubator Guide", roleCircle: "Projects Circle", roleColor: "#4a7c59", recordingTitle: null, evidenceQuote: null,
  createdAt: "2026-10-08T20:00:00Z", expiresAt: null, valuationBreakdown: { amount: 250 }, openRoles: [{ id: id * 10, role: "doer", amount: 250, payStatus: "unfilled" }],
  ...more,
});
const signIn = () => { mockData["auth.me"] = { id: 7, name: "Ana", role: "user" }; };

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
  mutationLog.length = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of Object.keys(mockData)) delete mockData[k];
});

describe("/bounties with nothing open", () => {
  beforeEach(() => { mockData["bounties.listBoard"] = []; });

  it("says so once, says how one starts, and has one thing to do today", () => {
    render(<Bounties />);
    expect(screen.getByRole("heading", { name: "No bounties are open right now" })).toBeInTheDocument();
    for (const step of HOW_A_BOUNTY_STARTS) expect(body()).toContain(step.title);
    expect(screen.getByRole("link", { name: /See the quests/ })).toHaveAttribute("href", "/quest");
    // Nothing to count, nothing to filter, and no pay for open work.
    expect(body()).not.toMatch(/\b0 open|\b0 \$ReGen|available/);
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("signed out, shows the way to propose one and back", () => {
    render(<Bounties />);
    expect(screen.getByRole("link", { name: "Sign in to propose one" })).toHaveAttribute("href", "/sign-in?returnTo=%2Fbounties");
  });

  it("signed in, offers one way to propose, with fields that say what they are and what is missing", async () => {
    signIn();
    render(<Bounties />);
    await userEvent.click(screen.getByRole("button", { name: "Propose a bounty" }));
    const send = screen.getByRole("button", { name: "Send for review" });
    await userEvent.click(send);
    const title = screen.getByRole("textbox", { name: "Title" });
    expect(title).toHaveFocus();
    expect(title).toHaveAccessibleDescription("Give it a title of 3 letters or more.");
    expect(mutationLog).toEqual([]);

    await userEvent.type(title, "Translate the guide");
    await userEvent.type(screen.getByRole("textbox", { name: "Details" }), "Into Spanish, for the farm.");
    await userEvent.click(send);
    expect(mutationLog).toEqual([{ path: "bounties.propose", input: { sourceType: "call_task", title: "Translate the guide", body: "Into Spanish, for the farm.", tier: "small" } }]);
  }, 30_000); // it types two fields out, which passes 5 seconds on a busy machine

  it("when the board didn't load, says that and never that nothing is open", () => {
    mockData["bounties.listBoard.error"] = true;
    render(<Bounties />);
    expect(body()).toMatch(/The board didn't load/);
    expect(body()).not.toMatch(/No bounties are open/);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

it("/bounties settles while the board is loading: it used to render without end until an answer came", () => {
  const renders = vi.fn(() => []);
  mockData["bounties.recentCompleted"] = renders;
  render(<Bounties />);
  expect(renders.mock.calls.length).toBeLessThan(10);
  expect(screen.getByText("Loading the board")).toBeInTheDocument();
  expect(body()).not.toMatch(/No bounties are open/);
});

describe("/bounties with work on it", () => {
  beforeEach(() => {
    mockData["bounties.listBoard"] = [bounty(41), bounty(42, { tier: "large", openRoles: [] })];
  });

  it("counts what can be claimed, and lists claimed work apart", () => {
    render(<Bounties />);
    expect(body()).toMatch(/1 open/);
    expect(body()).toMatch(/250 \$ReGen available/);
    const claimed = screen.getByRole("region", { name: "Already claimed" });
    expect(within(claimed).getByRole("link", { name: "Bounty 42" })).toHaveAttribute("href", "/bounties/42");
    expect(within(claimed).queryByRole("link", { name: /to claim/ })).toBeNull();
  });

  it("signed out, each open bounty links to signing in and comes back to that bounty", () => {
    render(<Bounties />);
    expect(screen.getByRole("link", { name: /Sign in to claim/ })).toHaveAttribute("href", "/sign-in?returnTo=%2Fbounties%2F41");
  });

  it("a filter that matches nothing says so and can be cleared", async () => {
    render(<Bounties />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Size" }), "medium");
    expect(body()).toMatch(/No bounty matches these filters/);
    expect(body()).not.toMatch(/No bounties are open/);
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("link", { name: "Bounty 41" })).toBeInTheDocument();
  });

  it("writes the role in white beside its colour, on the card and on its own page", () => {
    const card = render(<Bounties />);
    for (const label of screen.getAllByText("Incubator Guide · Projects Circle")) expect(label.style.color).toBe("");
    card.unmount();
    mockData["bounties.get"] = { ...bounty(41), roles: [{ id: 410, role: "doer", amount: 250, payStatus: "unfilled" }] };
    render(<BountyDetail />);
    expect(screen.getByText("Incubator Guide · Projects Circle").style.color).toBe("");
    expect(screen.getByRole("link", { name: "Sign in to claim" })).toHaveAttribute("href", "/sign-in?returnTo=%2Fbounties%2F41");
    expect(screen.getByText("Open")).toBeInTheDocument();
    expect(body()).not.toMatch(/accepted/i);
  });
});

describe("/bounties/:id with no bounty", () => {
  it("says it isn't on the board, and leads there", () => {
    mockData["bounties.get"] = null;
    render(<BountyDetail />);
    expect(screen.getByRole("heading", { name: "This bounty isn't on the board" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the bounties" })).toHaveAttribute("href", "/bounties");
  });

  it("when it didn't load, says that instead", () => {
    mockData["bounties.get.error"] = true;
    render(<BountyDetail />);
    expect(body()).toMatch(/This bounty didn't load/);
    expect(body()).not.toMatch(/isn't on the board/);
  });
});
