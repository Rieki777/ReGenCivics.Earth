/**
 * /sign-in when a sign-in didn't work: one plain sentence, the choices again,
 * and the place the person was going. Until 2026-12-23 every one of these
 * landed on the home page with nothing said.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
const auth = vi.hoisted(() => ({ isAuthenticated: false, loading: false }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => auth }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));

import { readSignInProblem } from "@shared/signInProblem";
import SignIn from "./SignIn";

const PLACE = "/project/hill-farm?campaign=3#needs";
const UP_PLACE = "/up/passport?for=0123456789abcdef01234567";
const words = (code: string) => readSignInProblem(`?problem=${code}`)!.text;
const body = () => document.body.textContent ?? "";
const googleReturnTo = () =>
  new URL(screen.getByRole("link", { name: /Continue with Google/ }).getAttribute("href")!, "https://x.test").searchParams.get("returnTo");

function arrive(params: Record<string, string>) {
  window.history.replaceState({}, "", `/sign-in?${new URLSearchParams(params)}`);
  return render(<SignIn />);
}

/** Ask for a link with the dialog's own form. */
async function askForLink(email: string) {
  const field = await screen.findByRole("textbox", { name: "Email address" });
  fireEvent.change(field, { target: { value: email } });
  fireEvent.submit(field.closest("form")!);
  await screen.findByText("Check your email!");
}
const closeDialog = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
};
const sentReturnTo = (call = 0) => JSON.parse(fetchMock.mock.calls[call]![1].body).returnTo;

const fetchMock = vi.fn();
beforeEach(() => {
  auth.isAuthenticated = false;
  auth.loading = false;
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({}) });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("a sign-in that didn't work", () => {
  it.each(["expired", "link", "busy", "trouble"])("%s: says so in the dialog and puts focus on it, so it is read out", async (code) => {
    arrive({ problem: code, returnTo: PLACE });
    const dialog = await screen.findByRole("dialog", { name: "You're not signed in yet" });
    const message = within(dialog).getByText(words(code));
    await waitFor(() => expect(message).toHaveFocus());
    // Said once.
    expect(body().split(words(code))).toHaveLength(2);
  });

  it("is described by the message first, then the rest", async () => {
    arrive({ problem: "expired", returnTo: PLACE });
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAccessibleDescription(`${words("expired")} We've kept your place. You'll go back to it once you're in.`);
  });

  it("offers both ways again, each going back to the same place", async () => {
    arrive({ problem: "expired", returnTo: PLACE });
    await screen.findByRole("dialog");
    expect(googleReturnTo()).toBe(PLACE);
    await askForLink("ana@example.org");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ email: "ana@example.org", returnTo: PLACE });
  });

  it("says the place is kept, and lets them go there without signing in", async () => {
    arrive({ problem: "trouble", returnTo: PLACE });
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("We've kept your place.");
    expect(within(dialog).getByRole("link", { name: "Carry on without signing in" })).toHaveAttribute("href", PLACE);
  });

  it("promises no place it doesn't have, and tells the server there was none", async () => {
    arrive({ problem: "link" });
    await screen.findByRole("dialog");
    expect(body()).not.toContain("kept your place");
    expect(screen.queryByRole("link", { name: /Carry on/ })).toBeNull();
    // "/sign-in" is the page they are on. "/profile" would read as a place they chose.
    expect(googleReturnTo()).toBe("/sign-in");
    await askForLink("ana@example.org");
    expect(sentReturnTo()).toBe("/sign-in");
  });

  it("keeps the profile when that is the place they chose", async () => {
    arrive({ problem: "link", returnTo: "/profile" });
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("We've kept your place.");
    expect(within(dialog).getByRole("link", { name: "Carry on without signing in" })).toHaveAttribute("href", "/profile");
    expect(googleReturnTo()).toBe("/profile");
  });

  it.each(["/sign-in", "/Sign-In", "/SIGN-IN/"])("never calls %s a place they were going", async (page) => {
    arrive({ problem: "expired", returnTo: page });
    await screen.findByRole("dialog");
    expect(body()).not.toContain("kept your place");
    expect(screen.queryByRole("link", { name: /Carry on/ })).toBeNull();
    expect(googleReturnTo()).toBe("/sign-in");
  });

  it("offers no way to anywhere unsafe", async () => {
    for (const bad of ["//evil.example", "https://evil.example/x", "javascript:alert(1)", "/api/auth/email/verify?token=x"]) {
      const { unmount } = arrive({ problem: "expired", returnTo: bad });
      await screen.findByRole("dialog");
      expect(document.body.innerHTML).not.toMatch(/evil\.example|javascript:|email\/verify/);
      expect(screen.queryByRole("link", { name: /Carry on/ })).toBeNull();
      expect(googleReturnTo()).toBe("/sign-in");
      unmount();
    }
  });

  it("shows the general sentence for a code it doesn't know, never the code", async () => {
    arrive({ problem: "Call +1 555 0100 to unlock", returnTo: "/profile" });
    await screen.findByText(words("trouble"));
    expect(document.documentElement.innerHTML).not.toContain("555 0100");
  });

  it("keeps the words on the page when the dialog is closed", async () => {
    arrive({ problem: "busy", returnTo: PLACE });
    await screen.findByRole("dialog");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText(words("busy"))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Carry on without signing in" })).toHaveAttribute("href", PLACE);
    const again = screen.getByRole("button", { name: "Sign in" });
    await waitFor(() => expect(again).toHaveFocus());
    // Focus lands on the button, so it carries the words above it.
    expect(again).toHaveAccessibleDescription(words("busy"));
    await userEvent.click(again);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });
});

describe("once a new link is on its way", () => {
  it("the old trouble is over: sent, closed and opened again", async () => {
    arrive({ problem: "link", returnTo: PLACE });
    await askForLink("ana@example.org");
    const dialog = screen.getByRole("dialog", { name: "Sign in or make your account" });
    expect(body()).not.toContain(words("link"));
    expect(dialog).toHaveTextContent("ana@example.org");
    expect(dialog).toHaveTextContent(/spam/);

    await closeDialog();
    expect(body()).not.toContain(words("link"));
    expect(screen.getByRole("heading", { level: 1, name: "Check your email" })).toBeInTheDocument();
    const news = screen.getByText(/on its way to/);
    expect(news).toHaveTextContent("ana@example.org");
    expect(news).toHaveTextContent(/inbox/);
    expect(news).toHaveTextContent(/spam/);
    expect(screen.getByRole("link", { name: "Carry on without signing in" })).toHaveAttribute("href", PLACE);
    const another = screen.getByRole("button", { name: "Use another email" });
    await waitFor(() => expect(another).toHaveFocus());
    expect(another).toHaveAccessibleDescription(/on its way to ana@example\.org/);

    await userEvent.click(another);
    await screen.findByRole("dialog", { name: "Sign in or make your account" });
    expect(body()).not.toContain(words("link"));
    expect(screen.getByRole("textbox", { name: "Email address" })).toHaveValue("");
    await askForLink("ben@example.org");
    expect(sentReturnTo(1)).toBe(PLACE);
    await closeDialog();
    expect(screen.getByText(/on its way to/)).toHaveTextContent("ben@example.org");
    expect(body()).not.toContain("ana@example.org");
  });

  it("after Cancel, or on an ordinary visit, the page says the same", async () => {
    for (const params of [{ problem: "cancelled", returnTo: PLACE }, {}] as Record<string, string>[]) {
      const { unmount } = arrive(params);
      await askForLink("ana@example.org");
      await closeDialog();
      expect(screen.getByText(/on its way to/)).toHaveTextContent("ana@example.org");
      expect(body()).not.toContain(words("cancelled"));
      unmount();
    }
  });

  it("a link that wasn't sent changes nothing", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, headers: new Headers(), json: async () => ({ error: "Failed to send login email" }) });
    arrive({ problem: "link" });
    const field = await screen.findByRole("textbox", { name: "Email address" });
    fireEvent.change(field, { target: { value: "ana@example.org" } });
    fireEvent.submit(field.closest("form")!);
    await screen.findByRole("alert");
    expect(screen.getByRole("dialog", { name: "You're not signed in yet" })).toHaveTextContent(words("link"));
    await closeDialog();
    expect(screen.getByText(words("link"))).toBeInTheDocument();
    expect(body()).not.toContain("on its way to");
  });
});

describe("the dialog closed while a link is being sent", () => {
  /** Ask for a link, close the dialog, and only then let the answer in. */
  async function closeBefore(reply: unknown) {
    let answer!: (reply: unknown) => void;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    const field = await screen.findByRole("textbox", { name: "Email address" });
    fireEvent.change(field, { target: { value: "ana@example.org" } });
    fireEvent.submit(field.closest("form")!);
    await closeDialog();
    expect(body()).not.toContain("on its way to");
    await act(async () => answer(reply));
  }

  it("the link went: the page says so, and its button opens the form", async () => {
    arrive({ problem: "link", returnTo: PLACE });
    await closeBefore({ ok: true, json: async () => ({}) });
    expect(screen.getByRole("heading", { level: 1, name: "Check your email" })).toBeInTheDocument();
    expect(screen.getByText(/on its way to/)).toHaveTextContent("on its way to ana@example.org.");
    expect(body()).not.toContain(words("link"));

    await userEvent.click(screen.getByRole("button", { name: "Use another email" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in or make your account" });
    expect(within(dialog).getByRole("textbox", { name: "Email address" })).toHaveValue("");
    expect(dialog).not.toHaveTextContent(/on its way/);
  });

  it("it was refused: the page is as it was, and so is the form", async () => {
    arrive({ problem: "link", returnTo: PLACE });
    await closeBefore({
      ok: false, status: 429, headers: new Headers({ "Retry-After": "34" }), json: async () => ({ error: "Too many requests, please try again later" }),
    });
    expect(screen.getByText(words("link"))).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(within(dialog).getByRole("textbox", { name: "Email address" })).toHaveValue("");
  });
});

describe("Cancel", () => {
  it("just shows the choices again", async () => {
    arrive({ problem: "cancelled", returnTo: PLACE });
    const dialog = await screen.findByRole("dialog", { name: "Sign in or make your account" });
    expect(dialog).toHaveTextContent(words("cancelled"));
    expect(within(dialog).queryByRole("alert")).toBeNull();
    // Nothing went wrong, so focus starts on the choices as it always does.
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Email address" })).toHaveFocus());
    expect(googleReturnTo()).toBe(PLACE);
    expect(within(dialog).getByRole("link", { name: "Carry on without signing in" })).toBeInTheDocument();
  });
});

describe("only once", () => {
  it("leaves the address clean, so a reload says nothing and the place stays", async () => {
    const first = arrive({ problem: "expired", returnTo: PLACE });
    await screen.findByText(words("expired"));
    expect(new URLSearchParams(window.location.search).get("problem")).toBeNull();
    expect(new URLSearchParams(window.location.search).get("returnTo")).toBe(PLACE);
    first.unmount();
    render(<SignIn />);
    await screen.findByRole("dialog", { name: "Sign in or make your account" });
    expect(body()).not.toContain(words("expired"));
    expect(googleReturnTo()).toBe(PLACE);
  });

  it("says nothing to someone already signed in, and takes them on", async () => {
    auth.loading = true;
    const view = arrive({ problem: "link", returnTo: PLACE });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(body()).not.toContain(words("link"));
    auth.loading = false;
    auth.isAuthenticated = true;
    view.rerender(<SignIn />);
    await waitFor(() => expect(window.location.pathname + window.location.search + window.location.hash).toBe(PLACE));
    expect(body()).not.toContain(words("link"));
  });
});

describe("a sign-in that began on United Planet", () => {
  it("says where it goes, and offers the way back", async () => {
    arrive({ problem: "cancelled", returnTo: UP_PLACE });
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("United Planet signs you in through ReGen Civics.");
    expect(within(dialog).getByRole("link", { name: "Back to United Planet" })).toHaveAttribute("href", UP_PLACE);
    expect(googleReturnTo()).toBe(UP_PLACE);
  });

  it("opens United Planet as a page of its own once they are in", async () => {
    const real = window.location;
    const replace = vi.fn();
    window.history.replaceState({}, "", `/sign-in?returnTo=${encodeURIComponent(UP_PLACE)}`);
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { href: real.href, pathname: real.pathname, search: real.search, hash: real.hash, origin: real.origin, replace },
    });
    try {
      auth.isAuthenticated = true;
      render(<SignIn />);
      await waitFor(() => expect(replace).toHaveBeenCalledWith(UP_PLACE));
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: real });
    }
  });
});

describe("an ordinary visit", () => {
  it("is as it was: the choices, and no mention of trouble", async () => {
    arrive({ returnTo: PLACE });
    const dialog = await screen.findByRole("dialog", { name: "Sign in or make your account" });
    expect(dialog).toHaveTextContent("Sign in to continue");
    expect(screen.queryByRole("link", { name: /Carry on|Back to/ })).toBeNull();
  });
});

describe("a sign-in that began on the church's site", () => {
  const CHURCH_PLACE = "/church/donate/reconciliation?year=2026";

  it("offers the church's home, and trying again keeps the page", async () => {
    arrive({ problem: "cancelled", returnTo: CHURCH_PLACE });
    const dialog = await screen.findByRole("dialog");
    expect(googleReturnTo()).toBe(CHURCH_PLACE);
    expect(within(dialog).queryByRole("link", { name: /Carry on/ })).toBeNull();
    expect(within(dialog).getByRole("link", { name: "Back to the church's site" })).toHaveAttribute("href", "https://core.regencivics.earth/");
  });

  it.each([
    [CHURCH_PLACE, "https://core.regencivics.earth/donate/reconciliation?year=2026"],
    ["/church", "https://core.regencivics.earth/"],
    ["/church//evil.example", "https://core.regencivics.earth/"],
    ["/church/api/oauth/google", "https://core.regencivics.earth/"],
  ])("once they are in, %s opens on the church's host", async (place, lands) => {
    const real = window.location;
    const replace = vi.fn();
    window.history.replaceState({}, "", `/sign-in?returnTo=${encodeURIComponent(place)}`);
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { href: real.href, pathname: real.pathname, search: real.search, hash: real.hash, origin: real.origin, replace },
    });
    try {
      auth.isAuthenticated = true;
      render(<SignIn />);
      await waitFor(() => expect(replace).toHaveBeenCalledWith(lands));
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: real });
    }
  });
});
