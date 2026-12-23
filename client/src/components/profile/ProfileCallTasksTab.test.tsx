/**
 * Coming back from GitHub to the profile's tasks: say how it went, once.
 * Until 2026-12-23 the answers came in error=, which App.tsx takes out of the
 * address before this tab has loaded, so nobody saw one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../../harness/trpc-stub"));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
// The one switch, so a test can turn it on.
const linking = vi.hoisted(() => ({ works: undefined as boolean | undefined }));
vi.mock("@shared/githubLink", async (real) => {
  const actual = await real<typeof import("@shared/githubLink")>();
  return { ...actual, get GITHUB_LINKING_WORKS() { return linking.works ?? actual.GITHUB_LINKING_WORKS; } };
});

import { githubLinkPath, readGithubLink } from "@shared/githubLink";
import { mockData } from "../../../../harness/trpc-stub";
import { ProfileCallTasksTab } from "./ProfileCallTasksTab";

const arrive = (address: string) => {
  window.history.replaceState({}, "", address);
  return render(<ProfileCallTasksTab />);
};
const said = () => ({ success: toast.success.mock.calls.flat(), info: toast.info.mock.calls.flat(), error: toast.error.mock.calls.flat() });

beforeEach(() => vi.clearAllMocks());
afterEach(() => window.history.replaceState({}, "", "/"));

describe("back from GitHub", () => {
  it("too many tries at once: says why it isn't linked", () => {
    arrive(githubLinkPath("busy"));
    expect(said()).toEqual({ success: [], info: [], error: [readGithubLink("?github=busy")!.text] });
  });

  it("says each answer in its own way", () => {
    arrive(githubLinkPath("linked"));
    expect(said()).toEqual({ success: ["GitHub linked."], info: [], error: [] });
    vi.clearAllMocks();
    arrive(githubLinkPath("no_code"));
    expect(said()).toEqual({ success: [], info: [readGithubLink("?github=no_code")!.text], error: [] });
    vi.clearAllMocks();
    arrive(githubLinkPath("already_linked"));
    expect(said()).toEqual({ success: [], info: [], error: [readGithubLink("?github=already_linked")!.text] });
  });

  it("says it once, and leaves the rest of the address", () => {
    const first = arrive("/profile?tab=tasks&github=busy&error=github_busy&reason=x&ref=ana#top");
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/profile?tab=tasks&ref=ana#top");
    first.unmount();
    render(<ProfileCallTasksTab />);
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("reads an old address, without the words that came in it", () => {
    arrive("/profile?tab=tasks&error=github_failed&reason=Call+555+0100");
    expect(said().error).toEqual([readGithubLink("?github=failed")!.text]);
  });

  it("an ordinary visit says nothing and keeps its address", () => {
    arrive("/profile?tab=tasks&error=other");
    expect(said()).toEqual({ success: [], info: [], error: [] });
    expect(window.location.search).toBe("?tab=tasks&error=other");
  });
});

describe("the GitHub part of the tab", () => {
  const GITHUB = "playerProfiles.getMyGithub";
  const linkButton = () => document.querySelector('a[href^="/api/oauth/github"]');
  afterEach(() => {
    linking.works = undefined;
    delete mockData[GITHUB];
    delete mockData[`${GITHUB}.error`];
  });

  it("when it can't check, says that, and nothing about linking", () => {
    mockData[`${GITHUB}.error`] = true;
    arrive("/profile?tab=tasks");
    expect(screen.getByText("We couldn't check your GitHub just now. Reload the page to try again.")).toBeInTheDocument();
    expect(screen.queryByText(/isn't working yet/)).toBeNull();
    expect(linkButton()).toBeNull();
  });

  it("says linking isn't working yet, and offers no way to start it", () => {
    mockData[GITHUB] = { linked: false };
    arrive("/profile?tab=tasks");
    expect(screen.getByText(/^Linking GitHub isn't working yet\./)).toBeInTheDocument();
    expect(linkButton()).toBeNull();
    expect(screen.queryByText(/^Link (your )?GitHub/)).toBeNull();
  });

  it("someone already linked keeps what they had", () => {
    mockData[GITHUB] = { linked: true, githubHandle: "ana-codes" };
    arrive("/profile?tab=tasks");
    expect(screen.getByText("@ana-codes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unlink" })).toBeEnabled();
    expect(screen.queryByText(/isn't working yet/)).toBeNull();
  });

  it("one constant brings the button back", () => {
    mockData[GITHUB] = { linked: false };
    linking.works = true;
    arrive("/profile?tab=tasks");
    expect(linkButton()).toHaveTextContent("Link GitHub");
    expect(screen.queryByText(/isn't working yet/)).toBeNull();
  });
});
