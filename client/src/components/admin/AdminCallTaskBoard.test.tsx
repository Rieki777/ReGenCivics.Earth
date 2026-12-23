/** The admin board keeps the example bounties in sight, named for what they are and apart from real work. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../../harness/trpc-stub"));

import { mockData } from "../../../../harness/trpc-stub";
import { emptyCallTaskBoardCounts } from "@shared/callTaskBoard";
import { AdminCallTaskBoard } from "./AdminCallTaskBoard";

const board = (examples: object[]) => {
  mockData["bounties.adminCallTaskBoard"] = { rows: [], examples, counts: emptyCallTaskBoardCounts() };
  render(<AdminCallTaskBoard />);
};
afterEach(() => { for (const k of Object.keys(mockData)) delete mockData[k]; });

describe("AdminCallTaskBoard", () => {
  it("lists the examples, and says the public can't see or claim them", () => {
    board([{ id: 5, title: "An invented bounty", createdAt: "2026-07-02T17:59:12Z" }]);
    const examples = screen.getByRole("region", { name: "Examples (1)" });
    expect(within(examples).getByText("An invented bounty")).toBeInTheDocument();
    expect(examples).toHaveTextContent("not shown on /bounties");
    expect(examples).toHaveTextContent("nobody can claim them");
  });

  it("has no such section when there are none", () => {
    board([]);
    expect(screen.queryByText(/Examples/)).toBeNull();
  });
});
