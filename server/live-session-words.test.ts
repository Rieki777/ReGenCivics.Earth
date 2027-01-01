/**
 * Words that cannot read the pause switch: the page code (client/index.html)
 * and the blog posts (client/src/data/blogPosts.ts), which are fixed when the
 * site is built.
 *
 * A live series can be paused on Admin > Events at any moment, with no deploy
 * (shared/livePause.ts). So a fixed sentence about live sessions has to be true
 * whether a series runs or is paused: it says what the reader finds if a
 * session has a date, and it never promises that one does. Pages that can read
 * the switch do (server/embed.test.ts, client/src/pages/Schedule.test.tsx).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { blogPosts } from "@/data/blogPosts";

const html = readFileSync(path.resolve(__dirname, "../client/index.html"), "utf8");

/** A sentence about live sessions, one that gives them a rhythm, or one that sends the reader to them. */
const ABOUT_SESSIONS =
  /\b(?:open|live|community|weekly|season)(?:\s+(?:two|2|access|online))?\s+(?:sessions?|calls?|gatherings?|episodes?)\b|\b(?:sessions?|calls?|gatherings?)\b[^.]*\bevery\b|\/(?:season-)?schedule\b|\bschedule page\b|\bfollow\b[^.]*\blive\b/i;
/**
 * It leaves open whether there is one, in a form the site uses: "if one has a
 * date", "any that have a date", "when there are any", or where the season
 * stands. A lone "if", "when" or "any" is not enough: a promise can hold one too.
 */
const LEAVES_IT_OPEN =
  /\bif\b[^.]*\bhas a date\b|\bany\b[^.]*\bthat have a date\b|\bwhen there are any\b|\bwhere\b[^.]*\bstands\b/i;

/** The sentences in a text that promise a live session. A line break ends a sentence too. */
function promises(text: string): string[] {
  return text
    .split(/\n|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => ABOUT_SESSIONS.test(s) && !LEAVES_IT_OPEN.test(s));
}

describe("what counts as a promise", () => {
  it.each([
    "You can join by attending our community sessions.",
    "Check the Schedule page for upcoming events.",
    "- Attend your first community call",
    "Join one of our Open Sessions or reach out.",
    "[View Open Session Schedule](/schedule)",
    "[Apply](/apply), or [follow the current season live](/schedule).",
    "Weekly online gatherings for the regenerative community.",
    "Join any of our weekly community sessions, every Saturday.",
    "You can join by attending our community sessions when they meet each Saturday.",
    "Our monthly Open Access calls are free; bring any question.",
    "You can join by completing quests, or by coming to our sessions every Saturday.",
  ])("finds: %s", (text) => {
    expect(promises(text)).toHaveLength(1);
  });

  it.each([
    "The Schedule page lists any live sessions that have a date.",
    "If an Open Session has a date on the [Schedule](/schedule), you can ask there too.",
    "See where the current season stands on the [Schedule](/schedule).",
    "- Attending community calls, when there are any",
    "Complete quests and earn tokens.",
  ])("passes: %s", (text) => {
    expect(promises(text)).toEqual([]);
  });
});

describe("the page code", () => {
  const blocks = Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g), (m) => m[1]);
  const strings = (value: unknown): string[] =>
    typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
  const words = blocks.flatMap((block) => strings(JSON.parse(block)));
  const metas = Array.from(html.matchAll(/<meta [^>]*\bcontent="([^"]*)"/g), (m) => m[1]);

  it("promises no live session", () => {
    expect(words.length).toBeGreaterThan(60);
    expect(metas.length).toBeGreaterThan(10);
    expect([...words, ...metas].flatMap(promises)).toEqual([]);
  });

  it("answers how to join, and says where a session with a date is listed", () => {
    const answer = words.find((text) => text.startsWith("You can join by"));
    // The whole answer, so no promise can stand between two sentences that hold.
    expect(answer).toBe(
      "You can join by completing quests, or by applying to bring your land project into the next season. " +
        "Visit our Team page to learn about open roles. The Schedule page lists any live sessions that have a date.",
    );
  });

  it("describes no event or series of events: a file cannot know that one is on", () => {
    expect(words.filter((text) => /^(?:\w*Event|EventSeries)$|EventScheduled/.test(text))).toEqual([]);
  });
});

describe("the blog posts", () => {
  it("are read here", () => {
    expect(blogPosts.length).toBeGreaterThan(10);
    // Several posts do speak of sessions, so the case below has something to look at.
    expect(blogPosts.filter((post) => ABOUT_SESSIONS.test(post.content)).length).toBeGreaterThanOrEqual(4);
  });

  it.each(blogPosts.map((post) => [post.slug, post] as const))("%s promises no live session", (_slug, post) => {
    expect([post.title, post.excerpt, post.content].flatMap((text) => promises(text ?? ""))).toEqual([]);
  });
});
