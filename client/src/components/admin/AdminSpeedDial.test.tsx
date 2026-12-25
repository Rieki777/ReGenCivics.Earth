/** "Ask" opens the assistant. Where there is none it did nothing at all (2026-12-23). */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/trpc", () => import("../../../../harness/trpc-stub"));

import { AdminChrome } from "./AdminChrome";

describe("Ask, on the admin's pages", () => {
  it("is there only where the assistant is", async () => {
    const opened = vi.fn();
    window.addEventListener("admin-ea-open", opened);
    const { rerender } = render(<AdminChrome activeTab="ship"><p>Ship</p></AdminChrome>);
    await userEvent.click(screen.getByRole("button", { name: /quick access|Open quick/i }));
    expect(screen.queryByRole("button", { name: "Ask" })).toBeNull();
    rerender(<AdminChrome activeTab="overview" hasAssistant><p>Overview</p></AdminChrome>);
    const asks = screen.getAllByRole("button", { name: "Ask" });
    expect(asks).toHaveLength(2);
    for (const ask of asks) await userEvent.click(ask);
    expect(opened).toHaveBeenCalledTimes(2);
  });
});
