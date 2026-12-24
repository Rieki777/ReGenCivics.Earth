import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import { markdownToEditorHtml, serializeDocToMarkdown } from "./editorMarkdown";

// The forum editor's own extensions (components/RichEditor.tsx).
let editor: Editor | null = null;
afterEach(() => editor?.destroy());

/** Markdown into a real editor and back out, as Preview and then Edit do. */
function roundTrip(md: string): string {
  editor = new Editor({ extensions: [StarterKit.configure({ link: false }), Link, Image], content: markdownToEditorHtml(md) });
  return serializeDocToMarkdown(editor.getJSON() as never);
}

const POST = [
  "## Our first season",
  "",
  "We planted **forty trees**, built a *small* kitchen and wrote it up [here](https://example.org/notes).",
  "The `compost` turned in March.",
  "",
  "- water",
  "- shade",
  "- seeds",
  "",
  "1. dig",
  "2. plant",
  "",
  "> What we learned",
  "",
  "```",
  "row 1: oak",
  "row 2: ash",
  "```",
  "",
  "---",
  "",
  "![the orchard](/images/orchard.webp)",
  "",
  "Thanks, all.",
].join("\n");

describe("the forum editor's markdown", () => {
  // Preview and then Edit flattened a post into one paragraph (2026-12-23).
  it("comes back from the editor as it went in", () => {
    expect(roundTrip(POST)).toBe(POST);
  });

  it("keeps a line break inside a paragraph", () => {
    expect(roundTrip("First line\nSecond line")).toBe("First line\nSecond line");
  });

  it("keeps words that look like HTML as words", () => {
    expect(roundTrip("Use <b>tags</b> & friends")).toBe("Use <b>tags</b> & friends");
  });

  it("makes no link to anywhere but the web, mail or the site", () => {
    expect(markdownToEditorHtml("[click](javascript:alert(1))")).not.toContain("href");
  });

  // Preview, Edit and one more word turned "note [1](p.12)" into "note 1".
  it("keeps an address it won't link as the words typed", () => {
    expect(roundTrip("note [1](p.12) and [click](javascript:alert(1))")).toBe("note [1](p.12) and [click](javascript:alert(1))");
  });

  // A line break typed in a quote or a list item came apart into paragraphs.
  it("keeps a line break inside a quote or a list item", () => {
    const md = ["> first line", "second line", "", "- one", "still one", "- two", "", "1. dig", "deep", "2. plant"].join("\n");
    expect(roundTrip(md)).toBe(md);
  });
});
