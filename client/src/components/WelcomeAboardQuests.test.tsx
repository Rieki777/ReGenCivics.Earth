/**
 * Ticking off the ten Welcome Aboard quests on your profile: a tick shows only
 * once it is saved, and one that isn't says so on its own card.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const h = vi.hoisted(() => ({ questCompleted: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ analytics: { questCompleted: h.questCompleted } }));

import { trpc } from "@/lib/trpc";
import { noAnswer, refused, siteAnswering } from "@/test-trpc";
import { WELCOME_ABOARD_QUESTS } from "@/data/welcomeAboardQuests";
import { WelcomeAboardQuests } from "./WelcomeAboardQuests";

const WAIT = "That was a lot in a short time. Please try again in about 1 minute.";

/** The quests as the profile page shows them, fed by the saved profile. */
function Profile() {
  const { data: profile, refetch } = trpc.playerProfiles.me.useQuery();
  return profile ? <WelcomeAboardQuests profile={profile} onUpdate={() => refetch()} /> : null;
}

/** A server that keeps the list. Set `fail` to refuse a save, `failRead` to refuse a read, `slowRead` to hold one back. */
function profileServer() {
  const server = { saved: "[]", fail: null as unknown, failRead: null as unknown, slowRead: null as Promise<void> | null };
  const site = siteAnswering(async (path, input) => {
    if (path === "playerProfiles.me") {
      if (server.failRead) throw server.failRead;
      await server.slowRead;
      return { questsCompleted: server.saved };
    }
    if (server.fail) throw server.fail;
    server.saved = input.questsCompleted;
    return { success: true };
  });
  return Object.assign(server, { site });
}

const card = (number: number) => screen.getByText(WELCOME_ABOARD_QUESTS[number - 1].title).closest(".group") as HTMLElement;
const circle = (number: number) => within(card(number)).getByTitle(/^Mark /);
const tick = (number: number) => fireEvent.click(circle(number));

async function open() {
  const server = profileServer();
  render(<Profile />, { wrapper: server.site.wrapper });
  await screen.findByText("0/10");
  return server;
}

beforeEach(() => {
  h.questCompleted.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a tick that did not save", () => {
  it.each([
    ["when the server asks for a wait, says for how long", refused("TOO_MANY_REQUESTS", WAIT), `Not saved. ${WAIT}`],
    ["when something broke", refused("INTERNAL_SERVER_ERROR", "ER_LOCK_DEADLOCK"), "Not saved. Please try again."],
    ["when the connection dropped", noAnswer(), "Not saved. Please try again."],
  ])("%s, on that quest's card", async (_when, error, words) => {
    const server = await open();
    server.fail = error;
    tick(3);

    expect((await within(card(3)).findByRole("alert")).textContent).toBe(words);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(circle(3).title).toBe("Mark complete");
    expect(screen.getByText("0/10")).toBeInTheDocument();
    expect(h.questCompleted).not.toHaveBeenCalled();
  });

  it("can be tried again, and the line goes when it saves", async () => {
    const server = await open();
    server.fail = noAnswer();
    tick(3);
    await screen.findByRole("alert");

    server.fail = null;
    tick(3);
    await screen.findByText("1/10");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(circle(3).title).toBe("Mark incomplete");
    await waitFor(() => expect(h.questCompleted).toHaveBeenCalledTimes(1));
  });
});

it("keeps the first tick when the second follows right behind it", async () => {
  const server = await open();
  let arrive = () => {};
  server.slowRead = new Promise((resolve) => { arrive = resolve; });
  tick(1);
  await waitFor(() => expect(server.site.to("playerProfiles.me").length).toBeGreaterThan(1));
  tick(2); // the saved list is not back yet, so this tap waits
  arrive();
  await screen.findByText("1/10");
  await waitFor(() => expect(circle(2)).toBeEnabled());
  tick(2);
  await screen.findByText("2/10");
  expect(JSON.parse(server.saved)).toEqual(["welcome-aboard-1", "welcome-aboard-2"]);
});

it("keeps the first tick when it saved but the list could not be read back", async () => {
  const server = await open();
  vi.useFakeTimers();
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  server.failRead = noAnswer();
  tick(1);
  await pass(60_000); // the page has given up asking for the list
  expect(screen.getByText("1/10")).toBeInTheDocument();
  expect(circle(2)).toBeEnabled();

  tick(2);
  await pass(60_000);
  expect(screen.getByText("2/10")).toBeInTheDocument();
  expect(JSON.parse(server.saved)).toEqual(["welcome-aboard-1", "welcome-aboard-2"]);
});
