/**
 * A sign-in that doesn't finish brings the person to /sign-in with a short
 * code and the place they were going, whatever stopped it: an old Google or
 * Apple round trip, Cancel, an answer that never came, a spent email link, or
 * too many tries at once. Scripts still get their status codes.
 *
 * No database and no network: the store is mocked and Google is played by the
 * fetch stub below. The email round trip on a real table is
 * server/auth.email-return.test.ts (scratch database).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ rows: [] as Array<{ returnTo: string | null }>, lookups: 0 }));
vi.mock("./db", async (orig) => ({
  ...(await orig<typeof import("./db")>()),
  upsertUser: vi.fn().mockResolvedValue(undefined),
  getUserByOpenId: vi.fn().mockResolvedValue(undefined),
  findAndConsumeEmailToken: vi.fn().mockResolvedValue(null),
  linkGithubToProfile: vi.fn().mockResolvedValue("linked"),
  // The one read oauth.ts makes itself: where a spent link was heading.
  getDb: vi.fn(async () => ({
    select: () => ({ from: () => ({ where: () => ({ limit: async () => { store.lookups++; return store.rows; } }) }) }),
  })),
}));

import express from "express";
import type { AddressInfo } from "node:net";
import { request as httpRequest, type Server } from "node:http";
import { readFileSync } from "node:fs";
import * as db from "./db";
import { ENV } from "./_core/env";
import { registerOAuthRoutes, signInBusyPage } from "./_core/oauth";
import { sdk } from "./_core/sdk";
import { COOKIE_NAME } from "@shared/const";
import { rateLimitMiddleware } from "./_core/security";
import { EMAIL_LINKS_PER_CONNECTION, SIGN_IN_STARTS_PER_CONNECTION, SIGN_IN_TRIES_WINDOW_MS } from "@shared/signInProblem";

const PLACE = "/project/hill-farm?campaign=3#needs";
const BROWSER = { "Sec-Fetch-Mode": "navigate", Accept: "text/html,application/xhtml+xml" };

let server: Server;
let port = 0;
let ip = 0;
const nextIp = () => `198.51.100.${++ip}`;

type Reply = { status: number; location: string | null; body: string; headers: Record<string, string | string[] | undefined> };

/** Plain http, so a test can say exactly which headers a browser (or a script) sends. */
function call(path: string, opts: { method?: string; headers?: Record<string, string>; form?: Record<string, string> } = {}): Promise<Reply> {
  const body = opts.form ? new URLSearchParams(opts.form).toString() : undefined;
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port,
        path,
        method: opts.method ?? (body ? "POST" : "GET"),
        headers: {
          ...(body ? { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": String(Buffer.byteLength(body)) } : {}),
          ...opts.headers,
        },
      },
      (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, location: res.headers.location ?? null, body: text, headers: res.headers }));
      },
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

/** Where a reply sends someone: the page, the code and the place kept. */
function arrival(reply: Reply) {
  const url = new URL(reply.location ?? "", "https://hub.test");
  return {
    page: url.origin === "https://hub.test" ? url.pathname : url.origin + url.pathname,
    problem: url.searchParams.get("problem"),
    returnTo: url.searchParams.get("returnTo"),
  };
}

/** Start a real sign-in and keep the state Google or Apple would hand back. */
async function begin(provider: "google" | "apple", returnTo?: string): Promise<string> {
  const q = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : "";
  const reply = await call(`/api/oauth/${provider}${q}`, { headers: { ...BROWSER, "X-Forwarded-For": nextIp() } });
  const state = new URL(reply.location!).searchParams.get("state");
  expect(state).toBeTruthy();
  return state!;
}

const google = (params: Record<string, string>, headers: Record<string, string> = BROWSER) =>
  call(`/api/oauth/google/callback?${new URLSearchParams(params)}`, { headers: { "X-Forwarded-For": nextIp(), ...headers } });
const apple = (form: Record<string, string>, headers: Record<string, string> = BROWSER) =>
  call("/api/oauth/apple/callback", { form, headers: { "X-Forwarded-For": nextIp(), ...headers } });

/** Move the clock on without stopping the server's timers. */
async function later<T>(ms: number, run: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });
  try {
    return await run();
  } finally {
    vi.useRealTimers();
  }
}

/** Someone else's place, dropped into a state they didn't sign. */
function tamper(state: string, returnTo: string): string {
  const [payload, sig] = state.split(".");
  const data = JSON.parse(Buffer.from(payload!, "base64url").toString("utf8"));
  return `${Buffer.from(JSON.stringify({ ...data, r: returnTo })).toString("base64url")}.${sig}`;
}

const realFetch = globalThis.fetch;
/** Google's two endpoints, answering what the test asks for. */
function googleAnswers(token: { status: number; body: unknown } | "timeout") {
  vi.stubGlobal("fetch", vi.fn(async (input: any) => {
    const url = String(input);
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      if (token === "timeout") throw new Error("timeout");
      return new Response(JSON.stringify(token.body), { status: token.status, headers: { "Content-Type": "application/json" } });
    }
    if (url.startsWith("https://www.googleapis.com/oauth2/v2/userinfo")) {
      return new Response(JSON.stringify({ id: "g-1", email: null, name: "Ana" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    throw new Error(`unexpected fetch ${url}`);
  }));
}

beforeAll(async () => {
  const app = express();
  app.set("trust proxy", true);
  app.use("/api/oauth", rateLimitMiddleware(60 * 1000, 10, signInBusyPage));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  registerOAuthRoutes(app);
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  port = (server.address() as AddressInfo).port;
});
afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});
beforeEach(() => {
  store.rows = [];
  store.lookups = 0;
  vi.mocked(db.findAndConsumeEmailToken).mockReset().mockResolvedValue(null);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal("fetch", realFetch);
});

describe("a sign-in that took too long", () => {
  it("Google: says so, and keeps the place it was signed with", async () => {
    const state = await begin("google", PLACE);
    const reply = await later(16 * 60_000, () => google({ code: "x", state }));
    expect(reply.status).toBe(302);
    expect(arrival(reply)).toEqual({ page: "/sign-in", problem: "expired", returnTo: PLACE });
    expect(reply.headers["cache-control"]).toContain("no-store");
  });

  it("Apple: the same", async () => {
    const state = await begin("apple", PLACE);
    const reply = await later(16 * 60_000, () => apple({ id_token: "x", state }));
    expect(arrival(reply)).toEqual({ page: "/sign-in", problem: "expired", returnTo: PLACE });
  });
});

describe("a state we didn't sign", () => {
  it("never gives a place back, old or new", async () => {
    const state = tamper(await begin("google", PLACE), "/project/somewhere-else");
    for (const reply of [
      await google({ code: "x", state }),
      await later(16 * 60_000, () => google({ code: "x", state })),
      await google({ code: "x", state: "junk" }),
      await google({ code: "x" }),
      await google({ error: "access_denied", state }),
      await apple({ id_token: "x", state }),
      await apple({ error: "user_cancelled_authorize", state }),
    ]) {
      expect(arrival(reply).page).toBe("/sign-in");
      expect(arrival(reply).returnTo).toBeNull();
      expect(reply.location).not.toContain("somewhere-else");
    }
    expect(arrival(await google({ code: "x", state })).problem).toBe("trouble");
  });

  it("reads no place from the callback's own address either", async () => {
    const reply = await google({ code: "x", state: "junk", returnTo: "/project/somewhere-else" });
    expect(arrival(reply)).toEqual({ page: "/sign-in", problem: "trouble", returnTo: null });
  });
});

describe("Cancel", () => {
  it("at Google brings back the choices, with the place kept", async () => {
    const state = await begin("google", PLACE);
    const reply = await google({ error: "access_denied", state });
    expect(reply.status).toBe(302);
    expect(arrival(reply)).toEqual({ page: "/sign-in", problem: "cancelled", returnTo: PLACE });
  });

  it("is still a cancel after a long think", async () => {
    const state = await begin("google", PLACE);
    const reply = await later(20 * 60_000, () => google({ error: "access_denied", state }));
    expect(arrival(reply)).toEqual({ page: "/sign-in", problem: "cancelled", returnTo: PLACE });
  });

  it("at Apple, which posts it", async () => {
    const state = await begin("apple", PLACE);
    const reply = await apple({ error: "user_cancelled_authorize", state });
    // The browser follows with a GET.
    expect(reply.status).toBe(303);
    expect(arrival(reply)).toEqual({ page: "/sign-in", problem: "cancelled", returnTo: PLACE });
  });
});

describe("anything else that stops it", () => {
  it("another answer from Google is the general sentence", async () => {
    const state = await begin("google", PLACE);
    expect(arrival(await google({ error: "server_error", state }))).toEqual({ page: "/sign-in", problem: "trouble", returnTo: PLACE });
  });

  it.each([
    ["a refused code", { status: 400, body: { error: "invalid_grant" } }],
    ["a refused client", { status: 401, body: { error: "invalid_client" } }],
    ["no answer in time", "timeout" as const],
  ])("%s keeps the place, and says nothing of the cause in the address", async (_name, answer) => {
    const state = await begin("google", PLACE);
    googleAnswers(answer);
    const reply = await google({ code: "x", state });
    expect(arrival(reply)).toEqual({ page: "/sign-in", problem: "trouble", returnTo: PLACE });
    expect(reply.location).not.toMatch(/reason|google|timeout/i);
  });

  it("an Apple answer that doesn't check out keeps the place", async () => {
    const state = await begin("apple", PLACE);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(arrival(await apple({ id_token: "not-a-jwt", state }))).toEqual({ page: "/sign-in", problem: "trouble", returnTo: PLACE });
  });

  it("a callback opened with nothing in it: a page for a person, 400 for a script", async () => {
    expect(arrival(await google({}))).toEqual({ page: "/sign-in", problem: "trouble", returnTo: null });
    expect(arrival(await apple({ hello: "x" }))).toEqual({ page: "/sign-in", problem: "trouble", returnTo: null });
    for (const reply of [await google({}, { Accept: "*/*" }), await apple({ hello: "x" }, { Accept: "application/json" })]) {
      expect(reply.status).toBe(400);
      expect(JSON.parse(reply.body)).toHaveProperty("error");
    }
  });
});

describe("then trying again", () => {
  it("reaches the place kept", async () => {
    const old = await begin("google", PLACE);
    const { returnTo } = arrival(await later(16 * 60_000, () => google({ code: "x", state: old })));
    const state = await begin("google", returnTo!);
    googleAnswers({ status: 200, body: { access_token: "a", id_token: "b" } });
    const reply = await google({ code: "y", state });
    expect(reply.status).toBe(302);
    expect(reply.location).toBe(PLACE);
    expect(String(reply.headers["set-cookie"])).toContain("app_session_id=");
  });

  it("from /sign-in itself keeps the page underneath, never /sign-in", async () => {
    const state = await begin("google", `/sign-in?returnTo=${encodeURIComponent(PLACE)}`);
    expect(arrival(await google({ error: "access_denied", state })).returnTo).toBe(PLACE);
  });
});

describe("a sign-in that began on /sign-in", () => {
  const signIn = async (returnTo: string) => {
    const state = await begin("google", returnTo);
    googleAnswers({ status: 200, body: { access_token: "a", id_token: "b" } });
    const reply = await google({ code: "y", state });
    expect(String(reply.headers["set-cookie"])).toContain("app_session_id=");
    return reply.location;
  };

  it("with nowhere to go opens the profile, by Google or by email", async () => {
    expect(await signIn("/sign-in")).toBe("/profile");
    vi.mocked(db.findAndConsumeEmailToken).mockResolvedValue({ email: "ana@example.test", returnTo: "/sign-in" } as any);
    expect((await call("/api/auth/email/verify?token=good")).location).toBe("/profile");
  });

  it("goes straight to the page under it", async () => {
    expect(await signIn(`/sign-in?returnTo=${encodeURIComponent(PLACE)}`)).toBe(PLACE);
  });

  it("anywhere else is as it was: the home page when no place came with it", async () => {
    const state = await begin("google");
    googleAnswers({ status: 200, body: { access_token: "a", id_token: "b" } });
    expect((await google({ code: "y", state })).location).toBe("/");
  });

  it("and didn't finish, claims no place for them", async () => {
    const state = await begin("google", "/sign-in");
    expect(arrival(await google({ error: "access_denied", state }))).toEqual({ page: "/sign-in", problem: "cancelled", returnTo: null });
    store.rows = [{ returnTo: "/sign-in" }];
    expect(arrival(await call("/api/auth/email/verify?token=spent-link"))).toEqual({ page: "/sign-in", problem: "link", returnTo: null });
  });
});

describe("a sign-in that began on the church's site", () => {
  const LEDGER = "/church/donate/reconciliation";
  const AT_CHURCH = "https://core.regencivics.earth/donate/reconciliation";

  it("comes back to the church's host by Google", async () => {
    const state = await begin("google", LEDGER);
    googleAnswers({ status: 200, body: { access_token: "a", id_token: "b" } });
    const reply = await google({ code: "y", state });
    expect(reply.location).toBe(AT_CHURCH);
    expect(String(reply.headers["set-cookie"])).toContain("app_session_id=");
  });

  it("and by an emailed link", async () => {
    vi.mocked(db.findAndConsumeEmailToken).mockResolvedValue({ email: "ana@example.test", returnTo: LEDGER } as any);
    expect((await call("/api/auth/email/verify?token=good")).location).toBe(AT_CHURCH);
  });

  it("keeps the place through a cancel and a second try", async () => {
    const { page, returnTo } = arrival(await google({ error: "access_denied", state: await begin("google", LEDGER) }));
    expect([page, returnTo]).toEqual(["/sign-in", LEDGER]);
    const state = await begin("google", returnTo!);
    googleAnswers({ status: 200, body: { access_token: "a", id_token: "b" } });
    expect((await google({ code: "y", state })).location).toBe(AT_CHURCH);
  });

  it("takes no host from the request", async () => {
    const headers = { ...BROWSER, Host: "core.evil.example", "X-Forwarded-Host": "core.evil.example" };
    for (const [asked, landed] of [[LEDGER, AT_CHURCH], ["//evil.example", "/"], ["https://core.regencivics.earth.evil.example/", "/"]]) {
      const state = await begin("google", asked);
      googleAnswers({ status: 200, body: { access_token: "a", id_token: "b" } });
      expect((await google({ code: "y", state }, headers)).location).toBe(landed);
    }
  });
});

describe("an email link that no longer opens", () => {
  it("used or run out: says so and keeps the place it was sent for", async () => {
    store.rows = [{ returnTo: PLACE }];
    const reply = await call("/api/auth/email/verify?token=spent-link", { headers: BROWSER });
    expect(reply.status).toBe(302);
    expect(arrival(reply)).toEqual({ page: "/sign-in", problem: "link", returnTo: PLACE });
    expect(reply.location).not.toContain("spent-link");
  });

  it("checks the stored place again on the way out", async () => {
    store.rows = [{ returnTo: "//evil.example" }];
    expect(arrival(await call("/api/auth/email/verify?token=spent-link"))).toEqual({ page: "/sign-in", problem: "link", returnTo: null });
  });

  it("replaced by a newer one, cut short, or never ours: the same words, no place", async () => {
    for (const path of ["/api/auth/email/verify?token=unknown", "/api/auth/email/verify", "/api/auth/email/verify?token="]) {
      expect(arrival(await call(path, { headers: BROWSER }))).toEqual({ page: "/sign-in", problem: "link", returnTo: null });
    }
  });

  it("says so even when the place can't be looked up", async () => {
    vi.mocked(db.getDb).mockRejectedValueOnce(new Error("down"));
    expect(arrival(await call("/api/auth/email/verify?token=spent-link"))).toEqual({ page: "/sign-in", problem: "link", returnTo: null });
  });

  it("trouble on our side after the link opened keeps the place", async () => {
    vi.mocked(db.findAndConsumeEmailToken).mockResolvedValue({ email: "ana@example.test", returnTo: PLACE } as any);
    vi.mocked(db.upsertUser).mockRejectedValueOnce(new Error("down"));
    expect(arrival(await call("/api/auth/email/verify?token=good"))).toEqual({ page: "/sign-in", problem: "trouble", returnTo: PLACE });
  });
});

describe("too many tries at once", () => {
  async function spend(path: string, from: string) {
    for (let i = 0; i < 10; i++) await call(path, { headers: { ...BROWSER, "X-Forwarded-For": from } });
  }
  const start = `/api/oauth/google?returnTo=${encodeURIComponent(PLACE)}`;

  it("a person gets the sign-in page, with their place", async () => {
    const from = nextIp();
    await spend(start, from);
    const reply = await call(start, { headers: { ...BROWSER, "X-Forwarded-For": from } });
    expect(reply.status).toBe(302);
    expect(arrival(reply)).toEqual({ page: "/sign-in", problem: "busy", returnTo: PLACE });
  });

  it("an older browser, which only says it wants a page, does too", async () => {
    const from = nextIp();
    await spend(start, from);
    expect(arrival(await call(start, { headers: { Accept: "text/html", "X-Forwarded-For": from } })).problem).toBe("busy");
  });

  it("a script gets 429, JSON, and how long to wait", async () => {
    const from = nextIp();
    await spend(start, from);
    for (const headers of [{ Accept: "*/*" }, { "Sec-Fetch-Mode": "cors", Accept: "text/html" }, {}] as Record<string, string>[]) {
      const reply = await call(start, { headers: { ...headers, "X-Forwarded-For": from } });
      expect(reply.status).toBe(429);
      expect(JSON.parse(reply.body)).toEqual({ error: "Too many requests, please try again later" });
      const wait = Number(reply.headers["retry-after"]);
      expect(wait).toBeGreaterThan(0);
      expect(wait).toBeLessThanOrEqual(60);
    }
  });

  it("a minute later the same person gets through, so the wait we name is true", async () => {
    const from = nextIp();
    await spend(start, from);
    const reply = await later(60_000, () => call(start, { headers: { ...BROWSER, "X-Forwarded-For": from } }));
    expect(reply.location).toContain("https://accounts.google.com/");
  });

  it("on the way back from Google, keeps the signed place and no other", async () => {
    const from = nextIp();
    const state = await begin("google", PLACE);
    const back = (s: string) => `/api/oauth/google/callback?${new URLSearchParams({ code: "x", state: s, returnTo: "/project/somewhere-else" })}`;
    await spend(back("junk"), from);
    const headers = { ...BROWSER, "X-Forwarded-For": from };
    expect(arrival(await call(back(state), { headers }))).toEqual({ page: "/sign-in", problem: "busy", returnTo: PLACE });
    expect(arrival(await call(back(tamper(state, "/project/somewhere-else")), { headers })).returnTo).toBeNull();
  });

  it("linking GitHub goes back to the profile, where that began", async () => {
    const from = nextIp();
    await spend("/api/oauth/github/link", from);
    const reply = await call("/api/oauth/github/link", { headers: { ...BROWSER, "X-Forwarded-For": from } });
    expect(reply.location).toBe("/profile?tab=tasks&github=busy");
  });
});

describe("linking GitHub", () => {
  const back = (params: Record<string, string>, headers: Record<string, string> = {}) =>
    call(`/api/oauth/github/callback?${new URLSearchParams(params)}`, { headers: { ...BROWSER, "X-Forwarded-For": nextIp(), ...headers } });
  const PEOPLE: Record<string, { id: number; openId: string }> = { ana: { id: 7, openId: "ana" }, ben: { id: 8, openId: "ben" } };
  /** The cookie a browser really sends. The test before this one invented a req.cookies that no server has, and linking never worked. */
  const signedInAs = async (who: "ana" | "ben") => ({ Cookie: `other=1; ${COOKIE_NAME}=${await sdk.createSessionToken(who, { name: who })}` });
  /** Sets out from the profile, and keeps the state GitHub hands back. */
  const setOut = async (cookie: Record<string, string>) => {
    const reply = await call("/api/oauth/github/link", { headers: { ...BROWSER, "X-Forwarded-For": nextIp(), ...cookie } });
    return new URL(reply.location!, "https://hub.test").searchParams.get("state");
  };
  const githubAnswers = () => vi.stubGlobal("fetch", vi.fn(async (input: any) => {
    const url = String(input);
    const body = url.includes("/login/oauth/access_token") ? { access_token: "t" } : url === "https://api.github.com/user" ? { id: 4242, login: "ana-hub" } : null;
    if (!body) throw new Error(`unexpected fetch ${url}`);
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  let clientId: string;
  beforeEach(() => {
    clientId = ENV.githubClientId;
    ENV.githubClientId = "a-client";
    vi.mocked(db.getUserByOpenId).mockImplementation(async (openId) => PEOPLE[openId] as never);
    vi.mocked(db.linkGithubToProfile).mockReset().mockResolvedValue("linked");
  });
  afterEach(() => {
    ENV.githubClientId = clientId;
    vi.mocked(db.getUserByOpenId).mockReset().mockResolvedValue(undefined);
  });

  it("links the person who set out, with the cookie their browser sends", async () => {
    const ana = await signedInAs("ana");
    const state = await setOut(ana);
    githubAnswers();
    const reply = await back({ code: "x", state: state! }, ana);
    expect(reply.location).toBe("/profile?tab=tasks&github=linked");
    expect(db.linkGithubToProfile).toHaveBeenCalledWith(7, expect.objectContaining({ githubId: 4242, githubHandle: "ana-hub" }));
  });

  it("links nobody when someone else comes back", async () => {
    const state = await setOut(await signedInAs("ana"));
    githubAnswers();
    const reply = await back({ code: "x", state: state! }, await signedInAs("ben"));
    expect(reply.location).toBe("/profile?tab=tasks&github=other_account");
    expect(db.linkGithubToProfile).not.toHaveBeenCalled();
  });

  it("asks for a sign-in before it sends anyone to GitHub", async () => {
    const reply = await call("/api/oauth/github/link", { headers: { ...BROWSER, "X-Forwarded-For": nextIp() } });
    expect(reply.location).toBe("/profile?tab=tasks&github=auth_required");
  });

  it.each(["already_linked", "no_profile"] as const)("passes on that it could not write (%s)", async (outcome) => {
    const ana = await signedInAs("ana");
    const state = await setOut(ana);
    githubAnswers();
    vi.mocked(db.linkGithubToProfile).mockResolvedValue(outcome);
    expect((await back({ code: "x", state: state! }, ana)).location).toBe(`/profile?tab=tasks&github=${outcome}`);
  });

  it("says how it went in a parameter the app leaves in the address", async () => {
    const state = await begin("google");
    const answers = [await back({}), await back({ code: "x", state: "junk" }), await back({ code: "x", state })];
    expect(answers.map((reply) => reply.location)).toEqual([
      "/profile?tab=tasks&github=no_code",
      "/profile?tab=tasks&github=bad_state",
      "/profile?tab=tasks&github=auth_required",
    ]);
    // Every answer is written by githubLinkPath, so none can go back to error=.
    const oauth = readFileSync(new URL("./_core/oauth.ts", import.meta.url), "utf8");
    expect(oauth).not.toMatch(/error=github_|&reason=/);
  });

  it("keeps the cause in the log and out of the address", async () => {
    const ana = await signedInAs("ana");
    const state = await setOut(ana);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("status=401 body=secret detail"); }));
    const reply = await back({ code: "x", state: state! }, ana);
    expect(reply.location).toBe("/profile?tab=tasks&github=failed");
    expect(vi.mocked(console.error).mock.calls.flat().map(String).join(" ")).toContain("secret detail");
  });
});

describe("United Planet", () => {
  const UP_PLACE = "/up/passport?for=0123456789abcdef01234567";

  it("keeps its own place through a sign-in that stops at Google", async () => {
    const state = await begin("google", UP_PLACE);
    expect(arrival(await google({ error: "access_denied", state })).returnTo).toBe(UP_PLACE);
  });

  it("sends people to the hub's sign-in page from its own address, which has none", async () => {
    const from = nextIp();
    const path = `/api/oauth/google?returnTo=${encodeURIComponent(UP_PLACE)}`;
    const headers = { ...BROWSER, "X-Forwarded-For": from, "X-Forwarded-Host": "up.regencivics.earth" };
    for (let i = 0; i < 10; i++) await call(path, { headers });
    expect(arrival(await call(path, { headers }))).toEqual({ page: `${ENV.appUrl}/sign-in`, problem: "busy", returnTo: UP_PLACE });
    // Any other name in the Host header never becomes part of the address.
    expect((await call(path, { headers: { ...headers, "X-Forwarded-Host": "evil.example" } })).location).toMatch(/^\/sign-in\?/);
  });
});

describe("the site's own wiring", () => {
  it("gives /api/oauth the sign-in page for people, and the wait the page names", () => {
    const index = readFileSync(new URL("./_core/index.ts", import.meta.url), "utf8");
    expect(index).toMatch(/app\.use\('\/api\/oauth', rateLimitMiddleware\(SIGN_IN_TRIES_WINDOW_MS, SIGN_IN_STARTS_PER_CONNECTION, signInBusyPage\)\);/);
  });

  it("lets a hall of people on one Wi-Fi sign in together", async () => {
    const index = readFileSync(new URL("./_core/index.ts", import.meta.url), "utf8");
    expect(index).toMatch(/app\.use\('\/api\/auth\/email\/request', rateLimitMiddleware\(SIGN_IN_TRIES_WINDOW_MS, EMAIL_LINKS_PER_CONNECTION\)\);/);
    // Rye's numbers for Davos, 2026-12-23: per ten minutes and connection.
    expect([SIGN_IN_TRIES_WINDOW_MS, EMAIL_LINKS_PER_CONNECTION, SIGN_IN_STARTS_PER_CONNECTION]).toEqual([600_000, 100, 200]);
  });

  it("sends nobody to the home page with an unread error", () => {
    const oauth = readFileSync(new URL("./_core/oauth.ts", import.meta.url), "utf8");
    expect(oauth).not.toMatch(/redirect\([`"']\/\?error=/);
  });
});
