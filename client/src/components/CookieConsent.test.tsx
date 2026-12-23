/**
 * When the cookie box asks. It waits while any dialog is open and while someone
 * is signing in on /sign-in, and comes up after. Until they answer, nothing is
 * stored and no analytics load.
 */
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { navigate } from "wouter/use-browser-location";

vi.mock("web-vitals", () => ({ onCLS: vi.fn(), onINP: vi.fn(), onLCP: vi.fn(), onFCP: vi.fn(), onTTFB: vi.fn() }));

import { AuthDialog } from "./AuthDialog";
import AnalyticsLoader from "./AnalyticsLoader";
import CookieConsent, { resetCookieConsent } from "./CookieConsent";

const KEY = "rc_cookie_consent";
const box = () => screen.queryByRole("dialog", { name: "Cookie consent", hidden: true });
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const pressEscape = (on: Element, repeat = false) => act(async () => void fireEvent.keyDown(on, { key: "Escape", repeat }));
const answer = () => localStorage.getItem(KEY)?.split(":")[1] ?? null;
const analytics = () => document.getElementById("umami-analytics");
/** Time passes. React draws at the end of each act, so the box gets a frame of its own to slide in. */
const pass = async (ms: number) => {
  await act(() => vi.advanceTimersByTimeAsync(ms));
  await act(() => vi.advanceTimersByTimeAsync(20));
};

/** The site with its sign-in dialog, one of its hand-built windows, and the box. */
function Site() {
  const [signIn, setSignIn] = useState(false);
  const [menu, setMenu] = useState(false);
  return (
    <>
      <main>
        <button onClick={() => setSignIn(true)}>Sign In</button>
        <button onClick={() => setMenu(true)}>More</button>
        {menu && (
          <div role="dialog" aria-modal="true" aria-label="More menu">
            <button onClick={() => setMenu(false)}>Close menu</button>
          </div>
        )}
      </main>
      <AuthDialog title="Sign in" open={signIn} onOpenChange={setSignIn} onLogin={() => {}} />
      <CookieConsent />
      <AnalyticsLoader />
    </>
  );
}

function arrive(path: string) {
  window.history.replaceState({}, "", path);
  return render(<Site />);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"] });
  vi.stubEnv("VITE_ANALYTICS_ENDPOINT", "https://stats.example");
  vi.stubEnv("VITE_ANALYTICS_WEBSITE_ID", "site");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  analytics()?.remove();
  window.history.replaceState({}, "", "/");
});

describe("on an ordinary page", () => {
  it("asks after a moment, and not again once answered", async () => {
    const first = arrive("/land");
    await pass(1000);
    expect(box()).toBeNull();
    await pass(1000);
    expect(box()).toBeInTheDocument();
    await press("Essential Only");
    expect(answer()).toBe("declined");
    await pass(500);
    expect(box()).toBeNull();
    first.unmount();
    arrive("/land");
    await pass(5000);
    expect(box()).toBeNull();
  });

  it("Escape answers it with the essential ones only", async () => {
    arrive("/land");
    await pass(2000);
    await pressEscape(document.body);
    expect(answer()).toBe("declined");
  });
});

describe("while a dialog is open", () => {
  it("steps aside, and comes back when the dialog closes", async () => {
    arrive("/land");
    await pass(2000);
    expect(box()).toBeInTheDocument();
    await press("Sign In");
    await pass(0);
    expect(box()).toBeNull();
    await pass(10_000);
    expect(box()).toBeNull();
    await press("Close");
    await pass(100);
    expect(box()).toBeInTheDocument();
    await press("Essential Only");
    expect(answer()).toBe("declined");
  });

  it("doesn't come up over a dialog opened before it", async () => {
    arrive("/land");
    await press("Sign In");
    await pass(10_000);
    expect(box()).toBeNull();
    await press("Close");
    await pass(100);
    expect(box()).toBeInTheDocument();
  });

  it("waits for the site's hand-built windows too", async () => {
    arrive("/land");
    await pass(2000);
    await press("More");
    await pass(0);
    expect(box()).toBeNull();
    await press("Close menu");
    await pass(100);
    expect(box()).toBeInTheDocument();
  });

  it("the Escape that closes the dialog is no answer to the box", async () => {
    arrive("/land");
    await pass(2000);
    await press("Sign In");
    await pass(100);
    await pressEscape(screen.getByRole("dialog", { name: "Sign in" }));
    expect(screen.queryByRole("dialog", { name: "Sign in" })).toBeNull();
    // The box is back in the page and hasn't begun to slide in. A browser can
    // still be delivering the same key press at this point.
    expect(box()).toBeInTheDocument();
    await pressEscape(document.body);
    expect(answer()).toBeNull();
    await pass(100);
    // The box is up by now, and the key is still held down from before.
    await pressEscape(document.body, true);
    expect(answer()).toBeNull();
    await pressEscape(document.body);
    expect(answer()).toBe("declined");
  });

  it("Manage cookies waits for the dialog, then opens", async () => {
    localStorage.setItem(KEY, `${Date.now()}:declined`);
    arrive("/land");
    await press("Sign In");
    await pass(0);
    await act(async () => resetCookieConsent());
    await pass(2000);
    expect(box()).toBeNull();
    await press("Close");
    await pass(100);
    expect(box()).toBeInTheDocument();
  });
});

describe("on /sign-in", () => {
  it.each(["/sign-in", "/Sign-In/", "/sign-in?returnTo=%2Fland"])("%s: waits until they leave it", async (path) => {
    arrive(path);
    await pass(20_000);
    expect(box()).toBeNull();
    await act(async () => navigate("/land"));
    await pass(100);
    expect(box()).toBeInTheDocument();
  });

  it("a page whose name only starts the same way is an ordinary page", async () => {
    arrive("/sign-in-help");
    await pass(2000);
    expect(box()).toBeInTheDocument();
  });

  it("steps aside when they come here with it still open", async () => {
    arrive("/land");
    await pass(2000);
    await act(async () => navigate("/sign-in"));
    await pass(0);
    expect(box()).toBeNull();
  });

  it("Manage cookies opens it at once, on this visit to the page only", async () => {
    arrive("/sign-in");
    await pass(2000);
    await act(async () => resetCookieConsent());
    await pass(0);
    expect(box()).toBeInTheDocument();
    await act(async () => navigate("/land"));
    await pass(100);
    await act(async () => navigate("/sign-in"));
    await pass(100);
    expect(box()).toBeNull();
  });

  it("doesn't ask someone who answered in another tab meanwhile", async () => {
    arrive("/sign-in");
    await pass(2000);
    localStorage.setItem(KEY, `${Date.now()}:accepted`);
    await act(async () => navigate("/land"));
    await pass(5000);
    expect(box()).toBeNull();
  });
});

describe("waiting is no answer", () => {
  it("stores nothing and loads no analytics until they accept", async () => {
    arrive("/sign-in");
    await pass(20_000);
    await act(async () => navigate("/land"));
    await press("Sign In");
    await pass(20_000);
    expect(box()).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(analytics()).toBeNull();

    await press("Close");
    await pass(100);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(analytics()).toBeNull();
    await press("Accept All Cookies");
    await pass(0);
    expect(answer()).toBe("accepted");
    expect(analytics()).toBeInTheDocument();
  });
});
