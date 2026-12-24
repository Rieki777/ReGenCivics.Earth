/**
 * "It didn't load" is not "there is nothing here" (2026-12-23). A Quest whose
 * request failed said it had no Upgrades yet, and an Upgrade's page said there
 * was no such page. The pages and the query library are real; only the
 * answers are canned.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { onlineManager, QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const answers = vi.hoisted(() => ({}) as Record<string, () => Promise<unknown>>);
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: false, user: null, loading: false }) }));
vi.mock("@/lib/trpc", () => {
  const query = (path: string) => ({
    useQuery: (input: unknown, opts?: { enabled?: boolean }) =>
      // eslint-disable-next-line react-hooks/rules-of-hooks
      useQuery({ queryKey: [path, input], queryFn: () => answers[path]!(), enabled: opts?.enabled ?? true, retry: false }),
  });
  const mutation = { useMutation: () => ({ mutate: () => {}, isPending: false }) };
  return {
    trpc: {
      useUtils: () => ({}),
      upGame: { overview: query("overview"), upgrade: query("upgrade"), me: query("me"), signal: mutation, unsignal: mutation, joinQuest: mutation, leaveQuest: mutation },
      upCouncil: new Proxy({ council: query("council") } as Record<string, unknown>, { get: (t, k) => t[k as string] ?? mutation }),
    },
  };
});

import UpCouncil from "./UpCouncil";
import UpHome from "./UpHome";
import UpLeague from "./UpLeague";
import UpQuest from "./UpQuest";
import UpQuests from "./UpQuests";
import UpUpgrade from "./UpUpgrade";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fail = () => Promise.reject(new Error("The network went away"));
const upgrade = {
  id: 1, slug: "school-meals-from-nearby-farms", title: "School meals came from farms nearby", story: "Schools bought from farms.", questSlugs: ["nutritious-food"],
  status: "sample", sourceNote: null, signals: 0, waiting: 0, teams: 0, seats: [],
};
const nobody = { members: [], bioregional: [], standing: [], places: [], viewer: null };

let root: Root;
let main: HTMLElement;
const settle = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((ok) => setTimeout(ok, 0)); });
const show = async (el: ReactElement) => {
  await act(async () => root.render(<QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>));
  await settle();
};
const text = () => main.textContent ?? "";
const retry = () => [...main.querySelectorAll("button")].filter((b) => /^Try/.test(b.textContent ?? ""));

beforeEach(() => {
  document.body.innerHTML = '<main id="up-main"></main>';
  main = document.getElementById("up-main")!;
  root = createRoot(main);
  Object.assign(answers, { overview: fail, upgrade: fail, council: fail, me: fail });
});
afterEach(async () => {
  await act(async () => root.unmount());
  onlineManager.setOnline(true);
});

describe("a page whose request failed", () => {
  it("says a Quest's missions and Council didn't load, and still draws the rest", async () => {
    await show(<UpQuest slug="nutritious-food" />);
    expect(text()).toContain("This Quest's missions didn't load.");
    expect(text()).toContain("This Council didn't load.");
    for (const claim of ["still to come", "No missions", "being gathered", "Opening the Council"]) expect(text()).not.toContain(claim);
    for (const part of ["Ibiza", "Twelve places around Gaia", "Meet this Council", "Become a Quest Partner"]) expect(text()).toContain(part);
    expect(retry()).toHaveLength(2);
  });

  it("loads them when asked again, and hands the focus to their heading", async () => {
    await show(<UpQuest slug="nutritious-food" />);
    // Failing again keeps the page as it is.
    retry()[0]!.focus();
    await act(async () => retry()[0]!.click());
    await settle();
    expect(text()).toContain("This Quest's missions didn't load.");
    expect(document.activeElement).toBe(retry()[0]);
    // While it is out, the button says so and nothing under it goes away.
    let arrive: (v: unknown) => void = () => {};
    answers.overview = () => new Promise((ok) => { arrive = ok; });
    await act(async () => retry()[0]!.click());
    await settle();
    expect(retry()[0]!.textContent).toBe("Trying again");
    expect(text()).toContain("Twelve places around Gaia");
    await act(async () => arrive({ upgrades: [upgrade], gaians: 1, teams: 0 }));
    await settle();
    expect(text()).toContain("School meals came from farms nearby");
    expect(text()).not.toContain("missions didn't load");
    expect(document.activeElement?.id).toBe("up-q-upgrades");
  });

  it("says so with no connection too", async () => {
    onlineManager.setOnline(false);
    await show(<UpQuest slug="nutritious-food" />);
    expect(text()).toContain("This Quest's missions didn't load.");
  });

  it("counts no Upgrades on the Quest list, and none on a League", async () => {
    await show(<UpQuests />);
    expect(text()).not.toMatch(/\d+ Upgrades? so far/);
    expect(text()).toContain("Open it to see its Upgrades");
    await show(<UpLeague league="air" />);
    expect(text()).toContain("These Upgrades didn't load.");
    expect(text()).not.toContain("No Upgrades here yet");
  });

  it("doesn't leave a Council opening for ever", async () => {
    await show(<UpCouncil slug="nutritious-food" />);
    expect(text()).toContain("This Council didn't load.");
    expect(text()).not.toContain("Opening the Council");
    answers.council = () => Promise.resolve(nobody);
    retry()[0]!.focus();
    await act(async () => retry()[0]!.click());
    await settle();
    expect(text()).toContain("The founding Council is being gathered.");
    expect(document.activeElement?.id).toBe("up-c-title");
  });

  it("doesn't say an Upgrade is missing", async () => {
    await show(<UpUpgrade slug="school-meals-from-nearby-farms" />);
    expect(text()).toContain("This Upgrade didn't load");
    answers.upgrade = () => Promise.resolve(null);
    await act(async () => retry()[0]!.click());
    await settle();
    expect(text()).not.toContain("didn't load");
  });

  it("keeps the home page's missions and its score honest", async () => {
    await show(<UpHome />);
    expect(text()).toContain("The missions didn't load.");
    expect(text()).not.toContain("Missions appear here as they are named");
    expect(main.querySelector<HTMLElement>(".up-live-score")!.style.visibility).toBe("hidden");
  });
});

describe("a page with an answer", () => {
  it("still says when there is truly nothing", async () => {
    answers.overview = () => Promise.resolve({ upgrades: [], gaians: 0, teams: 0 });
    answers.council = () => Promise.resolve(nobody);
    await show(<UpQuest slug="gender-harmony" />);
    // Neither missions nor a game: one section says both, with both ways on.
    expect(text()).toContain("Its missions and its game are still to come");
    expect(text()).not.toContain("Its game is still to be set");
    expect(text()).toContain("See every Quest");
    expect(text()).toContain("See the 2027 games");
    expect(text()).toContain("The founding Council is being gathered.");
    expect(retry()).toHaveLength(0);
  });

  it("gives a Quest with missions and no game its own line about the game", async () => {
    answers.overview = () => Promise.resolve({ upgrades: [{ ...upgrade, questSlugs: ["gender-harmony"] }], gaians: 0, teams: 0 });
    await show(<UpQuest slug="gender-harmony" />);
    expect(text()).toContain("Join one of its missions");
    expect(text()).toContain("Its game is still to be set");
    expect(text()).not.toContain("Play it for six days");
  });

  it("shows only the counts above zero", async () => {
    answers.overview = () => Promise.resolve({ upgrades: [{ ...upgrade, teams: 1 }], gaians: 3, teams: 1 });
    await show(<UpQuest slug="nutritious-food" />);
    expect([...main.querySelectorAll(".up-stat")].map((s) => s.textContent)).toEqual(["1Taken on by a team"]);
    expect(text()).not.toContain("2028");
  });
});
