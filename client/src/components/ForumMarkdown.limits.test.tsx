/**
 * A forum text of any shape: what is drawn from its markdown, and what reads
 * as it was written (client/src/utils/forumText.ts).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ForumMarkdown } from "./ForumMarkdown";
import { drawnFromMarkdown, MARKS_DRAWN, NESTED_DRAWN } from "@/utils/forumText";

const html = (content: string) => renderToStaticMarkup(<ForumMarkdown content={content} />);
const count = (text: string, part: string) => text.split(part).length - 1;
const indented = (deep: number, step = "  ") => Array.from({ length: deep }, (_, i) => `${step.repeat(i)}- a`).join("\n");
const table = (columns: number, rows: number) => `|${"a|".repeat(columns)}\n|${"-|".repeat(columns)}\n${"b\n".repeat(rows)}`;

describe("a forum text of any shape", () => {
  it("is drawn with as many marks as the limit, and reads as it was written with more", () => {
    const marks = (many: number) => "**a** ".repeat(many / 4).trim();
    expect(count(html(marks(MARKS_DRAWN)), "<strong")).toBe(MARKS_DRAWN / 4);
    const written = html(marks(MARKS_DRAWN + 4));
    expect([count(written, "<strong"), count(written, "**a**")]).toEqual([0, MARKS_DRAWN / 4 + 1]);
  });

  it.each([
    ["bullets on one line", (deep: number) => `${"- ".repeat(deep)}a`],
    ["quote marks", (deep: number) => `${">".repeat(deep)}a`],
    ["numbers", (deep: number) => `${"1) ".repeat(deep)}a`],
    ["spaces", (deep: number) => indented(deep)],
    ["tabs", (deep: number) => indented(Math.ceil(deep / 2), "\t")],
    ["bullets under bullets", (deep: number) => `${"- ".repeat(deep - 30)}a\n${"  ".repeat(deep - 30)}${"- ".repeat(30)}b`],
  ])("is drawn with lists and quotes in each other, and reads as it was written when %s go deeper", (_by, text) => {
    const shallow = html(text(Math.floor(NESTED_DRAWN * 0.6)));
    expect(shallow).toMatch(/<(ul|ol|blockquote) /);
    const deep = text(NESTED_DRAWN + 2);
    expect(drawnFromMarkdown(deep)).toBe(false);
    expect(html(deep)).not.toMatch(/<(ul|ol|li|blockquote)[ >]/);
  });

  it("keeps its lines and its signs when it reads as it was written, and its tags stay text", () => {
    const written = html(`Don&#39;t <b onclick="x">stop</b>\n${indented(NESTED_DRAWN + 9)}`);
    expect(written).toContain("whitespace-pre-wrap");
    expect(written).toContain("Don&#x27;t &lt;b onclick=&quot;x&quot;&gt;stop&lt;/b&gt;\n- a\n  - a");
  });

  it("fills a table up to its header's width, and a very large one holds the cells that were written in it", () => {
    expect(count(html(table(3, 4)), "<td")).toBe(12);
    const large = html(table(200, 300));
    expect([count(large, "<th "), count(large, "<td")]).toEqual([200, 300]);
  });

  it("does not take a line of text, a rule or a deep code sample for lists", () => {
    for (const text of ["-".repeat(200), "a - b > c ".repeat(40), `\`\`\`\n${" ".repeat(150)}x\n\`\`\``, "1. one\n   - two\n     > three"]) expect(drawnFromMarkdown(text)).toBe(true);
  });
});
