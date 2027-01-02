/**
 * A forum post and its replies: the words the server serves, held against the
 * page a signed-out visitor sees.
 *
 * This draws the real page on the real markdown and asks that every piece of
 * served text stands on it, in its order and no more often, and that every
 * heading, paragraph, list item and table cell of the post and of each reply
 * is in the served words.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { Route, Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { answers, show } from "@/test/realQueries";
import CommunityPost from "./CommunityPost";
import { forumPostWords, POST_TEXT_SERVED, REPLIES_SERVED } from "../../../server/_core/forum-words";

type Reply = { authorName: string; authorId: number; content: string };
type Post = { title: string; authorName: string; content: string; replies: Reply[] };

const flat = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();
const CATEGORY = { name: "Soil & Water", slug: "soil-water" };
const WHEN = "2026-12-01T18:00:00.000Z";

async function page(post: Post): Promise<HTMLElement> {
  answers["forum.postById"] = () => ({
    id: 7, title: post.title, content: post.content, postType: "discussion", threadStage: null, authorId: 1, authorName: post.authorName,
    authorAvatar: null, authorBadges: [], createdAt: WHEN, replyCount: post.replies.length, viewCount: 12, isPinned: 0, isLocked: 0, chainId: null,
    categorySlug: CATEGORY.slug, categoryName: CATEGORY.name, generatedImageUrl: null,
  });
  answers["forum.replies"] = () => post.replies.map((reply, i) => ({
    ...reply, id: 70 + i, postId: 7, authorAvatar: null, authorBadges: [], createdAt: WHEN, parentReplyId: null, triedThis: 0,
  }));
  const { hook } = memoryLocation({ path: "/community/post/7", static: true });
  await show(
    <Router hook={hook}>
      <Route path="/community/post/:id"><CommunityPost /></Route>
    </Router>,
  );
  const shown = document.getElementById("main-content")!.cloneNode(true) as HTMLElement;
  // Structured data is text in the page's code that nobody sees.
  for (const script of shown.querySelectorAll("script, style")) script.remove();
  return shown;
}

function served(post: Post): HTMLElement {
  const div = document.createElement("div");
  div.innerHTML = forumPostWords({
    ...post,
    category: CATEGORY,
    replies: post.replies.map((reply) => ({ authorName: reply.authorName, isOp: reply.authorId === 1, content: reply.content })),
  });
  return div;
}

function pieces(root: HTMLElement): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const piece = flat(walker.currentNode.textContent);
    if (piece) out.push(piece);
  }
  return out;
}

const reply = (content: string, authorName = "Kai Moana", authorId = 2): Reply => ({ content, authorName, authorId });

const EVERYTHING = `Opening words, **Now:** and *softly*, with ~~old~~ words & an &amp; and \`code\`.

# A large heading

## A heading with *stress*

### A small heading

#### A smaller one

- first
- second with **weight**
  - nested under it

1. one
2. two

- [ ] to do
- [x] done

> Somebody said this,
> and this.

| Seed | Beds |
| :-- | --: |
| Squash | 4 |
| Beans | **9** |

\`\`\`js
const a = "<b>";
\`\`\`

---

A bare address https://example.org/a?b=c&d=e, a [named one](https://example.org/seeds "a title"), [ours](/quest) and mail@example.org.

A note[^1] at the foot.

[^1]: The note itself.

![A picture nobody reads](https://example.org/p.png)

[Watch our swap](https://www.youtube.com/watch?v=dQw4w9WgXcQ)

https://youtu.be/dQw4w9WgXcQ

https://vimeo.com/76979871`;

const POSTS: [string, Post][] = [
  ["plain words, no reply", { title: "Seed swap this spring", authorName: "Ana Ribeiro", content: "We gather seeds from every bed.\n\nBring what you saved.", replies: [] }],
  ["a title kept with its characters written out", { title: "Each Other&#39;s Work &amp; &lt;Seeds&gt;", authorName: "Ana & Kai", content: "Words of the post.", replies: [] }],
  ["every kind of markdown, in the post and in a reply", { title: "Everything", authorName: "Ana Ribeiro", content: EVERYTHING, replies: [reply(EVERYTHING), reply("Lovely. **Thank you.**", "Ana Ribeiro", 1)] }],
  ["tags, scripts and an address that leads nowhere", {
    title: "<b>Tags</b> </article></div><script>alert(1)</script>", authorName: "Kai </strong><script>", replies: [reply("</section></article></div><img src=x onerror=alert(1)>")],
    content: "Before </div></article> <script>alert(1)</script> after.\n\n<div class=\"x\" style=\"y\">a box</div>\n\n[press](javascript:alert(1)) and [data](data:text/html,x)\n\n<iframe src=\"https://example.org\"></iframe>\n\n{{NONCE}}",
  }],
];

beforeEach(() => {
  for (const key of Object.keys(answers)) delete answers[key];
  answers["auth.me"] = () => null;
});

/** The post and each reply, as the page draws them. */
const written = (shown: HTMLElement) => [...shown.querySelectorAll(".forum-markdown")];

describe.each(POSTS)("%s", (_name, post) => {
  it("serves the page's own words, in its order, each once", async () => {
    const text = flat((await page(post)).textContent);
    const said = pieces(served(post));
    expect(said.length).toBeGreaterThan(4);
    expect(said.filter((piece) => !text.includes(piece))).toEqual([]);
    let at = 0;
    for (const piece of said) {
      const found = text.indexOf(piece, at);
      expect(found, piece).toBeGreaterThanOrEqual(at);
      at = found + piece.length;
    }
  });

  it("leaves no heading, paragraph, item or cell of the post or a reply out, and no link", async () => {
    const shown = await page(post);
    const words = served(post);
    expect(written(shown)).toHaveLength(1 + post.replies.length);
    const kept = flat(words.textContent);
    // A film's box is a button on the page and a link here: its words are looked at below.
    for (const box of shown.querySelectorAll(".forum-markdown .aspect-video")) box.remove();
    const parts = written(shown).flatMap((root) => Array.from(root.querySelectorAll("h1, h2, h3, h4, p, li, blockquote, th, td, code"), (e) => flat(e.textContent)));
    expect(parts.filter((part) => !kept.includes(part))).toEqual([]);
    const addresses = (root: ParentNode) => Array.from(root.querySelectorAll("a[href]"), (a) => a.getAttribute("href")!);
    const leading = written(shown).flatMap(addresses).filter((href) => href && !href.startsWith("#"));
    expect(leading.filter((href) => !addresses(words).includes(href))).toEqual([]);
  });

  it("serves each heading, item, quotation and cell as what it is on the page", async () => {
    const shown = await page(post);
    for (const box of shown.querySelectorAll(".forum-markdown .aspect-video")) box.remove();
    const words = served(post);
    // The thread's own list and heading, which the page draws in its own way.
    words.querySelector("article > ul.links:first-child")!.remove();
    for (const heading of words.querySelectorAll("article > h2")) if (heading.textContent!.startsWith("Replies (")) heading.remove();
    const kinds = (root: ParentNode) => Array.from(root.querySelectorAll("h1, h2, h3, h4, h5, h6, li, blockquote, th, td"), (e) => [e.tagName, flat(e.textContent)]);
    // The title is the one h1, so a large heading of a member's is an h2.
    expect(kinds(words).filter(([tag]) => tag !== "H1")).toEqual(written(shown).flatMap(kinds).map(([tag, text]) => [tag === "H1" ? "H2" : tag, text]));
  });

  it("carries the page's labels, and one h1", async () => {
    const shown = await page(post);
    const words = served(post);
    expect(Array.from(words.querySelectorAll("h1"), (h) => h.textContent)).toEqual([shown.querySelector("section h1")!.textContent]);
    expect(Array.from(words.querySelectorAll("article > ul.links:first-child a"), (a) => [a.textContent, a.getAttribute("href")])).toEqual([["Forum", "/community"], [CATEGORY.name, `/community/c/${CATEGORY.slug}`]]);
    const replies = Array.from(words.querySelectorAll("article > h2"), (h) => h.textContent).filter((h) => h!.startsWith("Replies ("));
    expect(replies).toEqual(post.replies.length ? [[...shown.querySelectorAll("h3")].find((h) => h.textContent!.startsWith("Replies ("))!.textContent] : []);
  });
});

describe("what a member writes", () => {
  const ELEMENTS = new Set("ARTICLE SECTION P H1 H2 H3 H4 H5 H6 UL OL LI BLOCKQUOTE STRONG EM DEL CODE PRE FIGURE TABLE THEAD TBODY TR TH TD BR HR A".split(" "));

  it.each(POSTS)("%s: only these elements, and nothing on them but a link's address and its rel", (_name, post) => {
    const words = served(post);
    words.querySelector("article > ul.links:first-child")!.removeAttribute("class");
    for (const element of words.querySelectorAll("*")) {
      expect(ELEMENTS.has(element.tagName), element.outerHTML.slice(0, 120)).toBe(true);
      const allowed = element.tagName === "A" ? ["href", "rel"] : [];
      expect(element.getAttributeNames().filter((name) => !allowed.includes(name)), element.outerHTML.slice(0, 120)).toEqual([]);
    }
    expect(words.children).toHaveLength(1);
    for (const link of words.querySelectorAll("a:not([rel])")) expect(link.getAttribute("href")).toMatch(/^\/community(\/c\/soil-water)?$/);
    for (const link of words.querySelectorAll("a[rel]")) {
      expect(link.getAttribute("rel")).toBe("ugc nofollow");
      expect(link.getAttribute("href")).toMatch(/^(https?:|mailto:|\/)/);
    }
  });

  it("a film is a link by the words the page has for it", () => {
    const words = served(POSTS[2]![1]);
    const films = [...words.querySelectorAll('a[href*="youtu"], a[href*="vimeo"]')].slice(0, 3);
    expect(films.map((a) => a.textContent)).toEqual(["Watch our swap", "YouTube", "Vimeo"]);
  });

  const links = (content: string) => Array.from(served({ title: "T", authorName: "Ana", content, replies: [] }).querySelectorAll("a[rel]"), (a) => [a.getAttribute("href"), a.textContent]);

  it.each([
    ["https://other.example/youtu.be/aaaaaaaaaaa", null],
    ["https://youtu.be.other.example/youtu.be/aaaaaaaaaaa", null],
    ["https://youtube.com@other.example/youtu.be/aaaaaaaaaaa", null],
    ["https://other.example/?vimeo.com/76979871", null],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ", "YouTube"],
    ["https://player.vimeo.com/video/76979871", "Vimeo"],
    ["https://www.loom.com/share/0123456789abcdef", "Loom"],
    ["https://regen.wistia.com/medias/abc123", "Wistia"],
    ["https://example.org/our-swap.mp4", "Video"],
  ])("%s goes by the name of a film service only when it leads there", (address, name) => {
    expect(links(address)).toEqual([[address, name ?? address]]);
  });

  it("an address of ours that reads like a film's keeps the words it was given", () => {
    expect(links("[httpx/vimeo.com/76979871](httpx/vimeo.com/76979871)")).toEqual([["httpx/vimeo.com/76979871", "httpx/vimeo.com/76979871"]]);
  });

  it("a link around a picture, or around nothing, is left out, and one around marked words stays", () => {
    expect(links("[![pic](https://example.org/x.png)](https://example.org) [](https://example.org) [**bold**](https://example.org/b)")).toEqual([["https://example.org/b", "bold"]]);
  });
});

describe("a long thread", () => {
  it("serves the first replies and says how many the page shows", () => {
    const many = Array.from({ length: REPLIES_SERVED + 7 }, (_, i) => reply(`Reply number ${i + 1}.`));
    const words = served({ title: "Long", authorName: "Ana", content: "Words.", replies: many });
    expect(words.querySelectorAll("section")).toHaveLength(REPLIES_SERVED);
    expect(words.textContent).toContain(`Replies (${many.length})`);
    expect(words.textContent).toContain(`Reply number ${REPLIES_SERVED}.`);
    expect(words.textContent).not.toContain(`Reply number ${REPLIES_SERVED + 1}.`);
  });

  it("stops at a whole reply, and at a whole paragraph of a very long post", () => {
    const long = "Words of a long reply. ".repeat(200);
    const words = served({ title: "Long", authorName: "Ana", content: `${"A paragraph of the post.\n\n".repeat(1_000)}The last one.`, replies: Array.from({ length: 20 }, () => reply(long)) });
    expect(words.querySelectorAll("section")).toHaveLength(Math.floor(POST_TEXT_SERVED / long.length));
    const paragraphs = Array.from(words.querySelectorAll("article > p"), (p) => p.textContent).slice(1);
    expect(new Set(paragraphs)).toEqual(new Set(["A paragraph of the post."]));
    expect(paragraphs.join("").length).toBeLessThan(POST_TEXT_SERVED);
    expect(words.textContent).not.toContain("The last one.");
  });

  it("stops at a whole word of a very long paragraph, so an address leads where it was meant to or is not there", () => {
    const text = (content: string) => served({ title: "Long", authorName: "Ana", content, replies: [] });
    const address = "https://example.community/rules";
    const cut = text(`${"a ".repeat(POST_TEXT_SERVED / 2 - 10)}${address} more words`);
    expect(cut.querySelectorAll("a[rel]")).toHaveLength(0);
    expect(flat(cut.querySelectorAll("article > p")[1]!.textContent)).toBe("a ".repeat(POST_TEXT_SERVED / 2 - 10).trim());
    // The word that ends where the limit stands is whole.
    const whole = text(`${"a ".repeat((POST_TEXT_SERVED - address.length - 1) / 2)}${address} more words`);
    expect(whole.querySelector("a[rel]")!.getAttribute("href")).toBe(address);
    expect(whole.textContent).not.toContain("more words");
  });
});
