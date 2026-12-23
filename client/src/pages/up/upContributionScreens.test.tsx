/**
 * Writing a contribution down, and confirming one: what an incomplete form
 * says, where the keyboard goes when a pressed button leaves, and that a
 * decision can be taken back with the version it left behind.
 */
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { upLocalDay } from "@shared/upContribution";

const state = vi.hoisted(() => ({ sent: [] as Record<string, unknown>[], fail: null as null | { message: string; data: { code: string } }, mine: undefined as unknown, waiting: undefined as unknown, refetched: 0 }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: true, user: { name: "Ana" }, loading: false }) }));
vi.mock("@/lib/trpc", () => {
  const cache = { invalidate: () => {} };
  const mutation = {
    useMutation: (o: { onSuccess?: (r: unknown, v: unknown) => void; onError?: (e: unknown) => void }) => ({
      isPending: false,
      mutate: (v: Record<string, unknown>) => {
        state.sent.push(v);
        if (state.fail) o.onError?.(state.fail);
        else o.onSuccess?.({ id: 1, version: Number(v.version ?? 0) + 1 }, v);
      },
    }),
  };
  const query = (data: () => unknown) => ({ useQuery: () => ({ data: data(), errorUpdateCount: 0, isPaused: false, isFetching: false, refetch: () => void state.refetched++ }) });
  return {
    trpc: {
      useUtils: () => ({ upContributions: { mine: cache } }),
      upGame: { overview: query(() => ({ upgrades: [{ slug: "school-meals", title: "School meals", questSlugs: ["nutritious-food"] }] })) },
      upContributions: { mine: query(() => state.mine), waiting: query(() => state.waiting), save: mutation, remove: mutation, decide: mutation },
    },
  };
});

import { MyContributions } from "./UpContributions";
import UpConfirm from "./UpConfirm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let box: HTMLDivElement;
const show = (el: ReactElement) => act(async () => root.render(el));
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name)!;
const press = (name: string) => act(async () => { button(name).click(); });
const type = (selector: string, value: string) => act(async () => {
  const el = box.querySelector<HTMLInputElement>(selector)!;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
  el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});
const alerts = () => [...box.querySelectorAll("[role=alert]")].map((a) => a.textContent);

beforeEach(() => {
  Object.assign(state, { fail: null, refetched: 0, mine: { entries: [], reviews: false, toConfirm: 0 } });
  state.sent.length = 0;
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
});

describe("writing down what you did", () => {
  it("says what is missing, goes to the first of it, and sends nothing", async () => {
    await show(<MyContributions joined={[]} name="Ana Ribeiro" />);
    await press("Write down something you did");
    expect(document.activeElement?.id).toBe("up-co-what");
    await press("Add it to my record");
    expect(alerts()).toEqual(["Say what you did, in a sentence or two.", "Choose the Quest it was for."]);
    expect(document.activeElement?.id).toBe("up-co-what");
    expect(document.activeElement?.getAttribute("aria-describedby")).toContain("up-co-what-wrong");
    expect(state.sent).toEqual([]);
    // Each one goes as its field is filled in, and the other stays.
    await type("#up-co-what", "I cooked lunch.");
    expect(alerts()).toEqual(["Choose the Quest it was for."]);
    await type("#up-co-quest", "water-security");
    expect(alerts()).toEqual([]);
  });

  it("sends the words, today unless changed, and the Quest, then gives the keyboard back", async () => {
    await show(<MyContributions joined={["nutritious-food"]} name="Ana Ribeiro" />);
    await press("Write down something you did");
    // Someone in one Quest doesn't have to choose it again.
    expect(box.querySelector<HTMLSelectElement>("#up-co-quest")!.value).toBe("nutritious-food");
    await type("#up-co-what", "  I cooked lunch.  ");
    await type("#up-co-mission", "school-meals");
    await press("Add it to my record");
    expect(state.sent).toEqual([{ id: undefined, name: "Ana Ribeiro", what: "I cooked lunch.", doneOn: upLocalDay(), questSlug: "nutritious-food", upgradeSlug: "school-meals" }]);
    expect(document.activeElement?.textContent).toBe("Write down something you did");
  });

  it("asks for a name when the account has none, and never fills in an email", async () => {
    await show(<MyContributions joined={["nutritious-food"]} name="ana@example.org" />);
    await press("Write down something you did");
    expect(box.querySelector<HTMLInputElement>("#up-co-name")!.value).toBe("");
    await type("#up-co-what", "I cooked lunch.");
    await press("Add it to my record");
    expect(alerts()).toEqual(["Say who did it, so the Steward can tell."]);
    expect(document.activeElement?.id).toBe("up-co-name");
    expect(state.sent).toEqual([]);
  });

  it("drops the mission when the Quest changes, because it belongs to the other one", async () => {
    await show(<MyContributions joined={["nutritious-food"]} name="Ana Ribeiro" />);
    await press("Write down something you did");
    await type("#up-co-mission", "school-meals");
    await type("#up-co-quest", "water-security");
    expect(box.querySelector<HTMLSelectElement>("#up-co-mission")!.value).toBe("");
  });

  it("lets a confirmed one be removed and never changed, and offers no field for an amount", async () => {
    const row = { version: 1, name: "Ana Ribeiro", questSlug: "nutritious-food", upgradeSlug: null, upgradeTitle: null, doneOn: "2026-12-01", reviewNote: null, reviewedAt: null };
    state.mine = { reviews: false, toConfirm: 0, entries: [{ ...row, id: 1, what: "I cooked.", status: "confirmed", reviewedBy: "Kenji" }, { ...row, id: 2, what: "I planted.", status: "sent_back", reviewedBy: null, reviewNote: "Where?" }] };
    await show(<MyContributions joined={[]} name="Ana Ribeiro" />);
    expect(button("Change it: I cooked.")).toBeUndefined();
    expect(button("Remove: I cooked.")).toBeDefined();
    expect(box.textContent).toContain("Confirmed by Kenji.");
    expect(box.textContent).toContain("A curator wrote: Where?");
    await press("Change it: I planted.");
    expect(box.querySelector<HTMLTextAreaElement>("#up-co-what")!.value).toBe("I planted.");
    expect([...box.querySelectorAll("form input, form select, form textarea")].map((f) => f.id)).toEqual(["up-co-what", "up-co-when", "up-co-quest", "up-co-mission", "up-co-name"]);
    expect(box.textContent).not.toMatch(/[£$€]|\bpay|\bpaid|\bvalue|\bworth|\bhours|\breward|\bStars?\b/i);
  });
});

describe("confirming", () => {
  const row = { version: 4, questSlug: "nutritious-food", upgradeSlug: null, upgradeTitle: null, doneOn: "2026-12-01", sentAt: new Date(), isYours: false };
  beforeEach(() => {
    state.waiting = { access: "steward", quests: ["nutritious-food"], entries: [{ ...row, id: 7, who: "Rosa Quispe", what: "I stored potatoes." }, { ...row, id: 8, who: "Ana", what: "I planted.", isYours: true }] };
  });

  it("confirms what was read, and takes it back", async () => {
    await show(<UpConfirm />);
    await press("Confirm it: Rosa Quispe");
    expect(document.activeElement?.textContent).toBe("Confirmed.");
    await press("Undo: Rosa Quispe");
    expect(document.activeElement).toBe(button("Confirm it: Rosa Quispe"));
    expect(state.sent).toEqual([{ decision: "confirm", id: 7, version: 4 }, { decision: "undo", id: 7, version: 5 }]);
  });

  it("sends one back only with a word about what would help", async () => {
    await show(<UpConfirm />);
    await press("Send it back: Rosa Quispe");
    expect(document.activeElement?.id).toBe("up-note-7");
    await press("Send it back");
    expect(alerts()).toEqual(["Say what would help."]);
    expect(state.sent).toEqual([]);
    await type("#up-note-7", "Which village?");
    await press("Send it back");
    expect(state.sent).toEqual([{ decision: "send_back", id: 7, version: 4, note: "Which village?" }]);
    expect(box.textContent).toContain("Sent back to Rosa Quispe, with your note.");
  });

  it("offers nothing to press on their own", async () => {
    await show(<UpConfirm />);
    expect(button("Confirm it: Ana")).toBeUndefined();
    expect(box.textContent).toContain("This one is yours, so someone else confirms it.");
  });

  it("reads the list again when the words changed under them", async () => {
    state.fail = { message: "This changed while you were reading it.", data: { code: "CONFLICT" } };
    await show(<UpConfirm />);
    await press("Confirm it: Rosa Quispe");
    expect(state.refetched).toBe(1);
    expect(button("Confirm it: Rosa Quispe")).toBeDefined();
  });

  it("tells anyone else whose job it is", async () => {
    state.waiting = null;
    await show(<UpConfirm />);
    expect(box.textContent).toContain("Yours are on your passport.");
    expect(box.querySelectorAll("button")).toHaveLength(0);
  });
});
