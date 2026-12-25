/** Something to see within a second (ADR-100): the seed and a quote come with the page, and nothing holds them back. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { withFirstSign } from "./_core/first-sign";
import { taoQuotes } from "../client/src/components/TaoSpinner";

const PERSON = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1";
/** The shell as it is, with the stylesheet the build adds to it. */
const shell = readFileSync(resolve(__dirname, "../client/index.html"), "utf8")
  .replace("</head>", `  <link rel="stylesheet" crossorigin href="/assets/index-D6c6TU0y.css">\n  </head>`);
const text = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("the first sign of life", () => {
  it("is one of the quotes, whole, inside #root, and says which", () => {
    const html = withFirstSign(shell, PERSON, () => 0.5);
    const n = Math.floor(taoQuotes.length / 2);
    const inRoot = html.slice(html.indexOf('<div id="root">'));
    expect(inRoot).toContain(`data-quote="${n}"`);
    expect(text(inRoot)).toContain(`"${taoQuotes[n]!.text}" ${taoQuotes[n]!.attribution}`);
    expect(inRoot).toContain("animate-seed-spin");
    // Every quote can come up, the last one included.
    expect(withFirstSign(shell, PERSON, () => 0.9999)).toContain(`data-quote="${taoQuotes.length - 1}"`);
  });

  it("waits for no stylesheet, and the stylesheet still comes for everybody", () => {
    const html = withFirstSign(shell, PERSON, () => 0);
    const sheets = [...html.replace(/<noscript>[\s\S]*?<\/noscript>/g, "").matchAll(/<link rel="stylesheet"[^>]*>/g)].map((m) => m[0]);
    expect(sheets).toEqual(['<link rel="stylesheet" crossorigin href="/assets/index-D6c6TU0y.css" media="print" data-hub-css>']);
    expect(html).toContain('<link rel="preload" as="style" crossorigin href="/assets/index-D6c6TU0y.css">');
    expect(html).toContain('<noscript><link rel="stylesheet" href="/assets/index-D6c6TU0y.css"></noscript>');
    // Both of its scripts pass the page's content rules.
    expect(html.match(/<script nonce="\{\{NONCE\}\}">/g)!.length).toBe(shell.match(/<script nonce="\{\{NONCE\}\}">/g)!.length + 2);
  });

  it("is not for crawlers, and not for a shell without its stylesheet or its place", () => {
    for (const reader of ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "GPTBot/1.0", "Mozilla/5.0 AppleWebKit/537.36 (compatible; ClaudeBot/1.0)", "PerplexityBot", "facebookexternalhit/1.1"]) {
      expect(withFirstSign(shell, reader), reader).toBe(shell);
    }
    const dev = shell.replace(/<link rel="stylesheet"[^>]*>/, "");
    expect(withFirstSign(dev, PERSON)).toBe(dev);
    const other = shell.replace(/<div class="loading-placeholder"[^>]*><\/div>/, "");
    expect(withFirstSign(other, PERSON)).toBe(other);
  });
});
