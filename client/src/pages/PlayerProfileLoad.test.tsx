/**
 * /profile before, during and after its one question: is there a profile? The
 * server used to answer "none" when it could not read, and a member with a
 * profile was shown the form to make one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: 7, name: "Ada", email: "ada@example.com" }, isAuthenticated: true, loading: false, logout: () => {} }),
}));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/profile/SessionSubmissions", () => ({ SessionSubmissions: () => <p>Your session answers</p> }));

import ProfileCharacter from "@/components/character/ProfileCharacter";
import { refused, siteAnswering } from "@/test-trpc";
import PlayerProfile from "./PlayerProfile";

const CREATE = "Create Your Player Profile";
const FAILED = "Your profile did not load";
const body = () => document.body.textContent ?? "";

/** The site, with `me` answering whatever the test says at that moment. */
function site(me: () => unknown) {
  return siteAnswering((path) => {
    if (path === "playerProfiles.me") return me();
    if (path === "savedContributions.list") return [];
    return new Promise(() => {}); // the rest of the page keeps loading
  });
}
const unread = () => { throw refused("INTERNAL_SERVER_ERROR", "Your profile could not be read. Try again in a minute."); };

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
  localStorage.setItem("hasSeenQuestPrompt", "true");
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("/profile, signed in", { timeout: 60_000 }, () => {
  it("offers to make a profile to someone who has none", async () => {
    render(<PlayerProfile />, { wrapper: site(() => null).wrapper });
    expect(await screen.findByText(CREATE)).toBeInTheDocument();
    expect(body()).not.toContain(FAILED);
  });

  it("while it loads, says neither", () => {
    render(<PlayerProfile />, { wrapper: site(() => new Promise(() => {})).wrapper });
    expect(body()).not.toContain(CREATE);
    expect(body()).not.toContain(FAILED);
  });

  it("when the read fails, says so, offers no form, and tries again", async () => {
    let me: () => unknown = unread;
    render(<PlayerProfile />, { wrapper: site(() => me()).wrapper });
    await waitFor(() => expect(body()).toContain(FAILED), { timeout: 20_000 });
    expect(body()).not.toContain(CREATE);
    expect(body()).toContain("Your session answers");

    me = () => null;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(CREATE)).toBeInTheDocument();
  });
});

describe("the character sheet", { timeout: 60_000 }, () => {
  it.each([
    ["no profile", "Create your profile, then choose a class.", () => null],
    ["a failed read", "Your sheet could not be read. Refresh the page to try again.", unread],
    ["a profile", "No class chosen yet.", () => ({ id: 1, userId: 7, displayName: "Ada of the Creek", primaryArchetypeKey: null, partyArchetypeKeys: null, portraitPresentation: null })],
  ])("with %s says %s", async (_what, words, me) => {
    render(<ProfileCharacter />, { wrapper: site(me).wrapper });
    await waitFor(() => expect(body()).toContain(words), { timeout: 20_000 });
    if (words !== "Create your profile, then choose a class.") expect(body()).not.toContain("Create your profile");
  });
});
