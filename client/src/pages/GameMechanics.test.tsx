/**
 * /game-mechanics and invites. The page said no invite earns anything, then
 * asked a Co-Creator to invite someone and promised a thread on the map for
 * each. No invite counts toward a tier (server/lib/citizenship.ts and
 * tierDetector.ts), and no map or tree draws one.
 *
 * And its settings: three tier settings that no code compares were listed as if
 * they were asked for, and gratitude read as a number of tokens where the check
 * counts different people (2026-12-23).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));

import { mockData } from "../../../harness/trpc-stub";
import GameMechanics from "./GameMechanics";

const body = () => document.body.textContent ?? "";
const variable = (id: number, category: string, key: string, value: string) => ({
  id, category, subcategory: null, key, displayName: key, description: null, value, valueType: "integer", unit: null, minValue: null, maxValue: null,
});

/** A setting's own column: its name, its tip, its key, and the note if it has one. */
const row = (key: string) => screen.getAllByText(key).find((el) => el.className.includes("font-mono"))!.parentElement!;

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
  mockData["game.listVariables"] = [
    variable(1, "scoring", "referral.reward.rgen", "50.000000"),
    variable(2, "citizenship", "citizenship.co_creator.min_gratitude_sent", "7.000000"),
  ];
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of Object.keys(mockData)) delete mockData[k];
});

describe("/game-mechanics", () => {
  it("says no invite earns anything, and says nothing else about invites", () => {
    render(<GameMechanics />);
    expect(screen.getByText("Not in use today. No invite earns this.")).toBeInTheDocument();
    // The whole tree section is on the page, so the thread is missing because it is gone.
    expect(screen.getByRole("heading", { name: "Living Tree" })).toBeInTheDocument();
    expect(screen.getByText("Root 9: Health")).toBeInTheDocument();
    expect(body()).not.toMatch(/invitations|invite at least|trees you invited|mycelium/i);
  });

  it("says which tier settings are not in use, and that gratitude counts different people", () => {
    const keys = [
      "citizenship.co_creator.min_fire_quest", "citizenship.co_creator.min_rites", "citizenship.steward.min_epic_quests",
      "citizenship.co_creator.min_gratitude_sent", "citizenship.co_creator.min_seasons",
    ];
    mockData["game.listVariables"] = keys.map((key, i) => variable(i + 1, "citizenship", key, "1.000000"));
    render(<GameMechanics />);
    const said = (key: string) => row(key).textContent;
    for (const key of keys.slice(0, 3)) expect(said(key)).toContain("Not in use today. No tier asks for it.");
    expect(said(keys[3])).toContain("Counts different people. Thanking one person twice counts once.");
    expect(said(keys[4])).not.toMatch(/Not in use|Counts different/);
  });

  it.each([
    ["citizenship.co_creator.min_fire_quest", "Whether you must complete the Fire quest to reach Co-Creator.", "Kept from an earlier design. The nightly check for tiers does not use it."],
    ["citizenship.co_creator.min_rites", "Seasonal rites you need to complete to reach Co-Creator.", "Kept from an earlier design. The nightly check for tiers does not use it."],
    ["citizenship.steward.min_epic_quests", "Epic quests you need to complete to reach Steward.", "Kept from an earlier design. The nightly check for tiers does not use it."],
    ["referral.reward.signup", "$ReGen you earn when someone you invited creates an account.", "Kept from an earlier design. Nothing on the site uses it."],
  ])("the tip beside %s agrees with its note", async (key, description, tip) => {
    mockData["game.listVariables"] = [{ ...variable(1, "citizenship", key, "1.000000"), description }];
    render(<GameMechanics />);
    fireEvent.click(within(row(key)).getByRole("button", { name: "Explain this variable" }));
    expect(await screen.findByText(tip)).toBeInTheDocument();
    expect(body()).not.toContain(description);
  });

  it("a setting that is in use keeps the tip from the database", async () => {
    const key = "citizenship.co_creator.min_seasons";
    const description = "Seasons of activity needed to reach Co-Creator.";
    mockData["game.listVariables"] = [{ ...variable(1, "citizenship", key, "1.000000"), description }];
    render(<GameMechanics />);
    fireEvent.click(within(row(key)).getByRole("button", { name: "Explain this variable" }));
    expect(await screen.findByText(description)).toBeInTheDocument();
  });

  it("asks of a Co-Creator what the nightly check asks, with the live number", () => {
    render(<GameMechanics />);
    const requirements = within(screen.getByRole("heading", { name: "Co-Creator" }).closest("div.rounded-2xl") as HTMLElement)
      .getByRole("heading", { name: "Requirements" }).parentElement!;
    expect(within(requirements).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "+Gratitude sent to 7+ different people",
      "+Active for 2+ seasons",
      "+Reputation above 15th percentile",
    ]);
  });
});
