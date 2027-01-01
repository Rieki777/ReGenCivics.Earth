/**
 * The Learn pages: the words the server serves, held against the page a person
 * sees, in both directions.
 *
 * The served words stand in the open (ADR-106), so they have to be the page's
 * own. This draws the real index and every article, and asks that every piece
 * of served text stands on the page, in the page's order and no more often,
 * that every served link is on it, and that every heading, paragraph, list item
 * and table cell of the page is in the served words. A sentence written into
 * one of the two alone fails here, and so does one served twice.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Route, Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { LEARN_ARTICLES } from "@shared/learnContent";
import { learnArticleWords, learnIndexWords } from "../../../server/_core/learn-words";

vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/PageTransition", () => ({ PageTransition: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/AnimatedSection", () => ({ AnimatedSection: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import Learn from "./Learn";
import LearnArticle from "./LearnArticle";

const flat = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();
const links = (root: ParentNode) => Array.from(root.querySelectorAll("a[href]"), (a) => a.getAttribute("href")!);

function page(address: string) {
  const { hook } = memoryLocation({ path: address, static: true });
  const { container } = render(
    <Router hook={hook}>
      <Route path="/learn"><Learn /></Route>
      <Route path="/learn/:slug"><LearnArticle /></Route>
    </Router>,
  );
  return container;
}

/** Each run of served text between two tags. ": " stands between a link and the sentence about it. */
function pieces(root: HTMLElement): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const piece = flat(walker.currentNode.textContent).replace(/^: /, "");
    if (piece) out.push(piece);
  }
  return out;
}

const SERVED: [string, () => string][] = [
  ["/learn", learnIndexWords],
  ...LEARN_ARTICLES.map((a): [string, () => string] => [`/learn/${a.slug}`, () => learnArticleWords(a)]),
];

afterEach(cleanup);

describe.each(SERVED)("%s", (address, words) => {
  const served = () => {
    const div = document.createElement("div");
    div.innerHTML = words();
    return div;
  };

  it("serves no text and no link the page does not show, in the page's order, each piece once", () => {
    const shown = page(address);
    const text = flat(shown.textContent);
    const said = pieces(served());
    expect(said.length).toBeGreaterThan(10);
    expect(said.filter((piece) => !text.includes(piece))).toEqual([]);
    // Each piece stands after the one before it, so a repeat or a shuffle finds no place.
    let at = 0;
    for (const piece of said) {
      const found = text.indexOf(piece, at);
      expect(found, piece).toBeGreaterThanOrEqual(at);
      at = found + piece.length;
    }
    expect(links(served()).filter((href) => !links(shown).includes(href))).toEqual([]);
  });

  it("serves every heading, paragraph, list item and cell of the page, and every link in them", () => {
    const shown = page(address);
    const text = flat(served().textContent);
    const parts = Array.from(shown.querySelectorAll("h1, h2, h3, p, li, caption, th, td, figcaption"), (e) => flat(e.textContent));
    expect(parts.length).toBeGreaterThan(10);
    expect(parts.filter((part) => !text.includes(part))).toEqual([]);
    // The way back to the index stands above an article's heading and is no part of its words.
    const way = address === "/learn" ? [] : ["/learn"];
    expect(links(shown).filter((href) => !way.includes(href) && !links(served()).includes(href))).toEqual([]);
  });

  it("gives both the same one heading", () => {
    const headings = [page(address), served()].map((root) => Array.from(root.querySelectorAll("h1"), (h) => flat(h.textContent)));
    expect(headings[0]).toHaveLength(1);
    expect(headings[1]).toEqual(headings[0]);
  });
});
