/** What the weekly letter holds: the threads people wrote, and three posts from the blog when there are few. */
import { describe, expect, it, vi } from "vitest";
import { blogPosts } from "../client/src/data/blogPosts";
import { buildCommunityDigestHtml, letterReading, letterWeek } from "./jobs/digestJob";

const WEEK = 7 * 24 * 60 * 60 * 1000;
/** The next letter as this was written, and the ones after it. */
const letterDay = (n: number) => new Date(Date.UTC(2026, 11, 30, 16, 8) + n * (WEEK + 60_000));
const slugs = (n: number) => letterReading(letterWeek(letterDay(n)), letterDay(n)).map((p) => p.slug);
const thread = (id: number, title: string, replyCount = 0) => ({ id, title, content: "We planted forty trees along the creek and the soil held through the rain.", replyCount });
const letter = (posts: ReturnType<typeof thread>[]) => buildCommunityDigestHtml({ posts, weekNum: 0, weekLabel: "December 30, 2026", now: letterDay(0) });

describe("the letter's reading", () => {
  it("begins at the top of the blog, with posts no letter had before", () => {
    expect(slugs(0).slice(0, 2)).toEqual(["what-steers-civilization", "keeper-of-the-fleet"]);
  });

  it("is three posts, none of them in the letter before", () => {
    for (let n = 1; n < 60; n++) {
      const now = slugs(n);
      expect(new Set(now).size).toBe(3);
      expect(now.filter((slug) => slugs(n - 1).includes(slug)), `letter ${n}`).toEqual([]);
    }
  });

  it("gives every post on the blog its week", () => {
    const seen = new Set(Array.from({ length: Math.ceil(blogPosts.length / 3) }, (_, n) => slugs(n)).flat());
    expect(blogPosts.map((p) => p.slug).filter((slug) => !seen.has(slug))).toEqual([]);
  });

  it("stops sending the Season 2 guide once those applications close", () => {
    const later = Array.from({ length: 20 }, (_, n) => slugs(13 + n)).flat();
    expect(letterDay(13).toISOString()).toMatch(/^2027-03-31/);
    expect(later).not.toContain("how-to-apply-for-season-2");
  });

  it("puts a post from the last week first", () => {
    const post = { ...blogPosts[0]!, slug: "out-yesterday", title: "Out yesterday", date: "2027-01-12" };
    blogPosts.push(post);
    try {
      expect(slugs(2)[0]).toBe("out-yesterday");
      expect(slugs(3)).not.toContain("out-yesterday");
    } finally {
      blogPosts.pop();
    }
  });
});

describe("the letter in a week with few threads", () => {
  it("shows the one thread there is, and fills up from the blog", () => {
    const html = letter([thread(12, "Forty trees")]);
    expect(html).toContain("What the community is talking about");
    expect(html).toContain("/community/post/12");
    expect(html).not.toContain("1. Forty trees");
    expect(html).toContain("Be the first to reply");
    expect(html).toContain("From the blog");
    expect(html).toContain("Join the conversation");
  });

  it("says nothing about a quiet community when there is none", () => {
    const html = letter([]);
    expect(html).not.toMatch(/quiet/i);
    expect(html).toContain("This is the role, in full.");
    expect(html).not.toContain("What the community is talking about");
    expect(html).toContain("Start a conversation");
  });

  it("leaves the blog out when there are three threads", () => {
    const html = letter([thread(1, "One", 4), thread(2, "Two", 1), thread(3, "Three")]);
    expect(html).toContain("1. One");
    expect(html).toContain("1 reply<");
    expect(html).not.toContain("From the blog");
  });

  it("writes a title and its first words as text, whole words", () => {
    const html = letter([{ id: 9, title: 'Beans <b>&amp;</b> "corn"', content: `<p>${"seedling ".repeat(40)}</p>`, replyCount: 0 }]);
    expect(html).toContain("Beans &lt;b&gt;&amp;&lt;/b&gt; &quot;corn&quot;");
    expect(html).toMatch(/seedling seedling\.\.\./);
    expect(html).not.toMatch(/seedlin\.\.\./);
  });
});
