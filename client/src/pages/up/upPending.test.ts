import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newTicket, rememberPending, takePending, UP_PENDING_KEY, type UpPending } from "./upPending";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const T = "ticket-one";
const mission = (slug: string): UpPending => ({ kind: "mission", slug });
const TOKEN = "Abcdefghij_klmnop-1234567890";
const invitation: UpPending = { kind: "invitation", token: TOKEN };

describe("what a sign-in is for", () => {
  it.each<[string, UpPending]>([
    ["a mission", mission("school-meals-from-nearby-farms")],
    ["a mission picked on a Quest's page", { kind: "mission", slug: "school-meals", quest: "nutritious-food" }],
    ["a Quest", { kind: "quest", slug: "nutritious-food" }],
    ["an invitation", invitation],
  ])("gives %s back once, and only once", (_name, pending) => {
    rememberPending(pending, T, NOW);
    expect(takePending(T, NOW + 5 * MINUTE)).toEqual(pending);
    expect(takePending(T, NOW + 5 * MINUTE)).toBeNull();
  });

  it.each([["a mission", mission("a-b")], ["an invitation", invitation]])("keeps %s past a 15-minute email link, and drops it after an hour", (_name, pending) => {
    rememberPending(pending, T, NOW);
    expect(takePending(T, NOW + 59 * MINUTE)).toEqual(pending);
    rememberPending(pending, T, NOW);
    expect(takePending(T, NOW + 61 * MINUTE)).toBeNull();
    expect(localStorage.getItem(UP_PENDING_KEY)).toBeNull();
  });

  it("belongs to the latest sign-in, whatever that one is for", () => {
    rememberPending(invitation, T, NOW);
    rememberPending(undefined, T, NOW + MINUTE);
    expect(takePending(T, NOW + MINUTE)).toBeNull();
    rememberPending(invitation, T, NOW);
    rememberPending(mission("c-d"), T, NOW + MINUTE);
    expect(takePending(T, NOW + MINUTE)).toEqual(mission("c-d"));
    expect(takePending(T, NOW + MINUTE)).toBeNull();
  });

  it("is given only to the sign-in that began it, and to nobody after a different one", () => {
    for (const other of [null, "", "ticket-two"]) {
      rememberPending(invitation, T, NOW);
      expect(takePending(other, NOW)).toBeNull();
      expect(takePending(T, NOW)).toBeNull();
    }
    // Without a ticket there is nothing to tie it to, so nothing is kept.
    rememberPending(invitation, undefined, NOW);
    expect(localStorage.getItem(UP_PENDING_KEY)).toBeNull();
  });

  it("makes a different ticket each time, safe in an address", () => {
    const made = new Set(Array.from({ length: 50 }, newTicket));
    expect(made.size).toBe(50);
    for (const ticket of made) expect(ticket).toMatch(/^[0-9a-f]{24}$/);
  });

  it("never acts on an invitation left by the older code, and clears it", () => {
    for (const read of [() => takePending(T, NOW), () => rememberPending(undefined, T, NOW)]) {
      localStorage.setItem("up:invite-token", TOKEN);
      read();
      expect(localStorage.getItem("up:invite-token")).toBeNull();
      expect(takePending(T, NOW)).toBeNull();
    }
  });

  it("ignores anything that isn't a mission or an invitation", () => {
    const bad = [mission(""), mission("../passport"), mission("A B"), mission("x".repeat(121)), mission("a--b"), { kind: "invitation", token: "short" }, { kind: "invitation", token: "has/slash/and?query=1" }, { kind: "other", slug: "ok" }] as UpPending[];
    for (const pending of bad) {
      rememberPending(pending, T, NOW);
      expect(localStorage.getItem(UP_PENDING_KEY)).toBeNull();
      localStorage.setItem(UP_PENDING_KEY, JSON.stringify({ ...pending, ticket: T, at: NOW }));
      expect(takePending(T, NOW)).toBeNull();
    }
    for (const raw of ["not json", "null", "[]", "{}", `{"kind":"mission","slug":"ok","ticket":"${T}"}`, `{"kind":"mission","slug":"ok","ticket":"${T}","at":${NOW + 5 * MINUTE}}`]) {
      localStorage.setItem(UP_PENDING_KEY, raw);
      expect(takePending(T, NOW)).toBeNull();
    }
  });

  it("does nothing when the browser blocks storage", () => {
    for (const method of ["getItem", "setItem", "removeItem"] as const) {
      vi.spyOn(localStorage, method).mockImplementation(() => { throw new Error("blocked"); });
    }
    expect(() => rememberPending(mission("a-b"), T, NOW)).not.toThrow();
    expect(takePending(T, NOW)).toBeNull();
  });
});
