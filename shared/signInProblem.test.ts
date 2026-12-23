/**
 * What /sign-in says when a sign-in didn't work: the server sends a short
 * code, this map holds the words, and nothing in the address is ever shown.
 */
import { describe, expect, it } from "vitest";
import {
  SIGN_IN_LASTS_MINUTES,
  SIGN_IN_PROBLEM_CODES,
  SIGN_IN_PROBLEM_PARAM,
  SIGN_IN_TRIES_WINDOW_MS,
  emailLinkRefusal,
  placeAfterSignIn,
  readSignInProblem,
  signInProblemPath,
  type SignInProblemCode,
} from "./signInProblem";
import { TOO_MANY_REQUESTS } from "./const";

const textFor = (code: string) => readSignInProblem(`?${SIGN_IN_PROBLEM_PARAM}=${encodeURIComponent(code)}`)?.text;

describe("reading the code from the address", () => {
  it("gives every known code its own sentence", () => {
    const texts = SIGN_IN_PROBLEM_CODES.map((code) => textFor(code));
    expect(texts.every((t) => typeof t === "string" && t.length > 20)).toBe(true);
    expect(new Set(texts).size).toBe(SIGN_IN_PROBLEM_CODES.length);
  });

  it("says nothing when there is no code", () => {
    expect(readSignInProblem("")).toBeNull();
    expect(readSignInProblem("?returnTo=%2Fprofile")).toBeNull();
    expect(readSignInProblem(`?${SIGN_IN_PROBLEM_PARAM}=`)).toBeNull();
  });

  it.each([
    "nope",
    "EXPIRED",
    "expired ",
    "<img src=x onerror=alert(1)>",
    "Call +1 555 0100 to unlock your account",
    // Names every object answers to are not codes.
    "constructor",
    "toString",
    "__proto__",
    "hasOwnProperty",
  ])("shows the general sentence for %s, and never the words themselves", (raw) => {
    const problem = readSignInProblem(`?${SIGN_IN_PROBLEM_PARAM}=${encodeURIComponent(raw)}`);
    expect(problem).toEqual(readSignInProblem(`?${SIGN_IN_PROBLEM_PARAM}=trouble`));
    expect(JSON.stringify(problem)).not.toContain(raw);
  });

  it("treats stopping on purpose as a choice, and only that", () => {
    const calm = SIGN_IN_PROBLEM_CODES.filter((code) => readSignInProblem(`?${SIGN_IN_PROBLEM_PARAM}=${code}`)!.calm);
    expect(calm).toEqual(["cancelled"]);
  });
});

describe("the words", () => {
  it.each(SIGN_IN_PROBLEM_CODES)("%s: plain, short and without blame", (code) => {
    const text = textFor(code)!;
    expect(text).not.toMatch(/[\u2013\u2014]/);
    expect(text).not.toMatch(/\b(error|fail(ed|ure)?|invalid|wrong with you|denied|unauthori[sz]ed|token|OAuth|session|state)\b/i);
    expect(text.length).toBeLessThanOrEqual(170);
  });

  it("names the times that are really enforced", () => {
    expect(SIGN_IN_LASTS_MINUTES).toBe(15);
    expect(textFor("expired")).toContain("15 minutes");
    expect(textFor("link")).toContain("15 minutes");
    expect(SIGN_IN_TRIES_WINDOW_MS).toBe(600_000);
    expect(textFor("busy")).toMatch(/in a few minutes/i);
    expect(textFor("busy")).toMatch(/email/i);
  });
});

describe("the address a person is sent to", () => {
  const dest = (path: string) => new URL(path, "https://x.test").searchParams.get("returnTo");

  it("carries the code and the place they were going", () => {
    expect(signInProblemPath("expired", "/project/hill-farm?campaign=3#needs")).toBe(
      `/sign-in?problem=expired&returnTo=${encodeURIComponent("/project/hill-farm?campaign=3#needs")}`,
    );
  });

  it("leaves the place out when there is none", () => {
    expect(signInProblemPath("cancelled", null)).toBe("/sign-in?problem=cancelled");
  });

  it("runs the place through normalizeReturnTo", () => {
    for (const bad of ["//evil.example", "https://evil.example", "/api/auth/email/verify?token=x", "/\\evil.example"]) {
      expect(signInProblemPath("trouble", bad)).toBe("/sign-in?problem=trouble");
    }
    expect(dest(signInProblemPath("trouble", "/blog/my-post?preview=secret#top"))).toBe("/blog/my-post#top");
  });

  it("keeps the real place when the sign-in began on /sign-in itself", () => {
    const from = (returnTo: string) => `/sign-in?returnTo=${encodeURIComponent(returnTo)}`;
    expect(dest(signInProblemPath("expired", from("/project/hill-farm")))).toBe("/project/hill-farm");
    expect(dest(signInProblemPath("expired", from(from("/project/hill-farm"))))).toBe("/project/hill-farm");
    // Nothing underneath: no destination, never /sign-in pointing at itself.
    expect(signInProblemPath("expired", "/sign-in")).toBe("/sign-in?problem=expired");
    expect(signInProblemPath("expired", "/Sign-In/?problem=busy")).toBe("/sign-in?problem=expired");
    expect(signInProblemPath("expired", from("//evil.example"))).toBe("/sign-in?problem=expired");
    // A page that only starts the same way is a real page.
    expect(dest(signInProblemPath("expired", "/sign-in-help"))).toBe("/sign-in-help");
  });

  it("uses no parameter App.tsx takes out of the address", () => {
    for (const code of SIGN_IN_PROBLEM_CODES as readonly SignInProblemCode[]) {
      const path = signInProblemPath(code, "/profile");
      expect(path).not.toMatch(/[?&](error|auth_failed)=/);
      expect(path).not.toMatch(/error=|auth_failed=/);
    }
  });
});

describe("the page after signing in", () => {
  const from = (page: string, returnTo: string) => `${page}?returnTo=${encodeURIComponent(returnTo)}`;

  it("is the place asked for, or null when there is none", () => {
    expect(placeAfterSignIn("/project/hill-farm?campaign=3#needs")).toBe("/project/hill-farm?campaign=3#needs");
    expect(placeAfterSignIn("/profile")).toBe("/profile");
    for (const none of [null, "", "//evil.example", "https://evil.example", "/api/auth/email/verify?token=x"]) {
      expect(placeAfterSignIn(none), String(none)).toBeNull();
    }
  });

  it.each(["/sign-in", "/Sign-In", "/SIGN-IN/"])("%s is never a place, and the page under it is", (page) => {
    expect(placeAfterSignIn(page)).toBeNull();
    expect(placeAfterSignIn(from(page, "/project/hill-farm"))).toBe("/project/hill-farm");
  });

  it("keeps a page whose name only starts the same way", () => {
    expect(placeAfterSignIn("/sign-in-help")).toBe("/sign-in-help");
  });
});

describe("when the emailed link can't be sent", () => {
  const busy = (retryAfter: string | null, google = true) =>
    emailLinkRefusal({ status: 429, retryAfter, error: TOO_MANY_REQUESTS }, google)!;

  it.each([
    ["1", "about 10 seconds"],
    ["34", "about 40 seconds"],
    ["50", "about 50 seconds"],
    ["51", "a minute"],
    ["60", "a minute"],
    ["61", "about 2 minutes"],
    ["600", "about 10 minutes"],
  ])("says how long to wait: %s seconds is %s", (retryAfter, words) => {
    expect(busy(retryAfter)).toContain(`Please wait ${words} and try again`);
  });

  it.each([null, "", "soon", "0", "-5"])("doesn't make up a wait it wasn't given: %s", (retryAfter) => {
    expect(busy(retryAfter)).toContain("Please wait a few minutes and try again");
  });

  it("offers Google, except where Google can't be used", () => {
    expect(busy("60")).toMatch(/or use Google now\.$/);
    expect(busy("60", false)).toMatch(/try again\.$/);
    expect(busy("60", false)).not.toContain("Google");
  });

  it("is plain, and never the bare sentence scripts get", () => {
    expect(busy("60")).not.toContain(TOO_MANY_REQUESTS);
    expect(busy("60")).not.toMatch(/[\u2013\u2014]|\b(error|fail(ed|ure)?|invalid|requests?|limit)\b/i);
    // An answer with no words of its own gets the same help.
    expect(emailLinkRefusal({ status: 429, retryAfter: "60", error: undefined }, true)).toBe(busy("60"));
  });

  it("leaves a sentence written for the person as it is", () => {
    const inbox = "We've sent 3 sign-in links to this email in the last 15 minutes. Try again in about 7 minutes.";
    expect(emailLinkRefusal({ status: 429, retryAfter: "420", error: inbox }, true)).toBe(inbox);
    expect(emailLinkRefusal({ status: 500, retryAfter: null, error: "Failed to send login email" }, true)).toBe("Failed to send login email");
  });

  it("has nothing to say about an answer it can't read", () => {
    expect(emailLinkRefusal({ status: 500, retryAfter: null, error: undefined }, true)).toBeNull();
    expect(emailLinkRefusal({ status: 500, retryAfter: null, error: { a: 1 } }, true)).toBeNull();
  });
});
