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

/** An address on somebody else's site, opening quote included. */
const OUTSIDE = /["'`](?:https?|wss?):\/\/(?!(?:[\w-]+\.)*regencivics\.earth)/.source;
/** What makes a browser go and ask for it. */
const ASKS = /(?:\b(?:fetch|sendBeacon|EventSource|WebSocket|Worker|importScripts|import)\(|\.src\s*=|\bsrc=\{?)\s*/.source;

/** A frame, unless all it shows is a page of ours that comes with it (srcDoc), like the preview of a letter. */
const isFrame = (code: string) =>
  /createElement\(\s*["']iframe/.test(code) ||
  (code.match(/<iframe\b[\s\S]*?(?:\/>|<\/iframe>|$)/g) ?? []).some((tag) => !/\ssrcDoc=/.test(tag) || /\ssrc=/.test(tag));

const isYouTube = (code: string) =>
  /youtube(-nocookie)?\.com\/embed\/(\$\{|[\w-]{11}|["'`]\s*\+)|youtube\.com\/iframe_api/.test(code);

const isRequest = (code: string) => {
  if (new RegExp(ASKS + OUTSIDE).test(code)) return true;
  // The same, with the address in a constant first.
  const kept = [...code.matchAll(new RegExp(`(?:const|let|var)\\s+([\\w$]+)[^=\\n]*=\\s*${OUTSIDE}`, "g"))].map((m) => m[1]!);
  return kept.some((name) => new RegExp(`${ASKS}(?:\`\\$\\{)?${name.replace(/\$/g, "\\$")}\\b`).test(code));
};

/** Files it is found in, apart from those with a reason to have it. */
const foundIn = (found: (code: string) => boolean, expected: Record<string, string>) =>
  files.filter(({ name, code }) => !(name in expected) && found(code)).map(({ name }) => name);

describe("outside companies wait for a press", () => {
  it("finds the source", () => expect(files.length).toBeGreaterThan(300));

  it("frames", () => {
    expect(
      foundIn(isFrame, {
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
      foundIn(isYouTube, {
        "lib/youtubePlayer.ts": "the players the page talks to, after a press",
        "data/blogPosts.ts": "where a post says which film it is about",
      }),
    ).toEqual([]);
    // Every player's address is made in one place, from the host that sets no cookies.
    expect(files.find((f) => f.name === "lib/youtube.ts")?.code).toContain('"https://www.youtube-nocookie.com"');
  });

  it("requests straight to somebody else's address", () => {
    expect(
      foundIn(isRequest, {
        "lib/youtubePlayer.ts": "YouTube's script, after a press",
        "components/GoogleTranslate.tsx": "the translator, once somebody opens the language menu",
        "components/Map.tsx": "Google's map, in the part of the land application people open to use it",
        "components/BioregionMultiSelect.tsx": "OpenStreetMap, for somebody who presses to share where they are",
        "components/QuestBadges.tsx": "a commented-out example",
      }),
    ).toEqual([]);
  });

  it("each pattern finds what it is for, and leaves a plain link alone", () => {
    expect(isFrame('<iframe onLoad={() => setLoaded(true)} src="https://player.example/1" />')).toBe(true);
    expect(isFrame("<iframe ref={(el) => el && (el.src = player)}></iframe>")).toBe(true);
    expect(isFrame('document.createElement("iframe")')).toBe(true);
    expect(isFrame('<iframe onLoad={() => fit()} srcDoc={letter} title="The letter" />')).toBe(false);
    expect(isYouTube('"https://www.youtube.com/embed/" + id')).toBe(true);
    expect(isYouTube("`https://www.youtube.com/embed/${id}`")).toBe(true);
    expect(isYouTube('href="https://www.youtube.com/watch?v=slsblbvYHUk"')).toBe(false);
    for (const bad of [
      'fetch("https://where.example/json")',
      'const LOOKUP = "https://where.example/json";\nfetch(LOOKUP)',
      "const API: string = 'https://where.example';\nnew EventSource(`${API}/live`)",
      'tag.src = "https://player.example/api.js"',
      'const SCRIPT = "https://player.example/api.js";\ntag.src = SCRIPT',
      '<img alt="" src="https://pictures.example/1.png" />',
      'await import("https://code.example/lib.mjs")',
    ]) {
      expect(isRequest(bad), bad).toBe(true);
    }
    for (const good of [
      'const CALL_URL = "https://calendly.example/us";\n<a href={CALL_URL}>Talk with us</a>',
      'fetch("/api/quests")',
      'image.src = "https://assets.regencivics.earth/a.webp"',
      '{ "@context": "https://schema.org", "@type": "Event" }',
    ]) {
      expect(isRequest(good), good).toBe(false);
    }
  });
});
