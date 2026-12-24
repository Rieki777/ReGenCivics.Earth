/**
 * Reads the source for ways a page could ask an outside company for something
 * without anybody pressing anything.
 *
 * On 24 Dec 2026 /blog had a bare YouTube <iframe>, /land and /play loaded
 * YouTube's script for a film's length, and /quest fetched a location service,
 * and every test passed. The design audit listens for this in a real browser
 * (harness/outside-hosts.mjs), but it is not run for every change. This is.
 *
 * If your new frame or request belongs here, add it with the reason, and make
 * sure it waits for a press unless the page is there for that one thing.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "client", "src");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
  .map((f) => ({ name: relative(SRC, join(SRC, f)).replace(/\\/g, "/"), code: readFileSync(join(SRC, f), "utf8") }));

/** Files the pattern is found in, apart from those with a reason to have it. */
const foundIn = (pattern: RegExp, expected: Record<string, string>) =>
  files.filter(({ name, code }) => pattern.test(code) && !(name in expected)).map(({ name }) => name);

describe("outside companies wait for a press", () => {
  it("finds the source", () => expect(files.length).toBeGreaterThan(300));

  it("frames with an address of their own", () => {
    expect(
      foundIn(/<iframe\b[^>]*?\ssrc=/, {
        "components/PlayerFrame.tsx": "players, put there by a press",
        "components/session-board/stages.tsx": "the map of Amora's circles, on our own address",
        "components/admin/AdminSimpleTabs.tsx": "our own /embed pages, shown to admins",
        "components/ShareButtons.tsx": "the words of an embed code to copy",
        "pages/core/ZeffyDonate.tsx": "the giving form, which is what that page is for",
        "utils/sanitize.ts": "takes frames out of what people write",
      }),
    ).toEqual([]);
  });

  it("YouTube's player and its script", () => {
    expect(
      foundIn(/youtube(-nocookie)?\.com\/embed\/(\$\{|[\w-]{11})|youtube\.com\/iframe_api/, {
        "lib/youtubePlayer.ts": "the players the page talks to, after a press",
        "data/blogPosts.ts": "where a post says which film it is about",
      }),
    ).toEqual([]);
    // Every player's address is made in one place, from the host that sets no cookies.
    expect(files.find((f) => f.name === "lib/youtube.ts")?.code).toContain('"https://www.youtube-nocookie.com"');
  });

  it("requests straight to somebody else's address", () => {
    expect(
      foundIn(/\b(fetch|sendBeacon|EventSource|WebSocket)\(\s*["'`](https?|wss?):\/\/(?!([\w-]+\.)*regencivics\.earth)/, {
        "components/BioregionMultiSelect.tsx": "OpenStreetMap, for somebody who presses to share where they are",
        "components/QuestBadges.tsx": "a commented-out example",
      }),
    ).toEqual([]);
  });
});
