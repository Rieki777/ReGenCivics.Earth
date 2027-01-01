/**
 * What useAuth says while nobody knows who is there, on the real query library
 * (test/realQueries.tsx), and what the header and the menus draw then. A failed
 * auth.me left `user` null and `loading` false, as for somebody signed out, so
 * a signed-in member read "Sign in" (2026-12-31).
 */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answers, asked, button, HANG, ME, NETWORK, press, Refused, settle, show, signal } from "@/test/realQueries";
import { toast } from "sonner";
import { useAuth } from "./useAuth";
import Navigation from "@/components/Navigation";
import NavDrawer from "@/components/NavDrawer";
import { MobileMoreMenu } from "@/components/mobile/MobileMoreMenu";

vi.mock("@/components/SmartBottomNav", () => ({ default: () => null }));
vi.mock("@/components/mobile/MobileTabBar", () => ({ default: () => null }));
vi.mock("@/components/NotificationBell", () => ({ NotificationBell: () => <i>bell</i> }));
vi.mock("@/components/AuthDialog", () => ({ AuthDialog: () => null }));
vi.mock("@/components/mobile/NextQuestCard", () => ({ NextQuestCard: () => null }));
vi.mock("@/components/audio/CopyLinkButton", () => ({ CopyLinkButton: () => null }));
vi.mock("@/contexts/AudioContext", () => ({ useAudio: () => ({ currentSong: null, isPlaying: false }) }));
vi.mock("@/contexts/ReGenGuideContext", () => ({ useReGenGuide: () => ({ open() {} }) }));

let seen: ReturnType<typeof useAuth>;
const Who = () => { seen = useAuth(); return <p>{seen.user?.name ?? "nobody"}</p>; };
const timesAsked = () => asked.filter((path) => path === "auth.me").length;
const state = () => ({ loading: seen.loading, user: seen.user?.name ?? null, in: seen.isAuthenticated, unknown: seen.answerUnknown });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const key of Object.keys(answers)) delete answers[key];
  asked.length = 0;
});
afterEach(async () => { toast.dismiss(); await signal(true); vi.restoreAllMocks(); });

describe("useAuth", () => {
  it.each([
    ["the connection was lost", () => NETWORK],
    ["the server is in trouble", () => new Refused("INTERNAL_SERVER_ERROR", "Something went wrong on our side.")],
  ])("doesn't know when %s, and the other three say what they always said", async (_why, answer) => {
    answers["auth.me"] = answer;
    await show(<Who />);
    expect(state()).toEqual({ loading: false, user: null, in: false, unknown: true });
  });

  it("doesn't know while there is no signal, and learns by itself when there is", async () => {
    answers["auth.me"] = () => ME;
    await show(<p>before</p>);
    await signal(false);
    await show(<Who />, { fresh: false });
    expect(state()).toEqual({ loading: false, user: null, in: false, unknown: true });
    await signal(true);
    await settle();
    expect(state()).toEqual({ loading: false, user: "Mara", in: true, unknown: false });
  });

  it("knows once there is an answer, also when it is nobody or a no", async () => {
    for (const [answer, user] of [[ME, "Mara"], [null, null], [new Refused("UNAUTHORIZED", "No session"), null]] as const) {
      answers["auth.me"] = () => answer;
      await show(<Who />);
      expect(state()).toEqual({ loading: false, user, in: !!user, unknown: false });
    }
  });

  it("is loading the first time, and that isn't called unknown", async () => {
    answers["auth.me"] = () => HANG;
    await show(<Who />);
    expect(state()).toEqual({ loading: true, user: null, in: false, unknown: false });
  });

  it("stays unknown while it asks again, without loading, and keeps a member when a later question fails", async () => {
    answers["auth.me"] = () => NETWORK;
    await show(<Who />);
    answers["auth.me"] = () => HANG;
    void seen.refresh();
    await settle();
    expect(state()).toMatchObject({ loading: false, unknown: true });

    answers["auth.me"] = () => ME;
    await show(<Who />);
    answers["auth.me"] = () => NETWORK;
    void seen.refresh();
    await settle();
    expect(state()).toEqual({ loading: false, user: "Mara", in: true, unknown: false });
  });
});

describe("a page for members only", () => {
  // jsdom can't leave a page, but "#" moves, so the address tells.
  const Members = () => { useAuth({ redirectOnUnauthenticated: true, redirectPath: "#signin" }); return null; };
  beforeEach(() => window.history.replaceState({}, "", "/members"));

  it("sends nobody away for a question that failed", async () => {
    answers["auth.me"] = () => NETWORK;
    await show(<Members />);
    expect(window.location.hash).toBe("");
  });

  it("sends them to sign in once the answer is nobody, also after a failure", async () => {
    answers["auth.me"] = () => NETWORK;
    const Both = () => { const { refresh } = useAuth(); return <><Members /><button onClick={() => void refresh()}>ask</button></>; };
    await show(<Both />);
    answers["auth.me"] = () => null;
    await press(button(/^ask$/));
    await settle();
    expect(window.location.hash).toBe("#signin");
  });
});

const drawer = { open: true, onOpenChange() {}, onSignIn() {}, is4PathsActive: false, isPlayGameActive: false, isSeasonsActive: false, isSocialsBlogActive: false };
const everything = () => document.body.textContent ?? "";
describe.each([
  ["the header", () => <Navigation />, /^Your profile$/],
  ["the phone menu", () => <NavDrawer {...drawer} />, /^Sign Out$/],
  ["the Home menu on a phone", () => <MobileMoreMenu open onClose={() => {}} />, /^Your profile$/],
] as const)("%s", (_which, Draw, member) => {
  const isMember = () => !!button(member) || [...document.querySelectorAll("a")].some((a) => member.test(a.getAttribute("aria-label") ?? ""));

  it("offers to ask again and never to sign in, and a press brings the member", async () => {
    answers["auth.me"] = () => NETWORK;
    await show(Draw());
    expect(everything()).not.toMatch(/sign in/i);
    const again = button(/^Your account didn't load\. Try again$/);
    expect(again).toBeDefined();
    const before = timesAsked();
    await settle(300);
    expect(timesAsked()).toBe(before); // drawing it asks nothing
    await press(again);
    await settle();
    expect(timesAsked()).toBe(before + 1); // and one press asks once
    expect(button(/^Your account didn't load\. Try again$/)).toBe(again); // still there, with the keyboard on it
    expect(document.activeElement).toBe(again);

    answers["auth.me"] = () => ME;
    await press(again);
    await vi.waitFor(() => expect(isMember()).toBe(true), 5000); // the member's menu comes in its own chunk
    await settle();
    expect(button(/Your account didn't load/)).toBeUndefined();
    expect(document.activeElement).not.toBe(document.body);
  });

  it("says there is no signal, also when pressed, and brings the member when there is", async () => {
    answers["auth.me"] = () => ME;
    await show(<p>before</p>);
    await signal(false);
    await show(Draw(), { fresh: false });
    expect(everything()).not.toMatch(/sign in/i);
    const held = button(/^Your account didn't load\. There is no signal just now\./);
    expect(held).toBeDefined();
    expect(held!.textContent).not.toMatch(/try again/i);
    const said = () => document.querySelector("[data-sonner-toast]")?.textContent ?? "";
    expect(said()).toBe("");
    await press(held);
    await settle();
    expect(said()).toContain("There is no signal just now.");
    expect(timesAsked()).toBe(0);

    // The signal is back and the answer is on its way: a first question, so the
    // loading picture, and still no "Sign In".
    let answer!: (me: unknown) => void;
    answers["auth.me"] = () => new Promise((ok) => { answer = ok; });
    await signal(true);
    await act(async () => { await new Promise((ok) => setTimeout(ok, 60)); });
    expect(document.querySelector(".animate-pulse")).not.toBeNull();
    expect(everything()).not.toMatch(/sign in/i);
    answer(ME);
    await settle();
    expect(isMember()).toBe(true);
  });

  it("offers to sign in when the answer is nobody", async () => {
    answers["auth.me"] = () => null;
    await show(Draw());
    expect(button(/^Sign In$/)).toBeDefined();
    expect(button(/Your account didn't load/)).toBeUndefined();
  });
});

describe("the header's room", () => {
  const account = () => document.querySelector("nav")!.innerHTML.includes("justify-end");
  it("is kept after a wait for a signal too, also while the answer is on its way", async () => {
    await show(<p>before</p>);
    await signal(false);
    await show(<Navigation />, { fresh: false });
    expect(account()).toBe(true);
    answers["auth.me"] = () => HANG;
    await signal(true);
    await settle();
    expect(document.querySelector("nav .animate-pulse")).not.toBeNull();
    expect(account()).toBe(true);
  });
  it("is kept from the moment nobody knows, whichever answer comes, and isn't for anybody else", async () => {
    answers["auth.me"] = () => null;
    await show(<Navigation />);
    expect(account()).toBe(false);
    for (const answer of [ME, null]) {
      answers["auth.me"] = () => NETWORK;
      await show(<Navigation />);
      expect(account()).toBe(true);
      answers["auth.me"] = () => answer;
      await press(button(/Your account didn't load/));
      await settle();
      expect(account()).toBe(true);
    }
  });
});
