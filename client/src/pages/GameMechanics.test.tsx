/**
 * /game-mechanics and invites. The page said no invite earns anything, then
 * asked a Co-Creator to invite someone and promised a thread on the map for
 * each. No invite counts toward a tier (server/lib/citizenship.ts and
 * tierDetector.ts), and no map or tree draws one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));

import { mockData } from "../../../harness/trpc-stub";
import GameMechanics from "./GameMechanics";

const body = () => document.body.textContent ?? "";
const variable = (id: number, category: string, key: string, value: string) => ({
  id, category, subcategory: null, key, displayName: key, description: null, value, valueType: "integer", unit: null, minValue: null, maxValue: null,
});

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
