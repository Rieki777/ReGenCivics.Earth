/**
 * Unsaved words survive a reload, because a release of the site reloads open
 * pages. They belong to whoever wrote them: on a shared computer the next
 * editor in the same tab never finds them, and can't save them as their own.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ user: { id: 1 } as { id: number } | null }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: Boolean(state.user), user: state.user, loading: false }) }));
vi.mock("@/lib/trpc", () => {
  const quiet = { useMutation: () => ({ mutate: () => {}, mutateAsync: async () => ({ ok: true }), isPending: false }) };
  const editing = { isAdmin: false, current: [], recent: [], upgrades: [], editors: [] };
  return { trpc: { useUtils: () => ({}), upWords: { editing: { useQuery: () => ({ data: editing, isLoading: false }) }, save: quiet, putBack: quiet, erase: quiet } } };
});

import UpCurateWords from "./UpCurateWords";

const NAME = "Water Security: Its opening paragraph";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let box: HTMLDivElement;
/** The tab loads afresh, for whoever is signed in now. */
const load = async (user: number) => {
  await act(async () => root?.unmount());
  state.user = { id: user };
  root = createRoot(box);
  await act(async () => root.render(<UpCurateWords />));
};
const field = () => box.querySelector("textarea");
const write = (words: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field(), words);
    field()!.dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("words someone was still writing", () => {
  beforeEach(() => {
    sessionStorage.clear();
    box = document.body.appendChild(document.createElement("div"));
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    box.remove();
  });

  it("come back after a reload, for the person who wrote them", async () => {
    await load(1);
    expect(field()).toBeNull();
    await act(async () => box.querySelector<HTMLElement>(`button[aria-label="Change ${NAME}"]`)!.click());
    await write("Every river ran clean.");
    await load(1);
    expect(field()!.value).toBe("Every river ran clean.");
    expect(box.textContent).toContain("We kept what you'd started.");
  });

  it("are never the next person's, and are forgotten once someone else signs in", async () => {
    await load(1);
    await act(async () => box.querySelector<HTMLElement>(`button[aria-label="Change ${NAME}"]`)!.click());
    await write("Every river ran clean.");
    expect(sessionStorage.length).toBe(1);
    await load(2);
    expect(field()).toBeNull();
    expect(sessionStorage.length).toBe(0);
    await load(1);
    expect(field()).toBeNull();
  });
});
