/**
 * When the "before you go" window may open: never on /sign-in, where people
 * leave to fetch their link, never over a dialog that is already open, and
 * never over somebody's own words.
 */
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { navigate } from "wouter/use-browser-location";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/lib/analytics", () => ({ analytics: { newsletterSignup: vi.fn() } }));

import { siteAnswering } from "@/test-trpc";
import { AuthDialog } from "./AuthDialog";
import { ExitIntentCapture } from "./ExitIntentCapture";
import { noteTyping, resetUnsentWordsForTests } from "@/lib/unsentWords";

const popUp = () => screen.queryByRole("dialog", { name: "Stay connected with ReGen Civics", hidden: true });
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** The mouse goes up to the tabs. */
const headForTheTabs = () => act(async () => void document.dispatchEvent(new MouseEvent("mouseleave", { clientY: 0, relatedTarget: null })));

function Site() {
  const [signIn, setSignIn] = useState(false);
  const [menu, setMenu] = useState(false);
  return (
    <>
      <button onClick={() => setSignIn(true)}>Sign In</button>
      <button onClick={() => setMenu(true)}>More</button>
      <textarea aria-label="Your land" />
      {menu && (
        <div role="dialog" aria-modal="true" aria-label="More menu">
          <button onClick={() => setMenu(false)}>Close menu</button>
        </div>
      )}
      <AuthDialog title="Sign in" open={signIn} onOpenChange={setSignIn} onLogin={() => {}} />
      <ExitIntentCapture />
    </>
  );
}

function arrive(path: string) {
  window.history.replaceState({}, "", path);
  return render(<Site />, { wrapper: siteAnswering(() => ({})).wrapper });
}

beforeEach(() => {
  vi.useFakeTimers({
    now: new Date("2027-01-04T10:00:00Z"),
    toFake: ["Date", "setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"],
  });
});
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState({}, "", "/");
});

it("opens for someone who has read a while and heads for the tabs", async () => {
  arrive("/tools");
  await pass(50_000);
  await headForTheTabs();
  expect(popUp()).toBeInTheDocument();
});

describe("on /sign-in", () => {
  it.each(["/sign-in", "/Sign-In/"])("%s: never opens, by mouse or by waiting", async (path) => {
    arrive(path);
    await pass(50_000);
    await headForTheTabs();
    await pass(200_000);
    expect(popUp()).toBeNull();
  });

  it("opened on another page, it closes on the way here and lets the page scroll", async () => {
    arrive("/tools");
    await pass(50_000);
    await headForTheTabs();
    expect(document.body.style.overflow).toBe("hidden");
    await act(async () => navigate("/sign-in"));
    await pass(0);
    expect(popUp()).toBeNull();
    expect(document.body.style.overflow).not.toBe("hidden");
    await act(async () => navigate("/tools"));
    await pass(0);
    expect(popUp()).toBeNull();
  });
});

describe("while another dialog is open", () => {
  it.each([
    ["the sign-in dialog", "Sign In", "Close"],
    ["one of the site's hand-built windows", "More", "Close menu"],
  ])("%s: stays away, and may open once it has closed", async (_what, open, close) => {
    arrive("/tools");
    await press(open);
    await pass(50_000);
    await headForTheTabs();
    await pass(200_000);
    expect(popUp()).toBeNull();
    await press(close);
    await pass(100);
    await headForTheTabs();
    expect(popUp()).toBeInTheDocument();
  });
});

it("never opens over someone's own words, and may once they are gone", async () => {
  arrive("/connect");
  const field = screen.getByLabelText("Your land") as HTMLTextAreaElement;
  await act(async () => { field.focus(); fireEvent.input(field, { target: { value: "Two hectares of tired pasture" } }); noteTyping(field); });
  // Thinking about the next sentence, for longer than the pause it waits for.
  await pass(200_000);
  await headForTheTabs();
  expect(popUp()).toBeNull();
  // Off to another tab to copy a link, the words unsent.
  await act(async () => field.blur());
  await headForTheTabs();
  await pass(100_000);
  expect(popUp()).toBeNull();
  // Sent: the field is empty again.
  await act(async () => { fireEvent.input(field, { target: { value: "" } }); resetUnsentWordsForTests(); });
  await headForTheTabs();
  expect(popUp()).not.toBeNull();
});

it("a key pressed counts as being there", async () => {
  arrive("/tools");
  await pass(80_000);
  await act(async () => void fireEvent.keyDown(document.body, { key: "Tab" }));
  await pass(80_000);
  expect(popUp()).toBeNull();
  await pass(15_000);
  expect(popUp()).not.toBeNull();
});
