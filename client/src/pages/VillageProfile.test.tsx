/**
 * /apply/village (ADR-77): what a steward can press on a decision, and what
 * somebody who can't open the profile is told.
 *
 * Taking an answer out deletes it, and there is no copy. Until 2026-12-26 the
 * button said "Undo", asked nothing and answered "Saved.", so a steward who
 * wanted their last edit back lost the whole text.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { buildProfile, type ProfileSources } from "@shared/projectProfile";
import { toVillageFile } from "@shared/villageFile";

type Failure = Error & { data?: { code: string } };

const h = vi.hoisted(() => ({
  projects: [] as { applicationId: number; projectName: string; status: string }[],
  data: undefined as unknown,
  error: null as unknown,
  cleared: [] as unknown[],
}));

const query = (data: unknown, error: unknown = null) => ({
  data, error, isLoading: false, isPending: false, isFetching: false, isError: !!error, isPaused: false,
  isFetchedAfterMount: true, errorUpdateCount: error ? 1 : 0, refetch: () => Promise.resolve(),
});
const press = (log?: unknown[]) => ({ mutateAsync: async (input: unknown) => { log?.push(input); return { ok: true }; } });

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ villageProfile: { get: { invalidate: async () => {} } } }),
    villageProfile: {
      mine: { useQuery: () => query({ projects: h.projects }) },
      get: { useQuery: () => query(h.data, h.error) },
      confirm: { useMutation: () => press() },
      answer: { useMutation: () => press() },
      clear: { useMutation: () => press(h.cleared) },
      claimCard: { useMutation: () => press() },
      unclaimCard: { useMutation: () => press() },
    },
  },
}));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: 1, role: "user" }, loading: false }) }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));

import VillageProfile, { VILLAGE_PROFILE_COPY as copy } from "./VillageProfile";

const sources = (over: Partial<ProfileSources> = {}): ProfileSources => ({
  application: { id: 63, projectName: "Green Gulch", location: "Marin", country: "United States", vision: null, latitude: 37.9, intendedPeopleCount: 12, status: "approved" },
  request: null,
  tools: [],
  weeks: [],
  stored: {},
  ...over,
});

function open(over: Partial<ProfileSources> = {}) {
  const profile = buildProfile(sources(over));
  h.projects = [{ applicationId: 63, projectName: "Green Gulch", status: "approved" }];
  h.data = { profile, claimable: [], claimed: [], applicationStatus: "approved", file: toVillageFile(profile) };
  render(<VillageProfile />);
}

const at = "2026-10-21T19:00:00Z";
/** The row of one decision, by its title. */
const row = (title: RegExp) => screen.getByRole("heading", { level: 3, name: title }).closest("li")!;

beforeEach(() => {
  h.projects = [];
  h.data = undefined;
  h.error = null;
  h.cleared = [];
});

describe("taking an answer out", () => {
  it("asks first when the steward typed it, and leaves it in on a no", async () => {
    open({ stored: { "identity.tagline": { value: "Twelve families on healed land", how: "answered", updatedAt: at } } });
    const tagline = row(/Its tagline/);
    fireEvent.click(within(tagline).getByRole("button", { name: copy.takeOut }));
    expect(within(tagline).getByText(copy.takeOutAsk)).toBeTruthy();
    // The keyboard lands on the answer that changes nothing.
    expect(document.activeElement).toBe(within(tagline).getByRole("button", { name: copy.takeOutNo }));
    fireEvent.click(within(tagline).getByRole("button", { name: copy.takeOutNo }));
    expect(within(tagline).queryByText(copy.takeOutAsk)).toBeNull();
    expect(h.cleared).toEqual([]);
  });

  it("takes it out on a yes, and says so in its own words", async () => {
    open({ stored: { "identity.tagline": { value: "Twelve families on healed land", how: "answered", updatedAt: at } } });
    const tagline = row(/Its tagline/);
    fireEvent.click(within(tagline).getByRole("button", { name: copy.takeOut }));
    await act(async () => { fireEvent.click(within(tagline).getByRole("button", { name: copy.takeOut })); });
    expect(h.cleared).toEqual([{ applicationId: 63, key: "identity.tagline" }]);
    await waitFor(() => expect(screen.getByText(copy.takenOut)).toBeTruthy());
    expect(screen.queryByText(copy.saved)).toBeNull();
  });

  it("doesn't ask about a kept suggestion that is still on the pages, and does once it has changed", async () => {
    open({ stored: { "identity.location": { value: "Marin, United States", how: "confirmed", updatedAt: at }, "identity.name": { value: "Old Gulch", how: "confirmed", updatedAt: at } } });
    await act(async () => { fireEvent.click(within(row(/Where on Earth/)).getByRole("button", { name: copy.takeOut })); });
    expect(h.cleared).toEqual([{ applicationId: 63, key: "identity.location" }]);
    fireEvent.click(within(row(/Your village's name/)).getByRole("button", { name: copy.takeOut }));
    expect(within(row(/Your village's name/)).getByText(copy.takeOutAsk)).toBeTruthy();
    expect(h.cleared).toHaveLength(1);
  });
});

describe("where each decision is changed", () => {
  it("names the page a changed answer comes from", () => {
    open({ stored: { "identity.name": { value: "Old Gulch", how: "confirmed", updatedAt: at } } });
    const name = row(/Your village's name/);
    expect(within(name).getByText(copy.changed)).toBeTruthy();
    expect(within(name).getByText("What it says now, from your application:")).toBeTruthy();
    expect(name.textContent).not.toMatch(/boards/);
  });

  it("sends tools to the application, and an unanswered block to the week its chip names", () => {
    open();
    const tools = row(/Tools you already use/);
    expect(within(tools).getByText(/Your application asks this/)).toBeTruthy();
    expect(within(tools).getByRole("link", { name: copy.toApplication }).getAttribute("href")).toBe("/apply/status");
    const quests = row(/Your first quests/);
    expect(within(quests).getByText(/Week 4 asks this/)).toBeTruthy();
    expect(within(quests).getByRole("link", { name: copy.toBoard }).getAttribute("href")).toBe("/season2/week/4");
    // Every open board block: its link and its chip name the same week.
    for (const chip of screen.getAllByText(/^Open · Week \d+ asks this$/)) {
      const link = within(chip.closest("li")!).queryByRole("link", { name: copy.toBoard });
      if (link) expect(link.getAttribute("href")).toBe(`/season2/week/${chip.textContent!.match(/Week (\d+)/)![1]}`);
    }
  });
});

describe("somebody who can't open it", () => {
  it("a team member who isn't a steward is never sent to apply again", () => {
    h.error = Object.assign(new Error("Only this project's stewards can open its Village profile."), { data: { code: "FORBIDDEN" } }) as Failure;
    h.projects = [{ applicationId: 63, projectName: "Green Gulch", status: "approved" }];
    render(<VillageProfile />);
    expect(screen.getByText(copy.notYours)).toBeTruthy();
    expect(screen.queryByRole("link", { name: copy.apply })).toBeNull();
    expect(screen.getByRole("link", { name: copy.writeToUs }).getAttribute("href")).toBe("/connect");
  });

  it("with no project of their own, they can apply, and hear that a teammate's account may hold it", () => {
    render(<VillageProfile />);
    expect(screen.getByText(copy.none)).toBeTruthy();
    expect(screen.getByRole("link", { name: copy.apply }).getAttribute("href")).toBe("/apply");
    expect(copy.none).toMatch(/someone else's account/);
  });
});
