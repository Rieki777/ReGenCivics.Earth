/** Something to see within a second (ADR-100): the seed and a quote come with the page, and nothing holds them back. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { withFirstSign } from "./_core/first-sign";
import { AI_READERS } from "./_core/readers";
import { taoQuotes } from "../client/src/components/TaoSpinner";

const opening = (userAgent: string, headers: Record<string, string> = {}) => ({ headers: { "user-agent": userAgent, accept: "text/html,*/*;q=0.8", ...headers } });
const PERSON = opening("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1");
/** The shell as it is, with the stylesheet the build adds to it. */
const shell = readFileSync(resolve(__dirname, "../client/index.html"), "utf8")
  .replace("</head>", `  <link rel="stylesheet" crossorigin href="/assets/index-D6c6TU0y.css">\n  </head>`);
const text = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("the first sign of life", () => {
  it("is one of the quotes, whole, inside #root, and says which", () => {
    const html = withFirstSign(shell, PERSON, { draw: () => 0.5 });
    const n = Math.floor(taoQuotes.length / 2);
    const inRoot = html.slice(html.indexOf('<div id="root">'));
    expect(inRoot).toContain(`data-quote="${n}"`);
    expect(text(inRoot)).toContain(`"${taoQuotes[n]!.text}" ${taoQuotes[n]!.attribution}`);
    expect(inRoot).toContain("animate-seed-spin");
    // Every quote can come up, the last one included.
    expect(withFirstSign(shell, PERSON, { draw: () => 0.9999 })).toContain(`data-quote="${taoQuotes.length - 1}"`);
  });

  it("waits for no stylesheet, and the stylesheet still comes for everybody", () => {
    const html = withFirstSign(shell, PERSON, { draw: () => 0 });
    const sheets = [...html.replace(/<noscript>[\s\S]*?<\/noscript>/g, "").matchAll(/<link rel="stylesheet"[^>]*>/g)].map((m) => m[0]);
    expect(sheets).toEqual(['<link rel="stylesheet" crossorigin href="/assets/index-D6c6TU0y.css" media="print" data-hub-css>']);
    expect(html).toContain('<link rel="preload" as="style" crossorigin href="/assets/index-D6c6TU0y.css">');
    // Without scripts nothing is on its way, so no seed turns for ever.
    expect(html).toContain('<noscript><style>#first-quote{display:none}</style><link rel="stylesheet" crossorigin href="/assets/index-D6c6TU0y.css"></noscript>');
    // Both of its scripts pass the page's content rules.
    expect(html.match(/<script nonce="\{\{NONCE\}\}">/g)!.length).toBe(shell.match(/<script nonce="\{\{NONCE\}\}">/g)!.length + 2);
  });

  it("is not for programs that read the page: every name the site knows, a few it doesn't, and anything that isn't opening a page", () => {
    const names = AI_READERS.source.replace(/[()]/g, "").split("|");
    expect(names.length).toBeGreaterThan(18);
    const others = ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "facebookexternalhit/1.1", "Mozilla/5.0 (compatible; Yeti/1.1)", "Mozilla/5.0 (compatible; Qwantify/2.4w)"];
    for (const reader of [...names, ...others]) expect(withFirstSign(shell, opening(reader)), reader).toBe(shell);
    expect(withFirstSign(shell, { headers: { "user-agent": "curl/8.9", accept: "*/*" } })).toBe(shell);
    expect(withFirstSign(shell, opening("Mozilla/5.0 Chrome/140", { "sec-fetch-mode": "cors" }))).toBe(shell);
    expect(withFirstSign(shell, opening("Mozilla/5.0 Chrome/140", { "sec-fetch-mode": "navigate" }))).not.toBe(shell);
  });

  it("stands half a screen below the header, and in the middle where there is none", () => {
    const placeholder = (html: string) => html.match(/<div class="loading-placeholder"[^>]*>/)![0];
    expect(placeholder(withFirstSign(shell, PERSON))).not.toContain("--head");
    expect(placeholder(withFirstSign(shell, PERSON, { bare: true }))).toContain('style="--head:0px"');
    // One screen tall: with more, an early swipe took the header away.
    expect(shell).toMatch(/\.loading-placeholder \{[^}]*min-height: 100vh;/);
    // No border for the stylesheet to take away, which shows for a frame with less motion asked for.
    expect(shell).toContain(".loading-placeholder * { border: 0 solid; }");
  });

  it("needs the shell's stylesheet and its place", () => {
    const dev = shell.replace(/<link rel="stylesheet"[^>]*>/, "");
    expect(withFirstSign(dev, PERSON)).toBe(dev);
    const other = shell.replace(/<div class="loading-placeholder"[^>]*><\/div>/, "");
    expect(withFirstSign(other, PERSON)).toBe(other);
  });
});
