/**
 * How linking GitHub went, on its way back to the profile: the server sends a
 * short code, this map holds the words, and nothing in the address is shown.
 */
import { describe, expect, it } from "vitest";
import { GITHUB_LINK_CODES, githubLinkPath, readGithubLink } from "./githubLink";

describe("linking GitHub", () => {
  it.each(GITHUB_LINK_CODES)("%s goes there and comes back, in a parameter App.tsx leaves alone", (code) => {
    const path = githubLinkPath(code);
    expect(path).toBe(`/profile?tab=tasks&github=${code}`);
    expect(path).not.toMatch(/error=|auth_failed=/);
    const read = readGithubLink(path.slice(path.indexOf("?")))!;
    expect(read.text.length).toBeGreaterThan(10);
    expect(read.text).not.toMatch(/[\u2013\u2014]|\b(error|fail(ed|ure)?|invalid|state|OAuth|token)\b/i);
  });

  it.each(GITHUB_LINK_CODES)("%s doesn't ask for another try, because one can't help yet", (code) => {
    expect(readGithubLink(`?github=${code}`)!.text).not.toMatch(/\b(again|retry|wait|soon|ready)\b/i);
  });

  it("is good news only when it worked, and no trouble when they stopped it themselves", () => {
    const mood = (code: string) => readGithubLink(`?github=${code}`)!.mood;
    expect(GITHUB_LINK_CODES.filter((code) => mood(code) === "linked")).toEqual(["linked"]);
    expect(GITHUB_LINK_CODES.filter((code) => mood(code) === "stopped")).toEqual(["no_code"]);
  });

  it("still reads the addresses it used to come back to", () => {
    for (const code of GITHUB_LINK_CODES.filter((c) => c !== "linked")) {
      expect(readGithubLink(`?tab=tasks&error=github_${code}`), code).toEqual(readGithubLink(`?github=${code}`));
    }
  });

  it("never shows words from the address", () => {
    const failed = readGithubLink("?github=failed");
    for (const search of [
      "?github=Call+555+0100",
      "?github=constructor",
      "?github=failed&reason=Call+555+0100",
      "?error=github_failed&reason=Call+555+0100",
      "?error=github_nope",
    ]) expect(readGithubLink(search), search).toEqual(failed);
  });

  it("says nothing when GitHub isn't mentioned", () => {
    for (const search of ["", "?tab=tasks", "?github=", "?error=auth_failed", "?error=linked"]) {
      expect(readGithubLink(search), search).toBeNull();
    }
  });
});
