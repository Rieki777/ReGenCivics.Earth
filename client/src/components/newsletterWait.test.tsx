/**
 * The newsletter form in the footer, in the "before you go" window and on
 * /schedule while no session is ahead, when the sign-up does not go through. If
 * the server asks for a wait it says how long, and the person reads that sentence.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: h.toastError, success: vi.fn() } }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/lib/analytics", () => ({ analytics: { newsletterSignup: vi.fn() } }));

import { noAnswer, refused, siteAnswering } from "@/test-trpc";
import { ExitIntentCapture } from "./ExitIntentCapture";
import { NewsletterSignupInline } from "./NewsletterSignup";
import { QuietSchedule } from "./schedule/QuietSchedule";

const WAIT = "We've had a lot of these from your connection just now. Please try again in about 12 minutes.";
const askedToWait = refused("TOO_MANY_REQUESTS", WAIT);

const failing = (error: unknown) => siteAnswering(() => { throw error; });
function send() {
  fireEvent.change(screen.getByPlaceholderText("your@email.com"), { target: { value: "a@example.com" } });
  fireEvent.submit(screen.getByPlaceholderText("your@email.com").closest("form")!);
}

describe("the footer form", () => {
  it.each([
    ["reads the server's own wait", askedToWait, WAIT],
    ["is told to try again when something broke", refused("INTERNAL_SERVER_ERROR", "ER_LOCK_DEADLOCK"), "Something went wrong. Try again."],
    ["is told to try again when the connection dropped", noAnswer(), "Something went wrong. Try again."],
  ])("%s", async (_what, error, words) => {
    render(<NewsletterSignupInline />, { wrapper: failing(error).wrapper });
    send();
    expect((await screen.findByRole("alert")).textContent).toBe(words);
  });
});

describe("the form on /schedule, to hear when dates return", () => {
  it.each([
    ["reads the server's own wait", askedToWait, WAIT],
    ["is told to try again when something broke", refused("INTERNAL_SERVER_ERROR", "ER_LOCK_DEADLOCK"), "That did not go through. Try again in a minute."],
    ["is told to try again when the connection dropped", noAnswer(), "That did not go through. Try again in a minute."],
  ])("%s", async (_what, error, words) => {
    const site = failing(error);
    render(
      <QuietSchedule
        seasonName="Season Two"
        total={13}
        progress={{ phase: "paused", ran: null, week: null, next: null }}
        openAccessPaused
        weeks={[]}
        loading={false}
        coming={[]}
        nextOpen={null}
        now={new Date("2027-01-04T10:00:00Z")}
      />,
      { wrapper: site.wrapper },
    );
    const field = screen.getByRole("textbox", { name: "Your email" });
    fireEvent.change(field, { target: { value: "a@example.com" } });
    fireEvent.submit(field.closest("form")!);
    expect((await screen.findByRole("alert")).textContent).toBe(words);
    expect(site.to("newsletter.subscribe")).toEqual([{ email: "a@example.com", source: "quiet_schedule" }]);
  });
});

describe("the window before you go", () => {
  beforeEach(() => {
    h.toastError.mockClear();
    vi.useFakeTimers({
      now: new Date("2027-01-04T10:00:00Z"),
      toFake: ["Date", "setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** It opens once someone has read for a while and heads for the tabs. */
  async function leave(error: unknown) {
    render(<ExitIntentCapture />, { wrapper: failing(error).wrapper });
    await act(() => vi.advanceTimersByTimeAsync(50_000));
    act(() => void document.dispatchEvent(new MouseEvent("mouseleave", { clientY: 0, relatedTarget: null })));
    vi.useRealTimers();
    send();
  }

  it.each([
    ["reads the server's own wait", askedToWait, WAIT],
    ["is told to try again when something broke", refused("INTERNAL_SERVER_ERROR", "ER_LOCK_DEADLOCK"), "Something went wrong. Please try again."],
  ])("%s", async (_what, error, words) => {
    await leave(error);
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith(words));
  });
});
