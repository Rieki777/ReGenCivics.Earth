/** The line or two under a thread's title in a list: its first real words, as plain text. */
import { describe, expect, it } from "vitest";
import { threadExcerpt } from "./threadExcerpt";

describe("threadExcerpt", () => {
  it("skips the watch link and the headings a session recording opens with", () => {
    expect(threadExcerpt(
      "Recording from Monday, July 17, 2023.\n\n**[Watch the recording on YouTube](https://www.youtube.com/watch?v=jxKR-WneJp0)**\n\n## What we covered\n\nThis session focused on resourcing regenerative realities.",
    )).toBe("Recording from Monday, July 17, 2023. This session focused on resourcing regenerative realities.");
  });

  it("reads markdown and HTML as the words in them", () => {
    expect(threadExcerpt("**My map**\n\n```\nINCOME ──── OUTFLOWS\n```\n\n- See [the notes](https://example.org) and *say hi*\n&gt; quoted")).toBe("My map · See the notes and say hi · quoted");
    expect(threadExcerpt("<p>Seeds &amp; soil</p><p>Second line</p>")).toBe("Seeds & soil · Second line");
    expect(threadExcerpt("One thought\nwrapped over two lines.\n\nThe next.")).toBe("One thought wrapped over two lines. The next.");
    expect(threadExcerpt("I &lt;3 rain, and 2 &gt; 1")).toBe("I <3 rain, and 2 > 1");
    expect(threadExcerpt("![a field](https://example.org/a.jpg) https://example.org/page")).toBe("");
  });

  it("leaves out the note to the steward that a new project space opens with", () => {
    expect(threadExcerpt("## Welcome to Sand Angel's space in the Gathering Grove\n\nYou're the steward here. This is your project's home.")).toBe("");
  });

  it("stops at a whole word, long after two lines are full", () => {
    const text = threadExcerpt("seedling ".repeat(80));
    expect(text.length).toBeLessThanOrEqual(281);
    expect(text).toMatch(/seedling…$/);
  });
});
