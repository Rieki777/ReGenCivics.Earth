/**
 * Every blog post: the words the server serves, held against the page a
 * signed-out visitor sees.
 *
 * The served words stand in the open (ADR-106), so they have to be the page's
 * own. This draws all the posts from their own file and asks that every piece
 * of served text stands on the page, in the page's order and no more often,
 * that every served link is on it, and that every heading, paragraph, list
 * item and table cell of the article is in the served words. A designed block
 * counts too: it is drawn from the page's own component.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { Route, Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { answers, show } from "@/test/realQueries";
import { blogPosts } from "@/data/blogPosts";
import { SPECIAL_MARKERS } from "@/components/blog/articleParts";
import BlogPost from "./BlogPost";
import { blogPostWords } from "../../../server/_core/blog-words";

const flat = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();
/** Without any space, for a list item whose number stands in a circle or whose label is a box of its own. */
const tight = (text: string | null) => (text ?? "").replace(/\s+/g, "");
const links = (root: ParentNode) => Array.from(root.querySelectorAll("a[href]"), (a) => a.getAttribute("href")!);

async function page(slug: string): Promise<HTMLElement> {
  const { hook } = memoryLocation({ path: `/blog/${slug}`, static: true });
  await show(
    <Router hook={hook}>
      <Route path="/blog/:slug"><BlogPost /></Route>
    </Router>,
  );
  const shown = document.getElementById("main-content")!.cloneNode(true) as HTMLElement;
  // Structured data is text in the page's code that nobody sees.
  for (const script of shown.querySelectorAll("script, style")) script.remove();
  return shown;
}

function served(slug: string): HTMLElement {
  const div = document.createElement("div");
  div.innerHTML = blogPostWords(slug)!;
  return div;
}

/** Each run of served text between two tags, without its spaces. */
function pieces(root: HTMLElement): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const piece = tight(walker.currentNode.textContent);
    if (piece) out.push(piece);
  }
  return out;
}

beforeEach(() => {
  answers["auth.me"] = () => null;
  answers["blog.getOverride"] = () => null;
});

it("there are nineteen posts, and between them they use every designed block", () => {
  expect(blogPosts).toHaveLength(19);
  const used = blogPosts.flatMap((post) => post.content.split("\n\n").map((part) => part.trim())).filter((part) => part in SPECIAL_MARKERS);
  expect([...new Set(used)].sort()).toEqual(Object.keys(SPECIAL_MARKERS).sort());
});

describe.each(blogPosts.map((post) => post.slug))("/blog/%s", (slug) => {
  it("serves the page's own words, in its order, each once, and leaves none of the article out", async () => {
    const shown = await page(slug);
    const words = served(slug);
    // Two boxes side by side have no space between them on the page, so spaces don't count.
    const text = tight(shown.textContent);
    const said = pieces(words);
    expect(said.length).toBeGreaterThan(10);
    expect(said.filter((piece) => !text.includes(piece))).toEqual([]);
    // Each piece stands after the one before it, so a repeat or a shuffle finds no place.
    let at = text.indexOf(said[0]!);
    for (const piece of said) {
      const found = text.indexOf(piece, at);
      expect(found, piece).toBeGreaterThanOrEqual(at);
      at = found + piece.length;
    }
    expect(links(words).filter((href) => !links(shown).includes(href))).toEqual([]);

    const article = shown.querySelector("article")!;
    const kept = tight(words.textContent);
    const parts = Array.from(article.querySelectorAll("h1, h2, h3, h4, p, th, td, blockquote, li"), (e) => tight(e.textContent).replace(/^(\d)(?=[A-Z])/, ""));
    expect(parts.length).toBeGreaterThan(5);
    expect(parts.filter((part) => !kept.includes(part))).toEqual([]);
    expect(links(article).filter((href) => !links(words).includes(href))).toEqual([]);

    // And each as what it is there. The title is the one h1, so a large heading of the article is an h2.
    const kinds = (root: ParentNode) => Array.from(root.querySelectorAll("h1, h2, h3, h4, li, blockquote, th, td"), (e) => [e.tagName, tight(e.textContent).replace(/^(\d)(?=[A-Z])/, "")]);
    expect(kinds(words).slice(1)).toEqual(kinds(article).map(([tag, said]) => [tag === "H1" ? "H2" : tag, said]));
  });

  it("has one h1, the page's title, no name of a block left standing, and no dress", async () => {
    const words = served(slug);
    expect(Array.from(words.querySelectorAll("h1"), (h) => flat(h.textContent))).toEqual([flat((await page(slug)).querySelector("h1")!.textContent)]);
    expect(words.textContent).not.toMatch(/\[[A-Z_]{4,}\]/);
    expect(words.querySelectorAll("[class], [style], [id], svg, button, div")).toHaveLength(0);
    // Two links side by side are two words.
    expect(blogPostWords(slug)).not.toContain("</a><a");
    for (const picture of words.querySelectorAll("img")) expect(picture.getAttribute("loading")).toBe("lazy");
  });
});
