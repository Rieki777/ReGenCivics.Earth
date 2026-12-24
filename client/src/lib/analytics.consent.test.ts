/**
 * The site's own counts follow the answer in the cookie box (analytics.ts).
 * They used to ignore it, and "Essential Only" kept an id like everybody else's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { track } from "./analytics";
import { COOKIE_CHOICE_KEY, readCookieChoice } from "./cookieChoice";

const ID = "rc-analytics-session";
let sent: Array<Record<string, unknown>>;
beforeEach(() => {
  localStorage.clear();
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response("{}"); }));
});
afterEach(() => { vi.unstubAllGlobals(); });
const answer = (what: string, at = Date.now()) => localStorage.setItem(COOKIE_CHOICE_KEY, `${at}:${what}`);

describe("counting visits", () => {
  it("sends nothing and keeps nothing after Essential Only", () => {
    localStorage.setItem(ID, JSON.stringify({ id: "old", t: Date.now() }));
    answer("declined");
    track("cta_click");
    expect(sent).toEqual([]);
    expect(localStorage.getItem(ID)).toBeNull();
  });

  it("counts without an id while there is no answer", () => {
    track("cta_click", { where: "home" });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ event: "cta_click", props: { where: "home" } });
    expect(sent[0]).not.toHaveProperty("sid");
    expect(localStorage.getItem(ID)).toBeNull();
  });

  it("ties a visit together only after a yes", () => {
    answer("accepted");
    track("cta_click");
    track("page_view");
    expect(sent[0]!.sid).toBeTruthy();
    expect(sent[1]!.sid).toBe(sent[0]!.sid);
  });
});

describe("the answer", () => {
  it("lasts a year, and anything unreadable is no answer", () => {
    answer("accepted", Date.now() - 366 * 24 * 60 * 60 * 1000);
    expect(readCookieChoice()).toBeNull();
    for (const junk of ["accepted", "x:accepted", `${Date.now()}:maybe`, ""]) {
      localStorage.setItem(COOKIE_CHOICE_KEY, junk);
      expect(readCookieChoice(), junk).toBeNull();
    }
  });
});
