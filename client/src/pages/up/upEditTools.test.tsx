/**
 * Editing on the page itself (ADR-93, part two): who gets the button, what can
 * be pressed, that the page shows words as they are written and keeps none of
 * them until Save, and that a keyboard reaches everything a press does.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Link, Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Saved = { key: string; words: string; was: string | null };
const state = vi.hoisted(() => ({ role: "user" as string, editor: true, saves: [] as unknown[] }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: true, loading: false, user: { id: 7, role: state.role } }) }));
vi.mock("sonner", () => ({ toast: { success: () => {}, error: () => {} } }));
vi.mock("@/lib/trpc", () => {
  const quiet = { useMutation: () => ({ mutate: () => {}, mutateAsync: async () => ({ ok: true }), isPending: false }) };
  const answer = (data: () => unknown) => ({ useQuery: () => ({ data: data(), isLoading: false, refetch: () => {} }) });
  const cache = { cancel: async () => {}, getData: () => undefined, setData: () => {}, invalidate: async () => {} };
  return {
    trpc: {
      useUtils: () => ({ upWords: { current: cache, newestForEditor: cache, versions: cache, editing: cache } }),
      upWords: {
        current: answer(() => ({ words: {} })),
        newestForEditor: answer(() => (state.editor ? { words: {} } : null)),
        editing: answer(() => ({ isAdmin: state.role === "admin", current: [], recent: [], upgrades: [], editors: [] })),
        versions: answer(() => []),
        save: { useMutation: () => ({ isPending: false, mutateAsync: async (input: unknown) => (state.saves.push(input), { ok: true, words: (input as Saved).words }) }) },
        putBack: quiet,
        erase: quiet,
      },
    },
  };
});

import UpEditTools from "./UpEditTools";
import { Word } from "./UpWords";
import { UpWordsFromPage, useUpEditing } from "./UpWordsFromPage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let box: HTMLDivElement;
let went: string[];
const Tools = () => (useUpEditing().canEdit ? <UpEditTools /> : null);

async function open(path = "/games") {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  const { hook, history } = memoryLocation({ path, record: true });
  went = history;
  await act(async () =>
    root.render(
      <Router hook={hook}>
        <UpWordsFromPage>
          <h1><Word k="page.games.title" /></h1>
          <Link href="/quests"><Word k="page.games.all" /></Link>
          <p id="dates"><Word k="page.games.dates" /></p>
          <Tools />
        </UpWordsFromPage>
      </Router>,
    ),
  );
}
const button = (name: string) => [...box.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === name || b.getAttribute("aria-label") === name);
const press = (el: Element | null | undefined) => act(async () => { (el as HTMLElement).click(); await new Promise((done) => requestAnimationFrame(done)); });
const key = (el: EventTarget, init: KeyboardEventInit) => act(async () => { el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })); await new Promise((done) => requestAnimationFrame(done)); });
const marks = () => [...box.querySelectorAll<HTMLElement>("[data-up-word]")].map((m) => m.dataset.upWord);
const title = () => box.querySelector("h1")!.textContent;
const write = (words: string) =>
  act(async () => {
    const field = box.querySelector("textarea")!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, words);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("editing on the page", () => {
  beforeEach(() => {
    sessionStorage.clear();
    Object.assign(state, { role: "user", editor: true, saves: [] });
    // jsdom lays nothing out, so every mark would read as hidden.
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    Element.prototype.scrollIntoView = () => {};
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    box.remove();
    vi.restoreAllMocks();
  });

  it("is offered to an editor and to nobody else, and changes nothing on the page until it starts", async () => {
    state.editor = false;
    await open();
    expect(button("Edit this page")).toBeUndefined();
    expect(marks()).toEqual([]);
    await act(async () => root.unmount());
    box.remove();
    state.editor = true;
    await open();
    expect(button("Edit this page")).toBeDefined();
    expect(marks()).toEqual([]);
  });

  it("is not on a page for one person's business", async () => {
    await open("/curate");
    expect(button("Edit this page")).toBeUndefined();
  });

  it("marks what this person may change: an admin has the line about partners too", async () => {
    await open();
    await press(button("Edit this page"));
    expect(marks()).toEqual(["page.games.title", "page.games.all"]);
    await act(async () => root.unmount());
    box.remove();
    state.role = "admin";
    sessionStorage.clear();
    await open();
    await press(button("Edit this page"));
    expect(marks()).toEqual(["page.games.title", "page.games.all", "page.games.dates"]);
  });

  it("starts and stops on Ctrl+Shift+E, and the focus follows", async () => {
    await open();
    await key(document, { key: "E", ctrlKey: true, shiftKey: true });
    expect(document.activeElement).toBe(button("Words here"));
    await key(document, { key: "e", metaKey: true, shiftKey: true });
    expect(document.activeElement).toBe(button("Edit this page"));
    await key(document, { key: "e", ctrlKey: true });
    expect(button("Edit this page")).toBeDefined();
  });

  it("opens the words that are pressed, and never follows the link around them", async () => {
    await open();
    await press(button("Edit this page"));
    await press(box.querySelector("a [data-up-word]"));
    expect(went).toEqual(["/games"]);
    expect(box.querySelector("[role=dialog] h2")!.textContent).toBe("Games: Link to this page");
    // The link's own press, which is what Enter on it is, still goes.
    await press(box.querySelector("a"));
    expect(went).toEqual(["/games", "/quests"]);
  });

  it("shows the words on the page as they are written, and saves them only on Save", async () => {
    await open();
    await press(button("Edit this page"));
    await press(box.querySelector("h1 [data-up-word]"));
    expect(document.activeElement).toBe(box.querySelector("textarea"));
    await write("Thirteen games");
    expect(title()).toBe("Thirteen games");
    expect(state.saves).toEqual([]);
    await press(button("Save"));
    expect(state.saves).toEqual([{ key: "page.games.title", words: "Thirteen games", was: "Twelve games, each a chapter of the story", sure: false }]);
    expect(box.querySelector("[role=dialog]")).toBeNull();
    expect(document.activeElement).toBe(button("Words here"));
  });

  it("puts the page back on Escape, and keeps what was written for when it is opened again", async () => {
    await open();
    await press(button("Edit this page"));
    await press(box.querySelector("h1 [data-up-word]"));
    await write("Thirteen games");
    await key(box.querySelector("textarea")!, { key: "Escape" });
    expect(title()).toBe("Twelve games, each a chapter of the story");
    expect(document.activeElement).toBe(button("Words here"));
    await press(button("Words here"));
    const row = [...box.querySelectorAll(".up-edit-row")].find((r) => r.textContent!.startsWith("Games: Heading"))!;
    expect(row.textContent).toContain("Not saved yet");
    await press(row);
    expect(box.querySelector("textarea")!.value).toBe("Thirteen games");
    expect(title()).toBe("Thirteen games");
    await press(button("Done"));
    expect([title(), marks()]).toEqual(["Twelve games, each a chapter of the story", []]);
  });

  it("lists every piece of the page for a keyboard, with the ones that don't show just now", async () => {
    await open();
    await press(button("Edit this page"));
    await press(button("Words here"));
    const [now, later] = [...box.querySelectorAll(".up-edit-list")].map((l) => [...l.querySelectorAll(".up-edit-row-label")].map((r) => r.textContent));
    expect(now).toEqual(["Games: Heading", "Games: Link to this page"]);
    expect(later).toContain("Games: What a shared link says");
    expect(later).toContain("Games: Immersive Futures: note");
    expect(later).not.toContain("Games: Line under the list");
  });

  it("knows which words are on the page from its first draw, so no row moves under a keyboard's focus", async () => {
    await open();
    await press(button("Edit this page"));
    const lists: number[] = [];
    const seen = new MutationObserver(() => lists.push(box.querySelectorAll(".up-edit-list")[1]?.querySelectorAll("li").length ?? -1));
    seen.observe(box, { childList: true, subtree: true });
    await press(button("Words here"));
    seen.disconnect();
    expect(new Set(lists).size).toBe(1);
  });

  it("is still on after a reload, without taking the focus", async () => {
    await open();
    await press(button("Edit this page"));
    await act(async () => root.unmount());
    box.remove();
    await open();
    expect(marks()).toEqual(["page.games.title", "page.games.all"]);
    expect(document.activeElement).toBe(document.body);
  });
});
