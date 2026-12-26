// @vitest-environment jsdom
/**
 * The church's giving page. From July to December 2026 its "Give now" led to
 * regencivics.earth, away from the form higher up on the same page, and the
 * sentence beside it said giving flows through ReGen Civics.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./DonateOptions", () => ({ default: () => <p>The giving form</p> }));
vi.mock("./CoreImage", () => ({ default: () => null }));

import Donate from "./Donate";

afterEach(cleanup);

describe("the church's giving page", () => {
  it("leads Give now to the form on this page", () => {
    const { container } = render(<Donate />);
    const at = screen.getByRole("link", { name: "Give now" }).getAttribute("href") ?? "";
    expect(at).toMatch(/^#[a-z]/);
    expect(container.querySelector(at)?.textContent).toContain("The giving form");
  });

  it("never says a gift goes by way of ReGen Civics", () => {
    const { container } = render(<Donate />);
    expect(container.textContent).not.toMatch(/ReGen Civics/);
    expect(container.querySelector('a[href*="regencivics.earth"]')).toBeNull();
  });
});
