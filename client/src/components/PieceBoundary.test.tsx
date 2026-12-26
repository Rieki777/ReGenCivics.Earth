import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { registerUnsentWords, resetUnsentWordsForTests } from "@/lib/unsentWords";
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

  it("says that it is the signal, when it is", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const signal = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const gone = "Failed to fetch dynamically imported module: /assets/Page.js";
    render(<><PieceBoundary label="This tab"><Broken message={gone} /></PieceBoundary><ErrorBoundary><Broken message={gone} /></ErrorBoundary></>);
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toEqual([expect.stringContaining("This tab needs a signal"), expect.stringContaining("opens by itself when the signal is back")]);
    expect(screen.queryByRole("button", { name: /reload/i })).toBeNull();
    signal.mockRestore();
  });

  it("knows a missing stylesheet for a missing file, and says it before the page's own error screen", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const signal = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<ErrorBoundary fallback={<p>Something went wrong</p>}><Broken message="Unable to preload CSS for /assets/Map-old.css" /></ErrorBoundary>);
    expect(screen.getByRole("status").textContent).toContain("opens by itself when the signal is back");
    expect(screen.queryByText("Something went wrong")).toBeNull();
    signal.mockRestore();
  });

  it("says when the signal is back, and always has a way to open the page", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const signal = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<ErrorBoundary><Broken message="Failed to fetch dynamically imported module: /assets/Page.js" /></ErrorBoundary>);
    expect(screen.getByRole("button", { name: "Open this page" })).toBeTruthy();
    signal.mockReturnValue(true);
    act(() => { window.dispatchEvent(new Event("online")); });
    expect(screen.getByRole("status").textContent).toContain("The signal is backThis page opens in a moment.");
    signal.mockRestore();
  });

  it("opens the page only when the server answers, so the site isn't swapped for the browser's error page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const signal = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const ask = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", ask);
    resetUnsentWordsForTests();
    const stop = registerUnsentWords(() => true);
    render(<ErrorBoundary><Broken message="Failed to fetch dynamically imported module: /assets/Page.js" /></ErrorBoundary>);
    expect(screen.getByRole("status").textContent).toContain("You have words that aren't sent yet, so this page waits for them. Send them when the signal is back, or open it without them.");
    fireEvent.click(screen.getByRole("button", { name: "Open this page" }));
    expect(screen.getByText("Asking the site…")).toBeTruthy();
    expect(await screen.findByText("There is still no answer from the site.")).toBeTruthy();
    expect(ask).toHaveBeenCalledWith(window.location.pathname + window.location.search, { method: "HEAD", cache: "no-store" });
    // An answer that is only an error page doesn't open it either.
    ask.mockResolvedValue(new Response(null, { status: 502 }));
    fireEvent.click(screen.getByRole("button", { name: "Open this page" }));
    expect(await screen.findByText("There is still no answer from the site.")).toBeTruthy();
    // And the line doesn't stand there once the signal is back.
    signal.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(screen.getByRole("status").textContent).toContain("The signal is back");
    expect(screen.queryByText("There is still no answer from the site.")).toBeNull();
    stop?.();
    vi.unstubAllGlobals();
    signal.mockRestore();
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
