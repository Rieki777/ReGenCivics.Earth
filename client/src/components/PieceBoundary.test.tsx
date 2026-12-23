import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PieceBoundary } from "./PieceBoundary";
import ErrorBoundary from "./ErrorBoundary";

function Broken({ message }: { message: string }): never {
  throw new Error(message);
}

describe("PieceBoundary", () => {
  it("replaces only the piece whose file is gone, and leaves the field beside it", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <div>
        <textarea aria-label="Your post" defaultValue="Half a forum post" />
        <PieceBoundary label="This tab">
          <Broken message="Failed to fetch dynamically imported module: /assets/AdminEditsTab-old.js" />
        </PieceBoundary>
      </div>,
    );
    expect(screen.getByRole("status").textContent).toContain("This tab needs the new version of the site");
    expect((screen.getByLabelText("Your post") as HTMLTextAreaElement).value).toBe("Half a forum post");
  });

  it("says plainly when a piece failed for another reason", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <PieceBoundary>
        <Broken message="Cannot read properties of undefined" />
      </PieceBoundary>,
    );
    expect(screen.getByRole("status").textContent).toContain("This part could not load");
  });
});

describe("ErrorBoundary", () => {
  // The routes share one boundary in the Switch: an error on one page kept
  // showing on every page after it.
  it("starts clean on a new page", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    window.history.pushState(null, "", "/broken");
    const { rerender } = render(
      <ErrorBoundary>
        <Broken message="boom" />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    window.history.pushState(null, "", "/next");
    rerender(
      <ErrorBoundary>
        <p>The next page</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText("The next page")).toBeTruthy();
  });
});
