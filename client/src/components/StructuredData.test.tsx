/**
 * What the app does to the structured data a page arrives with: nothing.
 *
 * The page code describes ReGen Civics and its website once (client/index.html,
 * held to its facts by server/structured-data.test.ts), and the server puts a
 * page's own entries beside them. The app keeps all of it, and an entry a page
 * draws points at the two by address.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ORG_ID, ORG_REF } from "@shared/entities";
import { JsonLD, schemas } from "./JsonLD";
import { StructuredData } from "./StructuredData";

const SCRIPTS = 'script[type="application/ld+json"]';
const shell = readFileSync("client/index.html", "utf8");
const shellBlocks = Array.from(shell.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g), (m) => m[1]);
/** What the server adds for one page, before </head> (injectCrawlerContent in server/_core/vite.ts). */
const PAGE_BLOCK = JSON.stringify({ "@context": "https://schema.org", "@type": "Article", "@id": "https://regencivics.earth/learn/x#article" });

const inPage = () => Array.from(document.querySelectorAll(SCRIPTS), (el) => el.textContent);

describe("StructuredData", () => {
  beforeEach(() => {
    for (const text of [...shellBlocks, PAGE_BLOCK]) {
      const el = document.createElement("script");
      el.type = "application/ld+json";
      el.textContent = text;
      document.head.appendChild(el);
    }
  });
  afterEach(() => {
    document.querySelectorAll(SCRIPTS).forEach((el) => el.remove());
  });

  it("leaves every entry the page came with, adds none, and takes none away when it goes", () => {
    const before = Array.from(document.querySelectorAll(SCRIPTS));
    expect(before).toHaveLength(shellBlocks.length + 1);
    const { container, unmount } = render(<StructuredData />);
    expect(Array.from(document.querySelectorAll(SCRIPTS))).toEqual(before);
    expect(inPage()).toEqual([...shellBlocks, PAGE_BLOCK]);
    expect(container.innerHTML).toBe("");
    unmount();
    expect(Array.from(document.querySelectorAll(SCRIPTS))).toEqual(before);
  });

  it("an entry a page draws stands beside them, and goes with the page", () => {
    const { unmount } = render(<><StructuredData /><JsonLD data={schemas.breadcrumb([{ name: "Home", url: "/" }])} /></>);
    expect(inPage()).toHaveLength(shellBlocks.length + 2);
    unmount();
    expect(inPage()).toEqual([...shellBlocks, PAGE_BLOCK]);
  });
});

describe("the entries a page can draw", () => {
  const drawn = {
    faqPage: schemas.faqPage("/apply", [{ question: "Q?", answer: "A." }]),
    breadcrumb: schemas.breadcrumb([{ name: "Home", url: "/" }]),
    event: schemas.event({ name: "E", description: "D", startDate: "2027-01-10T18:00:00.000Z", url: "https://regencivics.earth/events/1" }),
    blogPosting: schemas.blogPosting({ title: "T", excerpt: "E", author: "A", date: "2026-07-01", image: "/a.webp", url: "https://regencivics.earth/blog/t" }),
  };

  it("are all looked at here", () => {
    expect(Object.keys(schemas).sort()).toEqual(Object.keys(drawn).sort());
  });

  it("describe no organisation or website, and name ReGen Civics by address", () => {
    expect(JSON.stringify(drawn)).not.toMatch(/"@type":"(?:Organization|WebSite)"/);
    expect(drawn.event.organizer).toEqual(ORG_REF);
    expect(drawn.blogPosting.publisher).toEqual(ORG_REF);
    expect(shellBlocks.join("")).toContain(`"@id": "${ORG_ID}"`);
  });

  it("a page's questions stand under that page's address", () => {
    expect(drawn.faqPage).toMatchObject({ "@id": "https://regencivics.earth/apply#faq", url: "https://regencivics.earth/apply" });
  });
});

describe("the app's source", () => {
  const files = readdirSync("client/src", { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.(?:test|spec)\.tsx?$/.test(f))
    .map((f) => ({ file: f.split(path.sep).join("/"), text: readFileSync(path.join("client/src", f), "utf8") }));

  it("describes no organisation, website or series of events of its own", () => {
    expect(files.length).toBeGreaterThan(300);
    const found = files.filter(({ text }) => /["']?@type["']?\s*:\s*["'](?:Organization|WebSite|EventSeries)["']/.test(text));
    expect(found.map(({ file }) => file)).toEqual([]);
  });

  it("only the pages with questions of their own add a set, and none of those is in the page code's set", () => {
    const pages = files.flatMap(({ file, text }) => Array.from(text.matchAll(/schemas\.faqPage\(\s*["']([^"']*)["']/g), (m) => [file, m[1]]));
    expect(pages.sort()).toEqual([
      ["pages/Apply.tsx", "/apply"],
      ["pages/CustomGames.tsx", "/custom-games"],
    ]);
    // Every call is written so the line above can read it.
    expect(files.reduce((n, { text }) => n + text.split("schemas.faqPage(").length - 1, 0)).toBe(pages.length);
    const asked = Array.from(shell.matchAll(/"@type": "Question",\s*"name": "([^"]+)"/g), (m) => m[1]);
    expect(asked.length).toBeGreaterThanOrEqual(6);
    for (const [file] of pages) {
      const text = files.find((f) => f.file === file)!.text;
      expect(asked.filter((question) => text.includes(question)), file).toEqual([]);
    }
  });
});
