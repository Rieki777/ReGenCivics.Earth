/**
 * One shared device, one visitor after another (2026-12-23). Whoever signs in
 * last gets what they signed in for, or nothing: never the mission or the
 * invitation of someone who walked away. Drives the real sign-in dialog and the
 * real invitation page.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ signedIn: false, signalled: [] as unknown[], accepted: [] as unknown[], joined: [] as unknown[] }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: state.signedIn, user: null, loading: false }) }));
vi.mock("@/lib/trpc", () => {
  const cache = { invalidate: () => {} };
  const mutation = (calls: unknown[]) => ({ useMutation: () => ({ mutate: (v: unknown) => void calls.push(v), isPending: false }) });
  return {
    trpc: {
      useUtils: () => ({ upGame: { overview: cache, me: cache, upgrade: cache } }),
      upGame: {
        signal: mutation(state.signalled),
        unsignal: mutation([]),
        acceptInvitation: mutation(state.accepted),
        joinQuest: mutation(state.joined),
        leaveQuest: mutation([]),
        overview: { useQuery: () => ({ data: undefined }) },
        me: { useQuery: () => ({ data: undefined }) },
        invitation: { useQuery: () => ({ data: { name: "Ana", league: "water", personalNote: null, invitedBy: "Lucian", gamesPlayed: null, accepted: false }, isLoading: false }) },
      },
    },
  };
});

import { getUpQuest } from "@shared/upGame";
import { upFirstPaintHtml } from "../../../../server/_core/up-first-paint";
import UpInvite from "./UpInvite";
import { UpJoinQuestView } from "./UpJoinQuestView";
import { missionJoinedWords, SignalButton, UpSignInProvider, useUpSignIn } from "./upUi";
import { joinedQuestWords, useJoinQuest } from "./useJoinQuest";
import { usePendingAfterSignIn } from "./usePendingAfterSignIn";

const TOKEN = "Abcdefghij_klmnop-1234567890";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let box: HTMLDivElement;

/** The Quest whose page is open. */
let onQuest = "nutritious-food";
/** Something that happens while the app is still drawing itself. */
let whileDrawing: (() => void) | null = null;
function LastDrawn() {
  whileDrawing?.();
  return null;
}
function Site() {
  const signIn = useUpSignIn();
  usePendingAfterSignIn();
  return (
    <>
      <button id="mission" onClick={() => signIn.open("Pick", "/upgrades/school-meals", { kind: "mission", slug: "school-meals" })}>mission</button>
      <button id="menu" onClick={() => signIn.open()}>menu</button>
      <div id="invite"><UpInvite token={TOKEN} /></div>
      <div id="quest"><UpJoinQuestView {...useJoinQuest(getUpQuest(onQuest))} /></div>
      <div id="quest-mission"><SignalButton slug="school-meals" title="School meals" signalled={false} teamed={false} quest="nutritious-food" /></div>
      <LastDrawn />
    </>
  );
}
const draw = () => act(async () => root.render(<UpSignInProvider><Site /></UpSignInProvider>));
const press = (selector: string) => act(async () => { box.querySelector<HTMLElement>(selector)!.click(); });
const byEmail = async () => {
  await act(async () => {
    const input = box.querySelector<HTMLInputElement>("#up-signin-email")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "guest@example.org");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { box.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  returnTo = (JSON.parse(String(vi.mocked(fetch).mock.lastCall![1]!.body)) as { returnTo: string }).returnTo;
};
const byGoogle = () => act(async () => {
  const link = [...box.querySelectorAll("a")].find((a) => a.textContent?.includes("Google"))!;
  returnTo = new URL(link.href).searchParams.get("returnTo")!;
  link.addEventListener("click", (e) => e.preventDefault(), { once: true });
  link.click();
});
const close = () => act(async () => { box.querySelector("dialog")!.close(); });
/** Where the last sign-in begun here comes back to. */
let returnTo = "";
/** Someone finishes signing in on this device: the page loads afresh at the return path. */
const signedIn = async (path = returnTo) => {
  await act(async () => root.unmount());
  window.history.replaceState(null, "", path);
  state.signedIn = true;
  root = createRoot(box);
  await draw();
};
/** The next visitor finds the site open and signed out. */
const signedOut = async () => {
  await act(async () => root.unmount());
  window.history.replaceState(null, "", "/up");
  state.signedIn = false;
  root = createRoot(box);
  await draw();
};
const done = () => ({ signalled: state.signalled, accepted: state.accepted, ...(state.joined.length > 0 ? { joined: state.joined } : {}) });

beforeEach(async () => {
  onQuest = "nutritious-food";
  localStorage.clear();
  window.history.replaceState(null, "", "/up");
  state.signedIn = false;
  state.signalled.length = 0;
  state.accepted.length = 0;
  state.joined.length = 0;
  // jsdom has <dialog> without its methods.
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await draw();
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});

describe("signing in does what this person signed in for", () => {
  it.each([["email", byEmail], ["Google", byGoogle]])("signals their mission, by %s", async (_name, signIn) => {
    await press("#mission");
    await signIn();
    await signedIn();
    expect(done()).toEqual({ signalled: [{ upgradeSlug: "school-meals" }], accepted: [] });
  });

  it.each([["email", byEmail], ["Google", byGoogle]])("accepts their invitation, by %s", async (_name, signIn) => {
    await press("#invite button");
    await signIn();
    await signedIn();
    expect(done()).toEqual({ signalled: [], accepted: [{ token: TOKEN }] });
  });

  it.each([["email", byEmail], ["Google", byGoogle]])("joins their Quest, by %s, and brings them back to it", async (_name, signIn) => {
    await press("#quest button");
    // Nothing is joined until they are in.
    expect(done()).toEqual({ signalled: [], accepted: [] });
    await signIn();
    expect(returnTo).toMatch(/^\/up\/quests\/nutritious-food\?for=[0-9a-f]{24}$/);
    await signedIn();
    expect(done()).toEqual({ signalled: [], accepted: [], joined: [{ questSlug: "nutritious-food" }] });
  });

  it("joins the Quest with a mission picked on its page, as one act", async () => {
    await press("#quest-mission button");
    await byEmail();
    await signedIn();
    expect(done()).toEqual({ signalled: [{ upgradeSlug: "school-meals", questSlug: "nutritious-food" }], accepted: [] });
  });

  it("keeps an invitation's token out of the return path", async () => {
    await press("#invite button");
    await byEmail();
    expect(returnTo).toMatch(/^\/up\/passport\?for=[0-9a-f]{24}$/);
    expect([...box.querySelectorAll("a")].some((a) => a.href.includes(TOKEN))).toBe(false);
    // The menu's own "Sign in", pressed on the invitation's page.
    await signedOut();
    await act(async () => window.history.pushState(null, "", `/invite/${TOKEN}`));
    await press("#menu");
    await byEmail();
    expect(returnTo).toBe("/up/passport");
  });

  it("takes the ticket out of the address once it has been read", async () => {
    await press("#mission");
    await byEmail();
    expect(returnTo).toMatch(/^\/up\/upgrades\/school-meals\?for=/);
    await signedIn();
    expect(window.location.pathname + window.location.search).toBe("/up/upgrades/school-meals");
  });
});

describe("a Quest whose own name starts with The", () => {
  it("is named once in what joining says back", () => {
    expect(joinedQuestWords("wealthy-commons")).toMatch(/^You've joined the Wealthy Commons Quest\./);
    expect(missionJoinedWords("wealthy-commons")).toContain("in the Wealthy Commons Quest.");
    expect(joinedQuestWords("nutritious-food")).toMatch(/^You've joined the Nutritious Food Quest\./);
  });
});

describe("Join pressed before the app is there", () => {
  const drawn = () => {
    // The server's own drawing and its own scripts, as the browser gets them.
    const html = upFirstPaintHtml("/up", "/quests/nutritious-food")!;
    const page = document.body.appendChild(document.createElement("div"));
    page.innerHTML = html;
    page.querySelectorAll('script[nonce="{{NONCE}}"]').forEach((s) => new Function(s.textContent!)());
    return { button: page.querySelector<HTMLButtonElement>("main [data-up-early]")!, clear: () => page.remove() };
  };
  const arrive = async (isIn: boolean) => {
    await act(async () => root.unmount());
    const page = drawn();
    page.button.click();
    expect(page.button.getAttribute("aria-busy")).toBe("true");
    page.clear();
    state.signedIn = isIn;
    root = createRoot(box);
    await draw();
  };

  it("opens the sign-in for someone signed out, and joins once they are in", async () => {
    await arrive(false);
    expect(box.querySelector("dialog")!.hasAttribute("open")).toBe(true);
    expect(box.querySelector("#up-signin-desc")!.textContent).toContain("Nutritious Food");
    expect(done()).toEqual({ signalled: [], accepted: [] });
    await byEmail();
    await signedIn();
    expect(done()).toEqual({ signalled: [], accepted: [], joined: [{ questSlug: "nutritious-food" }] });
  });

  it("isn't missed when it lands while the app is drawing itself", async () => {
    // A slow phone draws in steps and takes taps between them (one in two walks, 2026-12-23).
    await act(async () => root.unmount());
    const page = drawn();
    whileDrawing = () => { page.button.click(); whileDrawing = null; };
    root = createRoot(box);
    await draw();
    page.clear();
    expect(box.querySelector("dialog")!.hasAttribute("open")).toBe(true);
  });

  it("never joins another Quest that was opened before the press could be answered", async () => {
    await act(async () => root.unmount());
    const page = drawn();
    page.button.click();
    page.clear();
    state.signedIn = true;
    onQuest = "water-security";
    root = createRoot(box);
    await draw();
    expect(done()).toEqual({ signalled: [], accepted: [] });
    // And it doesn't wait there for them to come back.
    await act(async () => root.unmount());
    onQuest = "nutritious-food";
    root = createRoot(box);
    await draw();
    expect(done()).toEqual({ signalled: [], accepted: [] });
  });

  it("joins someone signed in, once", async () => {
    await arrive(true);
    expect(done()).toEqual({ signalled: [], accepted: [], joined: [{ questSlug: "nutritious-food" }] });
    // Coming back to the page later doesn't press it again.
    await signedOut();
    expect(box.querySelector("dialog")!.hasAttribute("open")).toBe(false);
  });
});

describe("the next person on a shared device", () => {
  it.each([["an invitation", "#invite button"], ["a mission", "#mission"], ["a Quest", "#quest button"]])("isn't given %s someone else walked away from", async (_name, first) => {
    for (const nextSignsIn of [byEmail, byGoogle]) {
      await press(first);
      await byEmail();
      await close();
      await press("#menu");
      await nextSignsIn();
      await signedIn();
      expect(done()).toEqual({ signalled: [], accepted: [] });
      expect(JSON.stringify({ ...localStorage })).not.toContain(TOKEN);
      await signedOut();
    }
  });

  it.each([["an invitation", "#invite button"], ["a mission", "#mission"], ["a Quest", "#quest button"]])("isn't given %s when they signed in from the hub, or with someone else's link", async (_name, first) => {
    for (const path of ["/up", "/up/passport", "/up/passport?for=000000000000000000000000"]) {
      await press(first);
      await byEmail();
      await signedIn(path);
      expect(done()).toEqual({ signalled: [], accepted: [] });
      expect(localStorage.length).toBe(0);
      await signedOut();
    }
  });

  it("isn't given anything from a dialog that was closed, or a link that wasn't sent", async () => {
    await press("#invite button");
    await close();
    expect(JSON.stringify({ ...localStorage })).not.toContain(TOKEN);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
    await press("#invite button");
    await byEmail();
    await signedIn();
    expect(done()).toEqual({ signalled: [], accepted: [] });
  });
});
