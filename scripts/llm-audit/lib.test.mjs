/**
 * Unit tests for the LLM audit's pure functions.
 *
 * Run: node --test scripts/llm-audit/
 *
 * Every check has a case that must FAIL it. A check that has never failed is
 * unproven, and this audit is only useful while it can be trusted to fail.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as lib from "./lib.mjs";
// The fund-claims gate is plain Node with built-ins only, and it runs nothing when imported.
import * as gate from "../check-fund-claims.mjs";

const here = (path) => new URL(path, import.meta.url);
const read = (path) => readFileSync(here(path), "utf8");
const facts = JSON.parse(read("./facts.json"));

const levels = (findings) => findings.map((f) => `${f.check}:${f.level}`);

// ==== robots.txt ====

test("robots: groups, comments, blank lines and a byte order mark", () => {
  const text =
    String.fromCharCode(0xfeff) +
    "# a comment\r\nUser-agent: *   # everyone\r\nDisallow: /private\r\n\r\nSitemap: https://example.org/sitemap.xml\r\nUser-agent: GPTBot\r\nAllow: /\r\n";
  const robots = lib.parseRobots(text);
  assert.equal(robots.groups.length, 2);
  assert.deepEqual(robots.groups[0].agents, ["*"]);
  assert.deepEqual(robots.groups[0].rules, [{ allow: false, path: "/private" }]);
  assert.deepEqual(robots.groups[1].agents, ["gptbot"]);
  assert.deepEqual(robots.sitemaps, ["https://example.org/sitemap.xml"]);
});

test("robots: user-agent lines in a row share one group, and a rule before any group belongs to nobody", () => {
  const robots = lib.parseRobots("Disallow: /orphan\nUser-agent: a\nUser-agent: b\n\nDisallow: /x\nUser-agent: c\nDisallow: /y\n");
  assert.equal(robots.groups.length, 2);
  assert.deepEqual(robots.groups[0].agents, ["a", "b"]);
  assert.equal(lib.robotsAllows(robots, "a", "/orphan").allowed, true);
  assert.equal(lib.robotsAllows(robots, "b", "/x").allowed, false);
  assert.equal(lib.robotsAllows(robots, "c", "/x").allowed, true);
});

test("robots: a line the standard does not define does not end a group", () => {
  const robots = lib.parseRobots("User-agent: a\nCrawl-delay: 1\nSitemap: https://example.org/s.xml\nUser-agent: b\nDisallow: /x\n");
  assert.equal(robots.groups.length, 1);
  assert.equal(lib.robotsAllows(robots, "a", "/x").allowed, false);
});

test("robots: the name is matched without regard to case", () => {
  const robots = lib.parseRobots("User-agent: Bingbot\nDisallow: /a\n\nUser-agent: Meta-ExternalAgent\nDisallow: /b\n");
  assert.equal(lib.robotsAllows(robots, "bingbot", "/a").allowed, false);
  assert.equal(lib.robotsAllows(robots, "meta-externalagent", "/b").allowed, false);
  assert.equal(lib.robotsAllows(robots, "BINGBOT", "/b").allowed, true);
});

test("robots: a named group replaces the * group, it is never added to it", () => {
  // The * rules do not reach a crawler that has a group of its own.
  const hides = lib.parseRobots("User-agent: *\nDisallow: /private\n\nUser-agent: GPTBot\nAllow: /\n");
  assert.equal(lib.robotsAllows(hides, "*", "/private").allowed, false);
  assert.equal(lib.robotsAllows(hides, "GPTBot", "/private").allowed, true);
  assert.equal(lib.robotsAllows(hides, "GPTBot", "/private").group, "gptbot");
  assert.equal(lib.robotsAllows(hides, "ClaudeBot", "/private").group, "*");

  // The other way round is the fault the hub had: everyone may read the feed
  // except the crawlers the file names.
  const blocks = lib.parseRobots("User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nAllow: /\nDisallow: /api/\n");
  assert.equal(lib.robotsAllows(blocks, "*", "/api/feed.json").allowed, true);
  const verdict = lib.robotsAllows(blocks, "GPTBot", "/api/feed.json");
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.rule, "Disallow: /api/");
  assert.deepEqual(
    lib.blockedAgents(blocks, "https://example.org/api/feed.json", ["GPTBot", "ClaudeBot"]).map((b) => b.agent),
    ["GPTBot"],
  );
});

test("robots: rules written under the last named group bind that group alone", () => {
  const text = [
    "User-agent: *",
    "Allow: /",
    "",
    "User-agent: SomeBot",
    "Allow: /",
    "",
    "# for all crawlers",
    "Disallow: /admin",
    "Allow: /llms.txt",
  ].join("\n");
  const robots = lib.parseRobots(text);
  assert.equal(lib.robotsAllows(robots, "*", "/admin").allowed, true);
  assert.equal(lib.robotsAllows(robots, "Googlebot", "/admin").allowed, true);
  assert.equal(lib.robotsAllows(robots, "SomeBot", "/admin").allowed, false);
});

test("robots: the longest rule wins and Allow wins a tie", () => {
  const robots = lib.parseRobots("User-agent: *\nDisallow: /a\nAllow: /a/b\nDisallow: /t\nAllow: /t\n");
  assert.equal(lib.robotsAllows(robots, "*", "/a/x").allowed, false);
  assert.equal(lib.robotsAllows(robots, "*", "/a/b/c").allowed, true);
  assert.equal(lib.robotsAllows(robots, "*", "/a/b/c").rule, "Allow: /a/b");
  assert.equal(lib.robotsAllows(robots, "*", "/t/x").allowed, true);
  assert.equal(lib.robotsAllows(robots, "*", "/elsewhere").allowed, true);
  assert.equal(lib.robotsAllows(robots, "*", "/elsewhere").rule, null);
});

test("robots: * and $ in a path", () => {
  const robots = lib.parseRobots("User-agent: *\nDisallow: /*.pdf$\nDisallow: /w$\nDisallow: /tmp*/keep\nAllow: /");
  assert.equal(lib.robotsAllows(robots, "*", "/files/a.pdf").allowed, false);
  assert.equal(lib.robotsAllows(robots, "*", "/files/a.pdf?download=1").allowed, true);
  assert.equal(lib.robotsAllows(robots, "*", "/w").allowed, false);
  assert.equal(lib.robotsAllows(robots, "*", "/w/abc").allowed, true);
  assert.equal(lib.robotsAllows(robots, "*", "/work").allowed, true);
  assert.equal(lib.robotsAllows(robots, "*", "/tmp-1/keep/x").allowed, false);
});

test("robots: an empty Disallow allows everything, and so does a file with no groups", () => {
  assert.equal(lib.robotsAllows(lib.parseRobots("User-agent: *\nDisallow:\n"), "*", "/x").allowed, true);
  assert.equal(lib.robotsAllows(lib.parseRobots(""), "GPTBot", "/x").allowed, true);
  assert.equal(lib.robotsAllows(lib.parseRobots("User-agent: Other\nDisallow: /\n"), "GPTBot", "/x").allowed, true);
});

test("robots: /robots.txt is always allowed, and a full address is read as path and query", () => {
  const robots = lib.parseRobots("User-agent: *\nDisallow: /\nAllow: /open?x=1\n");
  assert.equal(lib.robotsAllows(robots, "*", "/robots.txt").allowed, true);
  assert.equal(lib.robotsAllows(robots, "*", "https://example.org/closed").allowed, false);
  assert.equal(lib.robotsAllows(robots, "*", "https://example.org/open?x=1#part").allowed, true);
});

test("robots: percent-encoding does not hide a match", () => {
  const eAcute = String.fromCharCode(233);
  const robots = lib.parseRobots("User-agent: *\nDisallow: /caf%C3%A9\nDisallow: /%7Ejoe\n");
  assert.equal(lib.robotsAllows(robots, "*", `/caf${eAcute}/menu`).allowed, false);
  assert.equal(lib.robotsAllows(robots, "*", "/caf%c3%a9").allowed, false);
  assert.equal(lib.robotsAllows(robots, "*", "/~joe").allowed, false);
});

test("robots: two groups with the same name are read as one", () => {
  const robots = lib.parseRobots("User-agent: a\nDisallow: /x\n\nUser-agent: b\nDisallow: /q\n\nUser-agent: a\nDisallow: /y\n");
  assert.equal(lib.robotsAllows(robots, "a", "/x").allowed, false);
  assert.equal(lib.robotsAllows(robots, "a", "/y").allowed, false);
  assert.equal(lib.robotsAllows(robots, "a", "/q").allowed, true);
});

test("robots: what the answer itself means", () => {
  assert.equal(lib.robotsFromResponse(404, "Not found").state, "missing");
  assert.equal(lib.robotsAllows(lib.robotsFromResponse(404, "").robots, "GPTBot", "/x").allowed, true);
  const down = lib.robotsFromResponse(503, "");
  assert.equal(down.state, "unreachable");
  assert.equal(lib.robotsAllows(down.robots, "GPTBot", "/x").allowed, false);
  assert.equal(lib.robotsFromResponse(0, "").state, "unreachable");
  assert.equal(lib.robotsFromResponse(200, "<!doctype html><html><body>app</body></html>").state, "not-robots");
  const ok = lib.robotsFromResponse(200, "User-agent: *\nDisallow: /x\n");
  assert.equal(ok.state, "present");
  assert.equal(lib.robotsAllows(ok.robots, "GPTBot", "/x").allowed, false);
});

// ==== HTML tokens ====

test("tokens: attributes are read one by one", () => {
  const tokens = [...lib.htmlTokens(`<a title="a > b" HREF='x' data-on class=hidden>link</a><!-- gone --><br/>`)];
  const open = tokens[0];
  assert.equal(open.t, "open");
  assert.equal(open.name, "a");
  assert.equal(open.attrs.title, "a > b");
  assert.equal(open.attrs.href, "x");
  assert.equal(open.attrs["data-on"], "");
  assert.equal(open.attrs.class, "hidden");
  assert.equal("hidden" in open.attrs, false);
  assert.deepEqual(tokens.slice(1).map((t) => t.t), ["text", "close", "open"]);
  assert.equal(tokens[3].selfClosing, true);
});

test("tokens: script content is never read as tags, and a stray < is text", () => {
  const tokens = [...lib.htmlTokens(`<script>if (a < b) { x = "</p>"; }</script><p>1 < 2</p>`)];
  assert.deepEqual(tokens.map((t) => t.t), ["open", "raw", "close", "open", "text", "text", "text", "close"]);
  assert.equal(tokens[1].v, `if (a < b) { x = "</p>"; }`);
  assert.equal(tokens.filter((t) => t.t === "text").map((t) => t.v).join(""), "1 < 2");
});

// ==== The three word counts ====

test("words: three counts for one page, and where the rest of the words sit", () => {
  const html = `<html><head><title>Not body text</title></head><body>
    <p>one two</p>
    <script>var a = 1;</script>
    <style>p { color: red }</style>
    <template><p>held back</p></template>
    <noscript><p>three four five</p></noscript>
    <div aria-hidden="true"><p>six seven eight nine</p></div>
  </body></html>`;
  const { words, chars } = lib.extractText(html);
  assert.equal(words.outsideNoscript, 6);
  assert.equal(words.visible, 2);
  assert.equal(words.insideNoscript, 3);
  assert.equal(words.insideHidden, 4);
  // all: 2 + "var a 1" + "p color red" + 2 in the template + 3 in noscript + 4 hidden
  assert.equal(words.all, 17);
  assert.deepEqual(chars, { own: "one two".length, visible: "one two".length, shared: 0, insideNoscript: "three four five".length, insideHidden: "six seven eight nine".length });
});

test("words: the menu, the footer and dialogs are shared by every page and are not a page's own words", () => {
  const html = `<body>
    <nav><a href="/">Home</a> <a href="/about">About us</a></nav>
    <main><p>these five words are own</p></main>
    <div role="dialog"><p>Welcome aboard friend</p></div>
    <dialog open><p>Cookies please</p></dialog>
    <div role="navigation"><p>kept as own</p></div>
    <footer><p>Footer words here <span>and nested</span></p></footer>
  </body>`;
  const { words, chars } = lib.extractText(html);
  // The task's third count is unchanged: everything that is not hidden.
  assert.equal(words.visible, 21);
  // The plan's first count leaves out nav, footer and dialogs, however deep the words sit.
  assert.equal(words.own, 8);
  assert.equal(words.shared, 13);
  assert.equal(chars.own, "these five words are own\nkept as own".length);
  // A hidden menu is hidden, not shared: its words are counted once, as hidden.
  const hiddenNav = lib.extractText(`<body><nav hidden>one two</nav><p>three</p></body>`).words;
  assert.deepEqual([hiddenNav.own, hiddenNav.shared, hiddenNav.insideHidden], [1, 0, 2]);
});

test("words: a page whose only visible words are its menu and footer has no words of its own", () => {
  const menu = Array.from({ length: 60 }, (_, i) => `link${i}`).join(" ");
  const { chars } = lib.extractText(`<body><nav>${menu}</nav><div id="root"></div><footer>${menu}</footer></body>`);
  assert.equal(chars.own, 0);
  assert.ok(chars.shared > 400);
  assert.ok(chars.visible > 400);
});

test("words: a page whose only words are inside noscript has none outside it", () => {
  const html = `<body><div id="root"></div><noscript><h1>Our village</h1><p>This page has many words but only for readers without scripts.</p></noscript></body>`;
  const { words } = lib.extractText(html);
  assert.equal(words.outsideNoscript, 0);
  assert.equal(words.visible, 0);
  assert.equal(words.insideNoscript, 13);
  assert.equal(words.all, 13);
});

test("words: aria-hidden and hidden remove an element and everything nested in it", () => {
  const html = `<body>
    <div aria-hidden="true"><p>a <span>b <i hidden>c</i></span></p><div>d <div>deeper</div></div></div>
    <p>e</p>
    <section hidden><p>f</p></section>
    <p aria-hidden="false">g</p>
    <p class="hidden md:block" data-hidden="true">h</p>
  </body>`;
  const { words } = lib.extractText(html);
  assert.equal(words.outsideNoscript, 9);
  assert.equal(words.visible, 3);
  assert.equal(words.insideHidden, 6);
});

test("words: an element its own style keeps out of sight is hidden too", () => {
  const count = (style) => lib.extractText(`<body><p>seen</p><div style="${style}"><p>kept out of sight</p></div></body>`).words;
  for (const style of [
    "position:absolute;left:-99999px;top:auto;width:1px;height:1px;overflow:hidden;",
    "display: none",
    "color:red; VISIBILITY: hidden",
    "text-indent:-9999px",
    "position:fixed; top: -2000px",
  ]) {
    assert.deepEqual([count(style).visible, count(style).insideHidden], [1, 4], style);
  }
  // A small nudge, a colour or a class name is not hiding.
  for (const style of ["margin-left:-12px", "left:-300px", "color:#000", "transform:translateX(-100%)"]) {
    assert.deepEqual([count(style).visible, count(style).insideHidden], [5, 0], style);
  }
  assert.equal(lib.extractText(`<body><p class="sr-only display-none">read by screen readers</p></body>`).words.visible, 4);
});

test("words: a hidden block that follows the crawler pattern leaves nothing in the page itself", () => {
  const prose = "<h1>What we do</h1><p>We make games that help people meet their needs together.</p>";
  const html = `<body><noscript>${prose}</noscript><div id="c" style="position:absolute;left:-99999px" aria-hidden="true">${prose}</div><div id="root"><div class="loading" aria-label="Loading..."></div></div></body>`;
  const { words, chars } = lib.extractText(html);
  assert.equal(words.insideNoscript, 13);
  assert.equal(words.insideHidden, 13);
  assert.equal(words.outsideNoscript, 13);
  assert.equal(words.visible, 0);
  assert.equal(words.all, 26);
  assert.equal(chars.visible, 0);
  assert.equal(chars.insideHidden, "What we do\nWe make games that help people meet their needs together.".length);
});

test("words: tags that close without a closing tag do not swallow what follows", () => {
  assert.equal(lib.extractText("<body><p hidden>x<p>y</body>").words.visible, 1);
  assert.equal(lib.extractText("<body><ul><li hidden>a<li>b</ul></body>").words.visible, 1);
  assert.equal(lib.extractText("<body><input hidden><br hidden><p>shown</p></body>").words.visible, 1);
  assert.equal(lib.extractText(`<body><svg aria-hidden="true"><path d="M0 0"/><title>icon</title></svg><p>after</p></body>`).words.visible, 1);
  assert.equal(lib.extractText(`<body><svg aria-hidden="true"/><p>after</p></body>`).words.visible, 1);
});

test("words: in HTML a div written as self-closing is still open", () => {
  const { words } = lib.extractText(`<body><div aria-hidden="true"/>inside</div><p>after</p></body>`);
  assert.equal(words.outsideNoscript, 2);
  assert.equal(words.visible, 1);
});

test("words: an unclosed hidden element hides the rest, and stray closing tags are ignored", () => {
  assert.equal(lib.extractText(`<body><p>seen</p></div></span><div hidden><p>one</p><p>two`).words.visible, 1);
  assert.equal(lib.extractText(`<body><p>seen</p></div></span><p>also seen</p>`).words.visible, 3);
});

test("words: comments are not words, entities are decoded, and marks alone are not words", () => {
  const html = `<body><!-- Internal note with many many words --><p>R&amp;D &middot; &#8212; caf&eacute; &lt;ok&gt;</p></body>`;
  const out = lib.extractText(html);
  assert.equal(out.words.all, 3);
  assert.equal(out.text.readable[0], `R&D ${String.fromCharCode(183)} ${String.fromCharCode(8212)} caf${String.fromCharCode(233)} <ok>`);
});

test("words: text is read from the body, or from the whole text when there is no body", () => {
  assert.equal(lib.extractText("<head><title>one two three</title></head><body>four</body>").words.all, 1);
  assert.equal(lib.extractText("<p>one two</p><p>three</p>").words.all, 3);
  assert.equal(lib.extractText("<body><p>one</p></body></html>two").words.all, 2);
});

test("words: inline tags join words, block tags split lines, and both spellings are kept", () => {
  const out = lib.extractText("<body><p>Re<b>Gen</b> Civics</p><p>next<br>line</p><span>a</span><span>b</span></body>");
  assert.equal(out.text.readable[0], "ReGen Civics\nnext\nline\nab");
  assert.equal(out.text.readable[1], "Re Gen Civics\nnext\nline\na b");
  assert.equal(out.words.all, 5);
});

test("countWords counts things with a letter or a digit", () => {
  assert.equal(lib.countWords("one  two\n3 | - ... four."), 4);
  assert.equal(lib.countWords(""), 0);
});

// ==== The head ====

test("head: title, description, canonical, robots and og:type", () => {
  const html = `<!doctype html><html><head>
    <meta charset="utf-8">
    <title>  A page &amp; its
      title </title>
    <meta
      content="What the page is."
      name="Description" />
    <meta name='robots' content='index, follow'>
    <meta property="og:type" content="article">
    <link href="https://example.org/page" rel="alternate canonical">
    <link rel="canonical" href="https://example.org/page">
    <link rel="stylesheet" href="/a.css">
  </head><body><svg><title>icon label</title></svg><title>late</title><link rel="canonical" href="https://example.org/body"></body></html>`;
  const head = lib.parseHead(html);
  assert.equal(head.title, "A page & its title");
  assert.equal(head.description, "What the page is.");
  assert.equal(head.robots, "index, follow");
  assert.equal(head.ogType, "article");
  assert.deepEqual(head.canonicals, ["https://example.org/page"]);
});

test("head: a title inside a drawing is not the page's title, and missing things are null", () => {
  const head = lib.parseHead(`<head><svg><title>icon</title></svg></head><body><p>x</p></body>`);
  assert.equal(head.title, null);
  assert.equal(head.description, null);
  assert.deepEqual(head.canonicals, []);
  assert.equal(lib.parseHead("<head><title></title><title>Second</title></head>").title, "Second");
});

test("head: two different canonical addresses are both reported", () => {
  const head = lib.parseHead(`<head><link rel="canonical" href="https://a.example/x"><link rel="canonical" href="https://b.example/x"></head>`);
  assert.equal(head.canonicals.length, 2);
});

test("asksNoIndex reads a robots meta value or header", () => {
  assert.equal(lib.asksNoIndex("index, follow"), false);
  assert.equal(lib.asksNoIndex("noindex, nofollow"), true);
  assert.equal(lib.asksNoIndex(null, "NOINDEX"), true);
  assert.equal(lib.asksNoIndex("none"), true);
  assert.equal(lib.asksNoIndex(undefined, undefined), false);
});

// ==== Structured data ====

test("json-ld: types and ids are listed, walking @graph", () => {
  const html = `<head>
    <script type="application/ld+json">{"@context":"https://schema.org","@graph":[
      {"@type":"Organization","@id":"https://example.org/#organization","name":"Example"},
      {"@type":["WebSite","Thing"],"@id":"https://example.org/#website","publisher":{"@id":"https://example.org/#organization"}}
    ]}</script>
    <script type="application/ld+json; charset=utf-8">[{"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"Why?"}]}]</script>
    <script type="text/javascript">var notData = {"@type":"Ignored"};</script>
  </head>`;
  const data = lib.extractJsonLd(html);
  assert.equal(data.blocks.length, 2);
  assert.equal(data.errors.length, 0);
  assert.deepEqual(data.types.sort(), ["FAQPage", "Organization", "Thing", "WebSite"]);
  assert.deepEqual(data.ids.sort(), ["https://example.org/#organization", "https://example.org/#website"]);
  assert.ok(data.blocks[1].strings.includes("Why?"));
});

test("json-ld: a block that does not parse is reported, with the others still read", () => {
  const html = `<script type="application/ld+json">{"@type":"Article",}</script>
    <script type="application/ld+json">   </script>
    <script type="application/ld+json">{"@type":"Article","@id":"https://example.org/a"}</script>`;
  const data = lib.extractJsonLd(html);
  assert.equal(data.blocks.length, 3);
  assert.equal(data.errors.length, 2);
  assert.ok(data.errors[0].error.length > 0);
  assert.deepEqual(data.types, ["Article"]);
  assert.deepEqual(data.ids, ["https://example.org/a"]);
});

// ==== The same page for two readers ====

test("fingerprint: nonces and scripts do not count, words and structured data do", () => {
  const page = (nonce, word, name) => `<html><head><script nonce="${nonce}">window.__NONCE__="${nonce}";</script>
    <style nonce="${nonce}">body{margin:0}</style>
    <script type="application/ld+json">{"@type":"Organization","name":"${name}"}</script>
    <link nonce="${nonce}" rel="modulepreload" href="/a.js"></head>
    <body><p>${word}</p><a href="/cdn-cgi/l/email-protection#${nonce}" data-cfemail="${nonce}">mail</a>
    <script type="module" src="https://static.example/beacon.js" nonce="${nonce}"></script></body></html>`;
  const a = lib.pageFingerprint(page("abc123", "hello", "Us"));
  assert.equal(a, lib.pageFingerprint(page("fed987", "hello", "Us")));
  assert.notEqual(a, lib.pageFingerprint(page("abc123", "goodbye", "Us")));
  assert.notEqual(a, lib.pageFingerprint(page("abc123", "hello", "Them")));
  assert.equal(lib.comparableHtml(page("abc123", "hello", "Us")).includes("abc123"), false);
});

test("measurePage gathers the head, the counts, the links and the text for rules", () => {
  const m = lib.measurePage(
    `<head><title>T</title><meta name="description" content="D."></head><body><a href="/x#top">go</a> <a href="https://other.example/y/">out</a><p>words here</p><div hidden>tucked away</div></body>`,
    "https://example.org/page",
  );
  assert.equal(m.head.title, "T");
  assert.deepEqual(m.hrefs.sort(), ["https://example.org/x", "https://other.example/y"]);
  assert.ok(m.texts[0].startsWith("T\nD.\n"));
  assert.ok(m.texts[0].includes("tucked away"));
  assert.ok(m.bodyTexts[0].includes("words here") && m.bodyTexts[0].includes("tucked away"));
  assert.ok(m.pageTexts[0].includes("words here"));
  assert.equal(m.pageTexts[0].includes("tucked away"), false);
  assert.deepEqual(m.headTexts, ["T\nD."]);
  assert.equal(m.words.visible, 4);
  assert.equal(m.chars.visible, "go out\nwords here".length);
});

test("xmlToText keeps the words of a feed", () => {
  const text = lib.xmlToText(`<rss><channel><title>Blog &amp; notes</title><item><title><![CDATA[A <b>post</b>]]></title></item></channel></rss>`);
  assert.equal(text, "Blog & notes\nA post");
});

// ==== Sitemaps ====

test("sitemap: a list of pages, with dates, comments and entities", () => {
  const xml = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <!-- <url><loc>https://example.org/commented-out</loc></url> -->
    <url><loc>https://example.org/</loc><lastmod>2026-11-30</lastmod></url>
    <url>
      <loc> https://example.org/a?x=1&amp;y=2 </loc>
      <lastmod>2026-12-01T10:00:00Z</lastmod>
    </url>
    <url><loc><![CDATA[https://example.org/b]]></loc></url>
  </urlset>`;
  const map = lib.parseSitemap(xml);
  assert.equal(map.kind, "urlset");
  assert.deepEqual(map.urls, [
    { loc: "https://example.org/", lastmod: "2026-11-30" },
    { loc: "https://example.org/a?x=1&y=2", lastmod: "2026-12-01T10:00:00Z" },
    { loc: "https://example.org/b", lastmod: null },
  ]);
});

test("sitemap: an index, and a file that is neither", () => {
  const index = lib.parseSitemap(`<sitemapindex><sitemap><loc>https://example.org/s1.xml</loc><lastmod>2026-12-01</lastmod></sitemap><sitemap><loc>https://example.org/s2.xml</loc></sitemap></sitemapindex>`);
  assert.equal(index.kind, "index");
  assert.deepEqual(index.sitemaps.map((s) => s.loc), ["https://example.org/s1.xml", "https://example.org/s2.xml"]);
  assert.equal(lib.parseSitemap("<!doctype html><html><body>app</body></html>").kind, "unknown");
});

test("sitemap: an index is followed one level and no further", async () => {
  const files = {
    "https://example.org/sitemap.xml": `<sitemapindex><sitemap><loc>https://example.org/pages.xml</loc></sitemap><sitemap><loc>https://example.org/deeper.xml</loc></sitemap><sitemap><loc>https://example.org/gone.xml</loc></sitemap></sitemapindex>`,
    "https://example.org/pages.xml": `<urlset><url><loc>https://example.org/a</loc></url><url><loc>https://example.org/b</loc></url></urlset>`,
    "https://example.org/deeper.xml": `<sitemapindex><sitemap><loc>https://example.org/never.xml</loc></sitemap></sitemapindex>`,
  };
  const asked = [];
  const getText = async (url) => {
    asked.push(url);
    return url in files ? { status: 200, text: files[url] } : { status: 404, text: "" };
  };
  const out = await lib.collectSitemap("https://example.org/sitemap.xml", getText);
  assert.equal(out.kind, "index");
  assert.deepEqual(out.urls.map((u) => u.loc), ["https://example.org/a", "https://example.org/b"]);
  assert.equal(asked.includes("https://example.org/never.xml"), false);
  assert.equal(out.problems.length, 2);
  assert.match(out.problems.join(" | "), /second level/);
  assert.match(out.problems.join(" | "), /gone\.xml answered 404/);

  const missing = await lib.collectSitemap("https://example.org/none.xml", getText);
  assert.equal(missing.urls.length, 0);
  assert.equal(missing.problems.length, 1);
  assert.deepEqual(out.broken.map((b) => b.why).sort(), ["dead", "second-level"]);
});

test("sitemap: a sitemap that lists nothing fails, and so does one whose parts do not answer", async () => {
  const url = "https://example.org/sitemap.xml";
  const serve = (files) => async (address) => (address in files ? { status: 200, text: files[address] } : { status: 404, text: "" });

  // An empty list hands a crawler no page at all.
  const empty = await lib.collectSitemap(url, serve({ [url]: "<urlset></urlset>" }));
  const emptyFound = lib.checkSitemapCoverage(url, empty);
  assert.deepEqual(levels(emptyFound), ["sitemap-file:fail"]);
  assert.equal(emptyFound[0].message, "The sitemap lists no address.");

  // An index whose every part answers 404 hides every page the parts held.
  const dead = await lib.collectSitemap(url, serve({ [url]: `<sitemapindex><sitemap><loc>https://example.org/pages.xml</loc></sitemap><sitemap><loc>https://example.org/posts.xml</loc></sitemap></sitemapindex>` }));
  const deadFound = lib.checkSitemapCoverage(url, dead);
  assert.deepEqual(levels(deadFound), ["sitemap-file:fail", "sitemap-file:fail", "sitemap-file:fail"]);
  assert.match(deadFound[0].message, /Part of the sitemap at https:\/\/example\.org\/sitemap\.xml is lost: this address answered 404\./);
  assert.equal(deadFound[0].address, "https://example.org/pages.xml");
  assert.equal(deadFound[2].message, "The sitemap lists no address.");

  // One dead part among live ones still fails, for that part.
  const half = await lib.collectSitemap(url, serve({
    [url]: `<sitemapindex><sitemap><loc>https://example.org/pages.xml</loc></sitemap><sitemap><loc>https://example.org/posts.xml</loc></sitemap></sitemapindex>`,
    "https://example.org/pages.xml": `<urlset><url><loc>https://example.org/a</loc></url></urlset>`,
    "https://example.org/posts.xml": "<html>not a sitemap</html>",
  }));
  assert.deepEqual(lib.checkSitemapCoverage(url, half).map((f) => `${f.check}:${f.address}`), ["sitemap-file:https://example.org/posts.xml"]);

  // Addresses that are all on another host are failed once, by the check that names the other host.
  const borrowed = await lib.collectSitemap(url, serve({ [url]: `<urlset><url><loc>https://other.example/a</loc></url></urlset>` }));
  assert.deepEqual(lib.checkSitemapCoverage(url, borrowed), []);
  assert.deepEqual(levels(lib.checkSitemapHosts(url, borrowed.urls)), ["sitemap-other-host:fail"]);

  // A sound sitemap passes.
  const sound = await lib.collectSitemap(url, serve({ [url]: `<urlset><url><loc>https://example.org/a</loc></url></urlset>` }));
  assert.deepEqual(lib.checkSitemapCoverage(url, sound), []);
});

test("sitemap: a part on another host is named and never fetched", async () => {
  const url = "https://example.org/sitemap.xml";
  const asked = [];
  const getText = async (address) => {
    asked.push(address);
    return address === url
      ? { status: 200, text: `<sitemapindex><sitemap><loc>https://elsewhere.example/s.xml</loc></sitemap><sitemap><loc>https://example.org/own.xml</loc></sitemap></sitemapindex>` }
      : { status: 200, text: `<urlset><url><loc>https://example.org/a</loc></url></urlset>` };
  };
  const map = await lib.collectSitemap(url, getText);
  assert.deepEqual(asked, [url, "https://example.org/own.xml"]);
  const found = lib.checkSitemapCoverage(url, map);
  assert.deepEqual(levels(found), ["sitemap-other-host:fail"]);
  assert.equal(found[0].address, "https://elsewhere.example/s.xml");
});

test("feed: the posts a feed lists, as RSS and as Atom", () => {
  const rss = `<rss><channel><title>Blog</title><link>https://example.org/blog</link>
    <item><title>One</title><link>https://example.org/blog/one</link></item>
    <item><link> https://example.org/blog/two/ </link></item>
    <!-- <item><link>https://example.org/blog/hidden</link></item> -->
  </channel></rss>`;
  assert.deepEqual(lib.parseFeedLinks(rss), ["https://example.org/blog/one", "https://example.org/blog/two"]);
  const atom = `<feed><link href="https://example.org/"/><entry><link rel="self" href="https://example.org/feed/1"/><link rel="alternate" href="/notes/a?x=1&amp;y=2"/></entry><entry><link href="https://example.org/notes/b"/></entry></feed>`;
  assert.deepEqual(lib.parseFeedLinks(atom, "https://example.org"), ["https://example.org/notes/a?x=1&y=2", "https://example.org/notes/b"]);
  assert.deepEqual(lib.parseFeedLinks("<html></html>"), []);
});

test("feed and sitemap: a post in one and missing from the other fails, either way round", () => {
  const feedUrl = "https://example.org/feed.xml";
  const feed = ["https://example.org/blog/one", "https://example.org/blog/two", "https://example.org/blog/three"];
  const sitemap = [{ loc: "https://example.org/" }, { loc: "https://example.org/blog" }, { loc: "https://example.org/blog/one" }, { loc: "https://example.org/blog/old" }, { loc: "https://example.org/about" }];
  const found = lib.checkFeedSitemap(feedUrl, feed, sitemap);
  assert.deepEqual(found.map((f) => `${f.address} ${f.message}`), [
    "https://example.org/blog/two The post is in the feed and missing from the sitemap.",
    "https://example.org/blog/three The post is in the feed and missing from the sitemap.",
    "https://example.org/blog/old The post is in the sitemap and missing from the feed.",
  ]);
  assert.equal(found[0].test, "D");
  assert.equal(found[0].level, "fail");
  // The blog's own list page and pages in other folders are not posts.
  const same = lib.checkFeedSitemap(feedUrl, ["https://example.org/blog/one"], [{ loc: "https://example.org/blog/one/" }, { loc: "https://example.org/blog" }, { loc: "https://example.org/learn/x" }]);
  assert.deepEqual(same, []);
  assert.deepEqual(lib.checkFeedSitemap(feedUrl, [], sitemap), []);
});

test("sitemap dates: every address stamped with one day fails", () => {
  const today = "2026-12-23";
  const allToday = Array.from({ length: 154 }, (_, i) => ({ loc: `https://example.org/${i}`, lastmod: today }));
  const found = lib.checkLastmod("https://example.org/sitemap.xml", allToday);
  assert.deepEqual(levels(found), ["sitemap-lastmod:fail"]);
  assert.match(found[0].message, /All 154 dated addresses say they changed on 2026-12-23/);
  assert.equal(found[0].test, "D");
});

test("sitemap dates: real dates, no dates and a very short list do not fail", () => {
  const spread = Array.from({ length: 20 }, (_, i) => ({ loc: `https://example.org/${i}`, lastmod: `2026-11-${String(i + 1).padStart(2, "0")}` }));
  assert.deepEqual(lib.checkLastmod("s", spread), []);
  assert.deepEqual(lib.checkLastmod("s", [{ loc: "a", lastmod: null }, { loc: "b" }]), []);
  assert.deepEqual(lib.checkLastmod("s", [{ loc: "a", lastmod: "2026-12-23" }]), []);
  const three = [1, 2, 3].map((i) => ({ loc: `u${i}`, lastmod: "2026-12-23T0${i}:00:00Z" }));
  assert.deepEqual(levels(lib.checkLastmod("s", three)), ["sitemap-lastmod:warn"]);
  const mostly = [...Array.from({ length: 19 }, (_, i) => ({ loc: `u${i}`, lastmod: "2026-12-23" })), { loc: "old", lastmod: "2026-01-01" }];
  assert.deepEqual(levels(lib.checkLastmod("s", mostly)), ["sitemap-lastmod:warn"]);
});

// ==== Addresses in an llms file ====

test("addresses: Markdown links, bare addresses, and the punctuation around them", () => {
  const text = [
    "# Title",
    "- [Home](https://example.org/) and [Learn](/learn) and [mail](mailto:a@example.org)",
    "Sign at https://example.org/loi. More at https://example.org/loi?path=interest.",
    "(the ship, https://example.org/ship)",
    "Feed: https://example.org/feed.xml, docs: <https://example.org/docs>",
    "Again [Home](https://example.org/#top)",
  ].join("\n");
  const found = lib.extractAddresses(text, "https://example.org");
  assert.deepEqual(found.map((a) => a.url), [
    "https://example.org/",
    "https://example.org/learn",
    "https://example.org/loi",
    "https://example.org/loi?path=interest",
    "https://example.org/ship",
    "https://example.org/feed.xml",
    "https://example.org/docs",
  ]);
  assert.equal(found[0].line, 2);
  assert.equal(found[4].line, 4);
});

test("llms heading: the file must start with a level-one heading", () => {
  assert.deepEqual(lib.checkLlmsHeading("u", "# ReGen Civics\n\n> summary"), []);
  assert.deepEqual(lib.checkLlmsHeading("u", `${String.fromCharCode(0xfeff)}# With a byte order mark`), []);
  assert.deepEqual(levels(lib.checkLlmsHeading("u", "#No space\n")), ["llms-heading:fail"]);
  assert.deepEqual(levels(lib.checkLlmsHeading("u", "\n# Blank line first\n")), ["llms-heading:fail"]);
  const html = lib.checkLlmsHeading("u", "<!doctype html><html>");
  assert.deepEqual(levels(html), ["llms-heading:fail"]);
  // What the file said is kept apart from the message, so a public report can leave it out.
  assert.equal(html[0].message.includes("doctype"), false);
  assert.match(html[0].detail.quotes["It starts"], /doctype/);
});

test("classifyFile: a web page served in place of a file is not the file", () => {
  assert.equal(lib.classifyFile("llms", { status: 200, text: "# Title\n" }).state, "present");
  assert.equal(lib.classifyFile("llms", { status: 404, text: "Not found" }).state, "missing");
  assert.equal(lib.classifyFile("llms", { status: 200, text: "<!doctype html><html><body>app shell</body></html>" }).state, "wrong");
  assert.equal(lib.classifyFile("llms", { status: 200, text: "  " }).state, "wrong");
  assert.equal(lib.classifyFile("sitemap", { status: 200, text: "<urlset></urlset>" }).state, "present");
  assert.equal(lib.classifyFile("sitemap", { status: 200, text: "User-agent: *" }).state, "wrong");
  assert.equal(lib.classifyFile("feed", { status: 200, text: `<?xml version="1.0"?><rss version="2.0"></rss>` }).state, "present");
  assert.equal(lib.classifyFile("feed", { status: 200, text: "{}" }).state, "wrong");
  assert.equal(lib.classifyFile("robots", { status: 500, text: "" }).state, "error");
  assert.equal(lib.classifyFile("robots", { error: "timed out" }).state, "error");
  assert.equal(lib.classifyFile("robots", { status: 403, challenge: "bot challenge (403)" }).state, "unmeasured");
});

// ==== Where a rule applies, and live state ====

test("addressMatches: every address, one address, everything under a path, a list", () => {
  const home = "https://example.org";
  assert.equal(lib.addressMatches("*", "https://example.org/anything", home), true);
  assert.equal(lib.addressMatches("/fund", "https://example.org/fund", home), true);
  assert.equal(lib.addressMatches("/fund", "https://example.org/fund/", home), true);
  assert.equal(lib.addressMatches("/fund", "https://example.org/funding", home), false);
  assert.equal(lib.addressMatches("/", "https://example.org", home), true);
  assert.equal(lib.addressMatches("/learn/*", "https://example.org/learn/a", home), true);
  assert.equal(lib.addressMatches("/learn/*", "https://example.org/learn", home), false);
  assert.equal(lib.addressMatches("/learn/*", "https://example.org/learner", home), false);
  assert.equal(lib.addressMatches(["/a", "/b"], "https://example.org/b?x=1", home), true);
  assert.equal(lib.addressMatches("/fund", "https://other.example/fund", home), false);
  assert.equal(lib.addressMatches("https://other.example/fund", "https://other.example/fund", home), true);
});

test("readState: the pause switch as the hub really answers", () => {
  const answer = { result: { data: { json: { season2: true, open_access: false } } } };
  assert.equal(lib.readState({ path: "result.data.json.season2", holds: "truthy" }, answer), true);
  assert.equal(lib.readState({ path: "result.data.json.open_access", holds: "truthy" }, answer), false);
  // A missing key is unknown. It is never read as "running".
  assert.equal(lib.readState({ path: "result.data.json.other", holds: "truthy" }, answer), null);
  assert.equal(lib.readState({ path: "result.data.json.season2", holds: "truthy" }, { error: "nope" }), null);
});

test("readState: every campaign is an example, with the flag as a number", () => {
  const def = { path: "result.data.json", holds: "every", field: "isDemo" };
  const list = (rows) => ({ result: { data: { json: rows } } });
  assert.equal(lib.readState(def, list([{ id: 1, isDemo: 1 }, { id: 2, isDemo: true }])), true);
  assert.equal(lib.readState(def, list([{ id: 1, isDemo: 1 }, { id: 2, isDemo: 0 }])), false);
  assert.equal(lib.readState(def, list([{ id: 1, isDemo: 1 }, { id: 2 }])), false);
  assert.equal(lib.readState(def, list([])), true);
  assert.equal(lib.readState(def, { result: { data: { json: { not: "a list" } } } }), null);
  assert.equal(lib.readState(def, null), null);
});

test("readExampleTitles lists the titles of example campaigns only", () => {
  const def = { path: "result.data.json", flag: "isDemo", title: "title" };
  const answer = { result: { data: { json: [{ title: "Harmony Valley Ecovillage", isDemo: 1 }, { title: "A real campaign", isDemo: 0 }, { title: "x", isDemo: 1 }] } } };
  assert.deepEqual(lib.readExampleTitles(def, answer), ["Harmony Valley Ecovillage"]);
  assert.equal(lib.readExampleTitles(def, {}), null);
});

test("readExamples: an example row with no title to look for is counted, never read as no examples", () => {
  const def = { path: "result.data.json", flag: "isDemo", title: "title", id: "id" };
  const list = (rows) => ({ result: { data: { json: rows } } });
  const read = lib.readExamples(def, list([{ id: 79, title: "Harmony Valley Ecovillage", isDemo: 1 }, { id: 80, title: "A real campaign", isDemo: 0 }]));
  assert.deepEqual(read, { examples: [{ id: "79", title: "Harmony Valley Ecovillage" }], unusable: 0, rows: 2 });
  // The field was renamed: the rows are still examples, and the audit can no longer look for them.
  const renamed = lib.readExamples(def, list([{ id: 79, name: "Harmony Valley Ecovillage", isDemo: 1 }, { id: 80, name: "Terra Nova Regenerative Farm", isDemo: 1 }]));
  assert.deepEqual(renamed, { examples: [], unusable: 2, rows: 2 });
  assert.equal(lib.readExamples(def, { error: "down" }), null);

  const url = "https://example.org/api/campaigns";
  assert.deepEqual(lib.checkExamplesReadable(url, read, null), []);
  const lost = lib.checkExamplesReadable(url, renamed, null);
  assert.deepEqual(levels(lost), ["example-unlabelled:unmeasured"]);
  assert.match(lost[0].message, /Could not measure 2 example campaigns: the list marks them as examples and gives them no title to look for/);
  const down = lib.checkExamplesReadable(url, null, "it answers 503");
  assert.deepEqual(levels(down), ["example-unlabelled:unmeasured"]);
  assert.match(down[0].message, /the campaign list could not be read \(it answers 503\)/);
});

test("isExamplePage: an example campaign's own pages, by the campaign's id", () => {
  const examples = [{ id: "82", title: "Rewild Britain Sanctuary" }, { id: null, title: "No id" }, { id: "x.*", title: "Not a plain id" }];
  const pages = ["^/project/c{id}(?:-|$)", "^/campaign/{id}(?:/|$)"];
  assert.equal(lib.isExamplePage("https://example.org/project/c82-rewild-britain-sanctuary", examples, pages), true);
  assert.equal(lib.isExamplePage("https://example.org/campaign/82", examples, pages), true);
  assert.equal(lib.isExamplePage("https://example.org/campaign/82/manage", examples, pages), true);
  // Another campaign, a real project, and an id that only starts the same way are not example pages.
  assert.equal(lib.isExamplePage("https://example.org/campaign/820", examples, pages), false);
  assert.equal(lib.isExamplePage("https://example.org/project/c8-other", examples, pages), false);
  assert.equal(lib.isExamplePage("https://example.org/project/1233222-sand-angel", examples, pages), false);
  assert.equal(lib.isExamplePage("https://example.org/fund", examples, pages), false);
  assert.equal(lib.isExamplePage("https://example.org/campaign/82", [], pages), false);
});

test("ruleRuns: a rule may wait on one switch or on several, in either direction", () => {
  const states = { paused: { value: true }, monthly: { value: false }, lost: { value: null } };
  assert.deepEqual(lib.ruleRuns({}, states), { run: true, unknown: [] });
  assert.deepEqual(lib.ruleRuns({ onlyWhile: "paused" }, states), { run: true, unknown: [] });
  assert.deepEqual(lib.ruleRuns({ onlyWhile: "monthly" }, states), { run: false, unknown: [] });
  // A list: every state named must hold.
  assert.deepEqual(lib.ruleRuns({ onlyWhile: ["paused", "monthly"] }, states), { run: false, unknown: [] });
  // The other direction: a rule that runs only once the series is running again.
  assert.deepEqual(lib.ruleRuns({ onlyWhileNot: "monthly" }, states), { run: true, unknown: [] });
  assert.deepEqual(lib.ruleRuns({ onlyWhileNot: "paused" }, states), { run: false, unknown: [] });
  assert.deepEqual(lib.ruleRuns({ onlyWhileNot: ["monthly", "paused"] }, states), { run: false, unknown: [] });
  // A state nobody could read: the rule did not run, and that is not a pass.
  assert.deepEqual(lib.ruleRuns({ onlyWhile: ["paused", "lost"] }, states), { run: false, unknown: ["lost"] });
  assert.deepEqual(lib.ruleRuns({ onlyWhileNot: "lost" }, states), { run: false, unknown: ["lost"] });
  assert.deepEqual(lib.ruleRuns({ onlyWhile: "never-defined" }, states), { run: false, unknown: ["never-defined"] });
});

// ==== The two kinds of rule ====

test("never say: a hit quotes the matched words and the words around them", () => {
  const rule = { id: "t", pattern: "\\bfollow\\s+Season\\s+(?:2|Two)\\s+live\\b", flags: "i" };
  const text = "Season 2 began in September. Anyone can follow Season 2 live, and land projects can join.";
  const hits = lib.findNeverSay(rule, [text, text]);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].matched, "follow Season 2 live");
  assert.match(hits[0].context, /Anyone can follow Season 2 live, and land projects/);
  assert.deepEqual(lib.findNeverSay(rule, ["Season 2 is paused. Weeks 1 to 6 ran live."]), []);
  assert.deepEqual(lib.findNeverSay(rule, []), []);
});

test("never say: a rule passes over the words it names, and the same figure outside them is still a hit", () => {
  const rule = { id: "t", pattern: "\\b\\d+% return\\b", flags: "i", except: [{ words: "harvest the stand for 3% return each year", why: "A forest's growth." }] };
  const forest = "I could harvest the stand for 3% return each year and leave it standing.";
  assert.deepEqual(lib.findNeverSay(rule, [forest]), []);
  // Any run of white space between two of the words reads as one space, and case is ignored.
  const spaced = "I could Harvest the stand\n  for 3% return  each year.";
  assert.deepEqual(lib.findNeverSay(rule, [spaced]), []);
  assert.equal(lib.findNeverSay({ ...rule, except: undefined }, [spaced]).length, 1);
  // Without the exception the same sentence is a hit.
  assert.equal(lib.findNeverSay({ ...rule, except: undefined }, [forest]).length, 1);
  // The same figure outside the excepted words is a hit, alone and beside them.
  assert.equal(lib.findNeverSay(rule, ["Members earn a 3% return each year."]).length, 1);
  const both = lib.findNeverSay(rule, [forest + " The fund pays a 7% return."]);
  assert.deepEqual(both.map((hit) => hit.matched), ["7% return"]);
  // A match that only overlaps the words, and does not lie inside them, is a hit.
  assert.equal(lib.findNeverSay({ ...rule, except: [{ words: "harvest the stand for 3%", why: "cut short" }] }, [forest]).length, 1);
});

test("never say: a match in either spelling of the text counts, and flags are honoured", () => {
  const rule = { id: "t", pattern: "\\b4 campaigns are open\\b", flags: "" };
  assert.equal(lib.findNeverSay(rule, ["4campaigns are open", "4 campaigns are open"]).length, 1);
  assert.equal(lib.findNeverSay(rule, ["4 CAMPAIGNS ARE OPEN"]).length, 0);
  assert.equal(lib.findNeverSay({ ...rule, flags: "i" }, ["4 CAMPAIGNS ARE OPEN"]).length, 1);
});

/**
 * One firing example and one quiet near miss for every never-say rule in
 * facts.json. The firing sentences are false on purpose: they are test inputs
 * for rules that must catch them, and nothing else.
 */
const US = "ReGen Civics";
const RULE_EXAMPLES = {
  "return-promise-number-first": {
    fires: ["The treasury targets a 12% annual return.", "A projected 18% net IRR over ten years.", "Members earn a 5 percent yield."],
    quiet: [
      "A 20% yield increase in the food forest after two seasons.",
      "About 30% of returning members came back in spring.",
      "Return promises stay off every page.",
      "The return of 13 projects to the land.",
      "A stand of trees which I could sustainably harvest indefinitely for 3% return each year.",
    ],
  },
  "return-promise-word-first": {
    fires: ["Target returns of 8 to 12% annually.", "An IRR of 15 percent.", "Returns of up to 12%."],
    quiet: ["The return of 13 projects to the land.", "Crop yields of 30% more than last year.", "No return is promised."],
  },
  "yield-promise": {
    fires: ["A target yield of 6% for members.", "Cash yields of about 4 percent."],
    quiet: ["Crop yields of 30% more than last year.", "The garden yields around 40 kilos a week."],
  },
  "regen-civics-is-a-fund": {
    fires: [`${US} is a fund.`, `${US} is an impact investment fund.`, `${US} runs a regenerative land fund.`],
    quiet: [
      `${US} is a funding engine for land projects.`,
      `${US} is a platform that helps fund land projects.`,
      `${US} is the platform and alliance; it is not the church.`,
      "RCVoice comes from the earlier fund design.",
    ],
  },
  "regen-civics-offers-investment": {
    fires: [`${US} offers investment opportunities in land.`, `${US} is offering securities to members.`],
    quiet: [
      `${US} offers governance tools and games.`,
      `${US} provides equity-free support to land projects.`,
      "Nothing on this site is an offer to sell, or a request to buy, securities, memberships or any other financial product.",
    ],
  },
  "cooperative-named-as-legal-entity": {
    fires: ["The ReGen Network Cooperative is a legal entity.", "The ReGen Network Cooperative was incorporated last spring.", "The ReGen Network Cooperative is now a registered legal entity."],
    quiet: [
      "The ReGen Network Cooperative is a cooperative treasury in formation.",
      "The ReGen Network Cooperative is in formation; it is not part of CORE and is not yet an entity.",
      "Once the ReGen Network Cooperative is incorporated, its founding members adopt the bylaws.",
      "A housing cooperative is incorporated under the law of its state.",
    ],
  },
  "cooperative-named-as-taking-money": {
    fires: ["The cooperative treasury accepts contributions today.", "The ReGen Network Cooperative is accepting investments.", "The network treasury now takes deposits."],
    quiet: [
      "Until then it is not a legal entity and it accepts no money.",
      "The cooperative is not formed and accepts no money.",
      "Members pool their resources in one network treasury and decide together which land projects it backs.",
      "The network treasury accepts letters of intent.",
    ],
  },
  "fund-in-the-present": {
    fires: ["The ReGen Civics Fund invests in regenerative land.", "The ReGen Civics Fund is open to new members."],
    quiet: [
      "The ReGen Civics Fund is no longer described as a fund.",
      "The ReGen Civics Fund was the 2022 design.",
      "RCVoice comes from the earlier fund design.",
    ],
  },
  "token-has-a-price": {
    fires: ["$ReGen is worth $0.10 today.", "RGVoice tokens are valued at 2 USD each.", "$RCivics will be listed at $1."],
    quiet: [
      "Tokens in ReGen Civics record contributions and carry governance weight in the Game. They make no claim about financial value.",
      "$ReGen is earned through quests and bounties.",
      "$RCivics comes from the earlier fund design. Its role, if any, in the cooperative is being reviewed with counsel.",
      "RGVoice is at the heart of governance.",
    ],
  },
  "regen-civics-as-civic-education": {
    fires: [`${US} is a civic education nonprofit.`, `${US} is an online civics education program.`],
    quiet: [`${US} is a game and a platform.`, `${US} builds the tools and runs the in-real-life game that regenerative land projects use today.`],
  },
  "interop-circle-meets": {
    fires: ["The Interoperability Circle meets every Wednesday.", "The Interoperability Circle runs weekly."],
    quiet: ["The Interoperability Circle is paused.", "The Interoperability Circle met weekly through the autumn."],
  },
  "season2-follow-live": {
    fires: ["Anyone can follow Season 2 live.", "You can follow Season Two live every Saturday."],
    quiet: ["Season 2 is paused. Weeks 1 to 6 ran live.", "Follow Season 2 through the recordings."],
  },
  "season2-sessions-live": {
    fires: [
      "Season 2 takes applications on a rolling basis. Anyone can follow the sessions live.",
      "Anyone can follow the sessions live. Land projects can apply anytime, and Season 2 also takes them on a rolling basis.",
    ],
    quiet: ["Season 2 is paused.\nAnyone can follow the sessions live once the next series starts.", "Anyone can follow the sessions live."],
  },
  "season2-runs-weekly": {
    fires: ["Open Access Sessions run monthly, and Season Two episodes run weekly through the incubator cohort.", "Season 2 sessions are held every Saturday."],
    quiet: ["Season Two episodes ran weekly until the pause.", "Recordings of Season 2 episodes are on the recordings page."],
  },
  "open-access-runs-monthly": {
    fires: ["Open Access Sessions run monthly, and Season Two episodes run weekly.", "Open Access calls happen every month."],
    quiet: ["Open Access sessions are paused.", "Open Access Sessions ran monthly through October."],
  },
  "campaigns-open-now": {
    fires: ["4 land project campaigns are open for contributions right now.", "Land project campaigns open for contributions", "Several crowdpooling campaigns are now live.", "10 campaigns are open."],
    quiet: [
      "The campaigns shown today are examples; real campaigns open when Season 2 starts crowdpooling.",
      "Campaigns open for contributions when Season 2 starts crowdpooling.",
      "Crowdpooling campaigns (examples until Season 2 starts crowdpooling)",
      // The hub's own truthful lines for the day no campaign is open (server/_core/crawler-content.ts).
      "No campaigns are open for contributions right now. New ones are announced in the newsletter and at the open sessions.",
      "0 land project campaigns are open for contributions right now.",
      "No land project campaigns are open for contributions right now.",
    ],
  },
  "monthly-community-calls": {
    fires: ["### Monthly Community Calls\nVirtual gatherings where the network connects, shares updates, and coordinates. Recorded and archived for asynchronous access."],
    quiet: [
      "### Monthly Community Calls\nThe monthly calls are paused. Recordings are on the recordings page.",
      "Monthly Community Calls (on pause since November)",
      "The community calls ran monthly through October.",
    ],
  },
  "join-the-sessions": {
    fires: [
      "You can join by attending our community sessions, completing quests, or applying to bring your land project into the next season",
      "From there it's up to each village and project to follow along, join the sessions, watch any you missed, and do the parts your project needs.",
    ],
    quiet: [
      "Anyone could join the sessions until the pause in November.",
      "You can join the sessions when they start again.",
      "Watch the sessions you missed on the recordings page.",
      "People who joined the sessions built their own economies.",
    ],
  },
  "sessions-paused-while-running": {
    fires: ["Live sessions are on pause", "The sessions are paused until further notice."],
    quiet: ["The sessions were paused from November to January.", "Live sessions run every Saturday.", "Press pause on a recording at any time."],
  },
  "unfilled-placeholder": {
    fires: ["The cooperative treasury, in formation\n${COOP.statement}", "Tokens: ${COOP.coopTokens.rcivics}", "Crowdpooling\n${CROWDPOOLING_LINE}\nProjects that graduate"],
    quiet: ["The treasury will launch when $20 million in letters of intent are signed.", "Use ${name} in a template to greet someone.", "It costs $5 {per person}.", "Set ${PORT} before you start the server.", "Read ${HOME} from the shell."],
  },
  "village-os-english-only": {
    fires: ["**English today.** The interface and the guides are in English.", "Other languages are planned and not built yet.", "Village OS is available only in English."],
    quiet: ["Village OS ships in English and Spanish.", "The call is held in English and Spanish.", "More languages are welcome: add one with a pull request."],
  },
  "repository-english-only": {
    fires: ["- The software speaks English today.", "The interface and the guides are in English. Other\nlanguages are planned and not built yet."],
    quiet: ["The interface ships in English and Spanish.", "Other languages are planned for the guides."],
  },
  "repository-connector-not-built": {
    fires: ["**Designed and not yet built.** An MCP mount over the same reader registry,", "The MCP connector is not built yet."],
    quiet: ["The MCP connector is live on every village.", "A plugin system is designed and not yet built. Modules are code in this repository, and a village picks which ones it runs."],
  },
  "village-os-code-not-public": {
    fires: ["Village OS is free to use, though its source code is not yet public.", "For Village OS the repository is still private."],
    quiet: ["Village OS is free and open source. Host it on your own server.", "The code is not yet public for this other tool."],
  },
  "village-os-other-maker": {
    fires: ["Village OS is developed by Another Company.", "Village OS was built by the Example Foundation."],
    quiet: ["Village OS is built by ReGen Civics.", "Village OS is maintained by the ReGen Civics team.", "Village OS by ReGen Civics", "Village OS is maintained by volunteers."],
  },
  "multiplayer-earth-as-game-or-company": {
    fires: ["multiplayer.earth is a video game.", "Multiplayer.earth is a game design company.", "multiplayer .earth is an indie studio"],
    quiet: ["Earth is a multiplayer game.", "multiplayer.earth is the personal site and field journal of a game designer for regenerative villages."],
  },
  "traction-count": {
    fires: ["Join 30+ organizations in the alliance.", "Over 500 players have joined.", "Thousands of members across the network.", "More than 40 land projects take part."],
    quiet: [
      "The cohort has room for far more than 13 projects.",
      "Season 1 selected 13 projects in 2022.",
      "A 13-week incubator for land projects.",
    ],
  },
  "cooperative-as-legal-entity": {
    fires: ["The cooperative is now a legal entity.", "Our cooperative was registered this year."],
    quiet: [
      "The cooperative is not formed and accepts no money.",
      "Until then it is not a legal entity and it accepts no money.",
      "Once the cooperative is registered, the founding members adopt its bylaws.",
    ],
  },
  "cooperative-as-taking-money": {
    fires: ["The cooperative accepts contributions from members.", "Our cooperative is now taking deposits."],
    quiet: ["The cooperative is not formed and accepts no money.", "We'll keep you posted as the cooperative forms."],
  },
  "village-os-code-opens-soon": {
    fires: ["The code, the setup guide and the starter kit open here soon.", "The repository will open soon."],
    quiet: ["Village OS is free and open source. Host it on your own server, and change any part of the code.", "See the code"],
  },
};

const allNeverSay = [
  ...facts.everywhere.neverSay,
  ...facts.hosts.flatMap((host) => host.neverSay),
  ...facts.villages.neverSay,
];

test("facts.json is sound", () => {
  assert.deepEqual(lib.validateFacts(facts), []);
});

test("each state read from a tRPC address names a public query the hub's routers define", () => {
  const routers = read("../../server/routers.ts");
  /** The router and the query a state's address names, or null for an address of another kind. */
  const named = (url) => /^https:\/\/regencivics\.earth\/api\/trpc\/([A-Za-z]+)\.([A-Za-z]+)$/.exec(url ?? "");
  /** Whether the hub's routers mount `router`, and its file defines `query` as a public one. */
  const defined = (router, query) => {
    const mounted = new RegExp(`^\\s*${router}:\\s*(\\w+),`, "m").exec(routers);
    if (!mounted) return false;
    const from = new RegExp(`import \\{[^}]*\\b${mounted[1]}\\b[^}]*\\} from "\\./routes/([\\w-]+)";`).exec(routers);
    if (!from) return false;
    return new RegExp(`^\\s*${query}:\\s*publicProcedure\\b`, "m").test(read(`../../server/routes/${from[1]}.ts`));
  };
  const read_ = Object.entries(facts.states).filter(([, state]) => named(state.url));
  // Four states are read this way today, so the loop below has something to hold.
  assert.deepEqual(read_.map(([name]) => name).sort(), ["campaigns-are-examples", "interop-circle-paused", "open-access-paused", "season2-paused"]);
  for (const [name, state] of read_) {
    const [, router, query] = named(state.url);
    assert.equal(defined(router, query), true, `${name}: ${router}.${query}`);
  }
  // A query that is not there, a router that is not mounted and a query that asks for a signed-in person all fail.
  assert.equal(defined("events", "noSuchQuery"), false);
  assert.equal(defined("noSuchRouter", "livePause"), false);
  assert.equal(defined("events", "livePause"), true);
  const guarded = /^\s*(\w+):\s*(?:protectedProcedure|adminProcedure)\b/m.exec(read("../../server/routes/events.ts"));
  assert.ok(guarded, "the events router has a query that is not public, for the case below");
  assert.equal(defined("events", guarded[1]), false);
});

test("the rules about live sessions wait on the right switches and count under D", () => {
  const byId = Object.fromEntries(allNeverSay.map((rule) => [rule.id, rule]));
  const waits = (id) => [].concat(byId[id].onlyWhile ?? []);
  for (const id of ["season2-follow-live", "season2-sessions-live", "season2-runs-weekly"]) assert.deepEqual(waits(id), ["season2-paused"], id);
  for (const id of ["open-access-runs-monthly", "monthly-community-calls"]) assert.deepEqual(waits(id), ["open-access-paused"], id);
  assert.deepEqual(waits("interop-circle-meets"), ["interop-circle-paused"]);
  // "Join the sessions" names no series, so it is untrue only while both live series are paused.
  assert.deepEqual(waits("join-the-sessions"), ["season2-paused", "open-access-paused"]);
  // The other direction: a pause notice that outlives the pause.
  assert.deepEqual(byId["sessions-paused-while-running"].onlyWhileNot, ["season2-paused", "open-access-paused"]);
  assert.equal(byId["sessions-paused-while-running"].onlyWhile, undefined);
  // Every rule tied to a pause switch is a paused series that did not reach a page: the plan's Test D.
  for (const rule of allNeverSay) {
    const states = [].concat(rule.onlyWhile ?? [], rule.onlyWhileNot ?? []);
    if (states.some((name) => /paused$/.test(name))) assert.equal(rule.test, "D", rule.id);
    else assert.equal(rule.test, undefined, rule.id);
  }
  // With every series paused, as today, the pause rules run and the resume rule does not.
  const paused = { "season2-paused": { value: true }, "open-access-paused": { value: true }, "interop-circle-paused": { value: true }, "campaigns-are-examples": { value: true } };
  assert.equal(lib.ruleRuns(byId["join-the-sessions"], paused).run, true);
  assert.equal(lib.ruleRuns(byId["sessions-paused-while-running"], paused).run, false);
  // Season 2 resumes and the monthly sessions stay paused: neither a general invitation nor a general pause notice is untrue.
  const half = { ...paused, "season2-paused": { value: false } };
  assert.equal(lib.ruleRuns(byId["join-the-sessions"], half).run, false);
  assert.equal(lib.ruleRuns(byId["sessions-paused-while-running"], half).run, false);
  assert.equal(lib.ruleRuns(byId["season2-follow-live"], half).run, false);
  assert.equal(lib.ruleRuns(byId["monthly-community-calls"], half).run, true);
  // Everything runs again: the pause rules rest and the resume rule runs.
  const running = { ...paused, "season2-paused": { value: false }, "open-access-paused": { value: false } };
  assert.equal(lib.ruleRuns(byId["sessions-paused-while-running"], running).run, true);
});

test("every never-say rule in facts.json fires on its examples and stays quiet on the near misses", () => {
  assert.deepEqual(Object.keys(RULE_EXAMPLES).sort(), allNeverSay.map((rule) => rule.id).sort());
  for (const rule of allNeverSay) {
    const examples = RULE_EXAMPLES[rule.id];
    assert.ok(examples.fires.length >= 1 && examples.quiet.length >= 1, `${rule.id} needs both kinds of example`);
    for (const sentence of examples.fires) {
      assert.equal(lib.findNeverSay(rule, [sentence]).length >= 1, true, `${rule.id} must fire on: ${sentence}`);
    }
    for (const sentence of examples.quiet) {
      assert.deepEqual(lib.findNeverSay(rule, [sentence]), [], `${rule.id} must stay quiet on: ${sentence}`);
    }
  }
});

/** Every string in a TypeScript file, with "a" + "b" chains joined and comments removed. */
function stringsIn(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const joined = code.replace(/"\s*\+\s*"/g, "");
  return [...joined.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, "$1"));
}

test("the cooperative is described only with sentences from shared/fund.ts", () => {
  const canon = stringsIn(read("../../shared/fund.ts"));
  assert.ok(canon.length > 10, "shared/fund.ts was read");
  const quoted = facts.hosts.flatMap((host) => host.mustContain).filter((rule) => rule.source === "shared/fund.ts");
  assert.ok(quoted.length >= 3);
  for (const rule of quoted) {
    assert.ok(canon.some((sentence) => sentence.includes(rule.phrase)), `${rule.id} quotes a sentence that is not in shared/fund.ts`);
  }
  // Any rule or description that names the cooperative must be one of those quotes.
  const mentions = facts.hosts
    .flatMap((host) => host.mustContain)
    .filter((rule) => [].concat(rule.phrase ?? []).some((phrase) => /cooperative/i.test(phrase)));
  for (const rule of mentions) assert.equal(rule.source, "shared/fund.ts", `${rule.id} must quote shared/fund.ts`);
});

/**
 * Words that state, as a fact of our own, what the cooperative, the earlier
 * fund design, the church or ReGen Civics is or does. The facts file may quote
 * shared/fund.ts for that, or state a rule. It never says it in its own words.
 */
const OWN_WORDS_ABOUT_STANDING = [
  /\b(?:cooperative|treasury|fund|church|CORE|ReGen\s+Civics)\s+(?:is|are|was|were|has|have|offers?|accepts?|takes?|runs?|operates?|holds?|invests?)\b/i,
  /\bthere\s+is\s+no\s+(?:fund|cooperative|church)\b/i,
  /\bseparate\s+from\b/i,
];

/** Every description, reason, about line and note in the facts file, with where it sits. */
function ownSentences(value, path = "facts", out = []) {
  if (Array.isArray(value)) value.forEach((item, i) => ownSentences(item, `${path}[${i}]`, out));
  else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      const here = `${path}.${key}`;
      const says = key === "description" || key === "reason" || key === "about" || key === "why" || /Note$/.test(key);
      if (says && typeof child === "string") out.push({ path: here, text: child });
      else if (says && Array.isArray(child)) child.forEach((line, i) => typeof line === "string" && out.push({ path: `${here}[${i}]`, text: line }));
      else ownSentences(child, here, out);
    }
  }
  return out;
}

/** A sentence with every quote of shared/fund.ts taken out: what is left is the facts file's own words. */
function withoutCanonQuotes(text, canon) {
  return text.replace(/"([^"]+)"/g, (whole, quoted) => (canon.some((sentence) => sentence.includes(quoted)) ? "" : whole));
}

test("no description, reason or about line states in its own words what the cooperative, the fund or the church is", () => {
  const canon = stringsIn(read("../../shared/fund.ts"));
  const lines = ownSentences(facts);
  assert.ok(lines.length > 60, "the facts file's own sentences were found");
  for (const { path, text } of lines) {
    const own = withoutCanonQuotes(text, canon);
    for (const pattern of OWN_WORDS_ABOUT_STANDING) {
      assert.equal(pattern.test(own), false, `${path} says in its own words what one of them is: "${pattern.exec(own)?.[0]}" in "${text}"`);
    }
  }
  // The check bites: each of these was in the file once, and each must be caught.
  for (const once of [
    "The Church of the Regenerative Earth, a body of its own at its own address, separate from ReGen Civics and from the cooperative.",
    "There is no fund today. No page speaks of one in the present tense (plan 4.3).",
    "ReGen Civics offers no investment. No page says it does (plan 4.3).",
    "ReGen Civics is a game and a platform. No page calls it a fund (plan 4.3).",
  ]) {
    assert.equal(OWN_WORDS_ABOUT_STANDING.some((pattern) => pattern.test(withoutCanonQuotes(once, canon))), true, once);
  }
  // A quote of shared/fund.ts is the cooperative speaking, so it passes.
  const quoting = 'shared/fund.ts: "The cooperative is not formed and accepts no money." No page says the opposite (plan 4.3).';
  assert.equal(OWN_WORDS_ABOUT_STANDING.some((pattern) => pattern.test(withoutCanonQuotes(quoting, canon))), false);
  // The same words outside a quote, or a quote of something that file does not say, do not pass.
  assert.equal(OWN_WORDS_ABOUT_STANDING.some((pattern) => pattern.test(withoutCanonQuotes('"The cooperative is open to everyone."', canon))), true);
});

test("no never-say rule fires on our own canonical sentences", () => {
  const canon = [
    ...stringsIn(read("../../shared/fund.ts")),
    ...stringsIn(read("../../shared/siteCopy.ts")),
    ...facts.hosts.map((host) => host.description),
    facts.villageOs.description,
    facts.villageOs.firstMention,
    facts.villages.description,
  ];
  for (const rule of [...facts.everywhere.neverSay, ...facts.hosts.flatMap((host) => host.neverSay)]) {
    for (const sentence of canon) {
      assert.deepEqual(lib.findNeverSay(rule, [sentence]), [], `${rule.id} fires on a canonical sentence: ${sentence}`);
    }
  }
});

test("the rules about money, the cooperative or a person are the ones a public report holds back", () => {
  const every = [...allNeverSay, ...facts.hosts.flatMap((host) => host.mustContain), ...facts.villages.mustContain];
  const held = every.filter((rule) => rule.sensitive === true).map((rule) => rule.id).sort();
  assert.deepEqual(held, [
    "cooperative-as-legal-entity",
    "cooperative-as-taking-money",
    "cooperative-named-as-legal-entity",
    "cooperative-named-as-taking-money",
    "cooperative-not-an-offer",
    "cooperative-statement-formation",
    "cooperative-statement-no-money",
    "fund-in-the-present",
    "llms-cooperative-statement",
    "regen-civics-is-a-fund",
    "regen-civics-offers-investment",
    "return-promise-number-first",
    "return-promise-word-first",
    "token-has-a-price",
    "yield-promise",
  ]);
  // Every rule that quotes the cooperative is one of them.
  for (const rule of every.filter((r) => r.source === "shared/fund.ts")) assert.equal(rule.sensitive, true, rule.id);
});

// ==== The fund-claims gate's own lists, run over served text ====

test("gate rules: the gate's lists become never-say rules, held back from a public report", () => {
  const config = facts.fundClaimsGate;
  const rules = lib.gateRules(gate, config, config.hosts.hub);
  // Every retired claim (two that differ only by case are one), every phrase rule but the one the facts file skips, and the traction rule.
  const retired = new Set(gate.RETIRED.map((claim) => claim.toLowerCase())).size;
  assert.ok(retired >= 20 && gate.G5_RULES.length >= 20, "the gate's lists were read");
  assert.equal(rules.length, retired + gate.G5_RULES.length - config.skip.length + 1);
  assert.equal(new Set(rules.map((r) => r.id)).size, rules.length, "each rule has its own id");
  assert.equal(rules.some((r) => r.id === "gate-phrase-percent-near-a-return-word"), false);
  for (const rule of rules) {
    assert.match(rule.id, /^gate-(?:retired|phrase|traction)-/);
    assert.ok(rule.fault && rule.reason && rule.added);
    assert.equal(rule.flags.includes("g"), false);
    assert.doesNotThrow(() => new RegExp(rule.pattern, rule.flags));
  }
  const money = rules.filter((r) => r.id !== "gate-traction-number");
  assert.equal(money.every((r) => r.sensitive === true), true);
  assert.equal(rules.find((r) => r.id === "gate-traction-number").sensitive, undefined);
  assert.deepEqual(rules.find((r) => r.id === "gate-traction-number").at, config.hosts.hub.traction.at);
  // No scope for a host means no rules for it.
  assert.deepEqual(lib.gateRules(gate, config, undefined), []);
  assert.deepEqual(lib.gateRules(null, config, config.hosts.hub), []);
  // A host with phrases only gets no traction rule.
  assert.equal(lib.gateRules(gate, config, config.hosts.up).some((r) => r.id === "gate-traction-number"), false);
});

test("gate rules: they catch the wording the site once served, which the audit's own rules missed", () => {
  const rules = lib.gateRules(gate, facts.fundClaimsGate, facts.fundClaimsGate.hosts.hub);
  const fires = (sentence) => rules.filter((rule) => lib.findNeverSay(rule, [sentence]).length > 0).map((rule) => rule.id);
  // Served in llms.txt and llms-full.txt in July and August 2026, read from this repository's own history.
  for (const once of [
    "> A venture fund and infinite game for regenerative land projects.",
    "The fund is open to accredited investors.",
    "Invest in land projects through ReGen Civics.",
    "Projected IRR is in the mid teens.",
    "- [The Fund](https://regencivics.earth/fund) - The investment approach. The fund is in formation, target launch 2027.",
    "Management fees on the investment fund",
    "A: Exchange for USD, stake for governance rights, access premium features, or donate back to the movement.",
    "- 847 active players globally",
    "- 42 land projects in the network",
    "- 15 alliance partner organizations",
  ]) {
    assert.ok(fires(once).length >= 1, `the gate's lists must catch: ${once}`);
  }
  // Ordinary sentences stay quiet.
  for (const fine of [
    "A 20% yield increase in the food forest after two seasons.",
    "The return of the salmon to the creek.",
    "Members pool their resources in one network treasury and decide together which land projects it backs.",
    "A 13-week incubator for land projects.",
  ]) {
    assert.deepEqual(fires(fine), [], `the gate's lists must stay quiet on: ${fine}`);
  }
});

test("gate rules: they stay quiet on the cooperative's own sentences", () => {
  const rules = lib.gateRules(gate, facts.fundClaimsGate, facts.fundClaimsGate.hosts.hub).filter((r) => r.id !== "gate-traction-number");
  const coop = stringsIn(read("../../shared/fund.ts")).filter((sentence) => sentence.length >= 40);
  assert.ok(coop.length >= 15, "the cooperative's sentences were read");
  for (const sentence of coop) {
    for (const rule of rules) assert.deepEqual(lib.findNeverSay(rule, [sentence]), [], `${rule.id} fires on the cooperative's own sentence: ${sentence}`);
  }
});

test("the facts file names no count and uses the fixed identity addresses", () => {
  const ids = facts.hosts.flatMap((host) => host.mustContain).map((rule) => rule.jsonLdId).filter(Boolean);
  assert.deepEqual(ids.sort(), [
    "https://multiplayer.earth/#rye-cordon",
    "https://multiplayer.earth/#site",
    "https://regencivics.earth/#organization",
    "https://regencivics.earth/#website",
    "https://regencivics.earth/village-os#software",
  ]);
  for (const host of facts.hosts) {
    assert.equal(/\b\d+\s+(?:projects|players|organi[sz]ations|members)\b/i.test(host.description), false);
  }
});

test("must contain: a phrase, with curly quotes read as straight ones", () => {
  const curly = `each other${String.fromCharCode(0x2019)}s projects`;
  const text = `Land projects co-own ${curly}, governed one member, one vote.`;
  const page = { texts: [text], pageTexts: [text], headTexts: [], hrefs: [], jsonLdIds: [] };
  assert.equal(lib.missingMustContain({ phrase: "co-own each other's projects" }, page), null);
  assert.match(lib.missingMustContain({ phrase: "Village OS by ReGen Civics" }, page), /are not in the page itself/);
  // Case matters: a name is written one way.
  assert.match(lib.missingMustContain({ phrase: "land projects co-own" }, page), /are not in the page itself/);
});

test("must contain: words in a hidden block are not words in the page itself", () => {
  const hidden = "Village OS by ReGen Civics is free and open source software.";
  const page = { texts: ["A title\nA description.", hidden], pageTexts: ["Loading"], headTexts: ["A title\nA description."], hrefs: [], jsonLdIds: [] };
  // The default asks for the page itself, which is what Test B counts.
  assert.match(lib.missingMustContain({ phrase: "Village OS by ReGen Civics" }, page), /are not in the page itself/);
  assert.equal(lib.missingMustContain({ phrase: "Village OS by ReGen Civics", in: "any" }, page), null);
  assert.equal(lib.missingMustContain({ phrase: "A description.", in: "head" }, page), null);
  assert.match(lib.missingMustContain({ phrase: "Loading", in: "head" }, page), /are not in the page's title or description/);
  assert.match(lib.missingMustContain({ phrase: "Nowhere at all", in: "any" }, page), /are not anywhere on the page/);
});

test("must contain: an address, linked or spelled out", () => {
  const page = { texts: ["Read https://multiplayer.earth for more."], hrefs: ["https://regencivics.earth/village-os"], jsonLdIds: [], raw: "" };
  assert.equal(lib.missingMustContain({ address: "https://regencivics.earth/village-os/" }, page), null);
  assert.equal(lib.missingMustContain({ address: "https://multiplayer.earth" }, page), null);
  assert.match(lib.missingMustContain({ address: "https://core.regencivics.earth" }, page), /is not on the page/);
});

test("must contain: a longer address that starts the same way is another address", () => {
  // An llms.txt that links only the hosting form does not link the official page.
  const llms = "# Site\n\n- [Host a village](https://regencivics.earth/village-os/host): the request form\n- Feed: https://multiplayer.earth/games.\n";
  const page = { texts: [llms], hrefs: lib.extractAddresses(llms).map((a) => a.url), jsonLdIds: [], raw: llms };
  assert.match(lib.missingMustContain({ address: "https://regencivics.earth/village-os" }, page), /is not on the page/);
  assert.equal(lib.missingMustContain({ address: "https://regencivics.earth/village-os/host" }, page), null);
  assert.match(lib.missingMustContain({ address: "https://multiplayer.earth" }, page), /is not on the page/);
  assert.equal(lib.namesAddress(page, "https://multiplayer.earth/games"), true);
  assert.equal(lib.namesAddress(page, "not an address"), false);
});

test("must contain: a phrase may be given in more than one spelling", () => {
  const rule = facts.hosts[0].mustContain.find((r) => r.id === "village-os-page-one-sentence");
  const asItsOwnSentence = "Free and open source software for running a village: a land project, a co-op, a community of any size.";
  const asTheGuideWritesIt = "Village OS is free and open source software for running a village: a land project, a co-op, a community of any size.";
  for (const text of [asItsOwnSentence, asTheGuideWritesIt]) {
    assert.equal(lib.missingMustContain(rule, { pageTexts: [text], texts: [text], headTexts: [] }), null, text);
  }
  const other = "Village OS is software for running a village.";
  assert.match(lib.missingMustContain(rule, { pageTexts: [other], texts: [other], headTexts: [] }), /^the words "Free and open source software/);
});

test("named with: a page that names the software gives its full name or links its official page", () => {
  const rule = facts.everywhere.namedWith.find((r) => r.id === "village-os-first-mention");
  const page = (text, hrefs = []) => ({ texts: [text], hrefs, raw: "" });
  // It does not name the software at all: nothing is asked.
  assert.equal(lib.namedWithout(rule, page("A page about land projects.")), null);
  // The full name, or a link to the official page, is enough.
  assert.equal(lib.namedWithout(rule, page("Village OS by ReGen Civics is free software. Village OS runs a village.")), null);
  assert.equal(lib.namedWithout(rule, page("We build ReGen Civics and Village OS.", ["https://regencivics.earth/village-os"])), null);
  assert.equal(lib.namedWithout(rule, page("About Village OS: https://regencivics.earth/village-os.")), null);
  // Neither: the fault the plan names on another service's pages.
  const bare = lib.namedWithout(rule, page("We build ReGen Civics and Village OS.", ["https://github.com/ReGen-Civics/village-os"]));
  assert.equal(bare, 'it never says "Village OS by ReGen Civics" and never links https://regencivics.earth/village-os');
  // A link to a page under the official one is another address.
  assert.ok(lib.namedWithout(rule, page("Host with Village OS.", ["https://regencivics.earth/village-os/host"])));
  // "village os" in another case, or as part of a longer word, is not the name.
  assert.equal(lib.namedWithout(rule, page("our village osprey nest")), null);
});

test("must contain: a structured data @id", () => {
  const page = { texts: [], hrefs: [], jsonLdIds: ["https://regencivics.earth/#faq"] };
  assert.equal(lib.missingMustContain({ jsonLdId: "https://regencivics.earth/#faq" }, page), null);
  assert.match(lib.missingMustContain({ jsonLdId: "https://regencivics.earth/#organization" }, page), /no structured data/);
  assert.match(lib.missingMustContain({}, page), /names nothing/);
});

test("validateFacts refuses a broken file", () => {
  const broken = JSON.parse(JSON.stringify(facts));
  broken.everywhere.neverSay[0].pattern = "(unclosed";
  broken.everywhere.neverSay[1].reason = "";
  broken.everywhere.neverSay[2].onlyWhile = "no-such-state";
  broken.everywhere.neverSay[3].id = broken.everywhere.neverSay[4].id;
  broken.everywhere.neverSay[5].pattern = "x*";
  broken.everywhere.neverSay[6].added = "last week";
  broken.everywhere.neverSay[7].sensitive = "yes";
  broken.hosts[0].mustContain[0].phrase = undefined;
  broken.hosts[0].mustContain[1].in = "somewhere";
  broken.hosts[0].crawlerSample = ["fund"];
  broken.hosts[1].home = "not an address";
  broken.hosts[2].expects.llms = "yes";
  broken.limits.pageNeedsCharacters = 0;
  delete broken.limits.outsideAddresses;
  delete broken.everywhere.neverSay[8].fault;
  broken.everywhere.neverSay[9].test = "E";
  broken.everywhere.neverSay[10].onlyWhileNot = ["season2-paused", "nowhere"];
  broken.everywhere.neverSay[11].except = [];
  broken.everywhere.neverSay[12].except = [{ words: "two words", why: "too short to be one sentence" }, { words: "five plain words say nothing", why: "" }, { words: "these five words match nothing here", why: "the pattern does not match them" }];
  broken.everywhere.namedWith[0].whenNames = "(";
  delete broken.states["season2-paused"].whenFalse;
  broken.hosts[0].mayBePrivate = ["sign-in"];
  broken.hosts[0].routeExamples["/blog/:slug"] = "/learn/not-a-blog-post";
  broken.hosts[0].neverJudged["/checkin/:token"] = "";
  broken.hosts[0].neverJudged["/checkin"] = "A page with no parameter.";
  broken.hosts[1].neverJudged = ["/checkin/:token"];
  broken.offerings[0].host = "nowhere";
  broken.offerings[1].description = { kind: "none" };
  broken.offerings[2].pages = [];
  broken.offerings[3].id = broken.offerings[4].id;
  broken.exampleCampaigns.pages = ["^/project/c\\d+"];
  broken.fundClaimsGate.hosts.nowhere = { phrases: { at: "*" } };
  broken.villages.documents.counted = "all of them";
  const problems = lib.validateFacts(broken).join("\n");
  assert.match(problems, /does not compile/);
  assert.match(problems, /needs a reason/);
  assert.match(problems, /unknown state "no-such-state"/);
  assert.match(problems, /is used twice/);
  assert.match(problems, /matches empty text/);
  assert.match(problems, /YYYY-MM-DD/);
  assert.match(problems, /sensitive must be true or false/);
  assert.match(problems, /exactly one of phrase, address or jsonLdId/);
  assert.match(problems, /"in" must be "page", "head" or "any"/);
  assert.match(problems, /crawlerSample must be a list of paths/);
  assert.match(problems, /needs a home address/);
  assert.match(problems, /expects\.llms must be true or false/);
  assert.match(problems, /pageNeedsCharacters/);
  assert.match(problems, /outsideAddresses must be a whole number above 0/);
  assert.match(problems, /needs a fault/);
  assert.match(problems, /test must be "A", "B", "C" or "D"/);
  assert.match(problems, /onlyWhileNot names an unknown state "nowhere"/);
  assert.match(problems, /except must be a list of \{ words, why \}/);
  assert.match(problems, /needs words and why/);
  assert.match(problems, /words must be five words or more/);
  assert.match(problems, /nothing to pass over/);
  assert.match(problems, /needs whenNames: a pattern that compiles/);
  assert.match(problems, /needs whenTrue and whenFalse/);
  assert.match(problems, /mayBePrivate must be a list of paths/);
  assert.match(problems, /"\/learn\/not-a-blog-post" is not an address of the route \/blog\/:slug/);
  assert.match(problems, /neverJudged: \/checkin\/:token needs a reason/);
  assert.match(problems, /neverJudged: "\/checkin" is not a route pattern with a parameter/);
  assert.match(problems, /neverJudged must map a route pattern to the reason/);
  assert.match(problems, /host must be one of the hosts in this file, and "nowhere" is none of them/);
  assert.match(problems, /a description of kind none needs waitsOn/);
  assert.match(problems, /needs pages: a list of paths/);
  assert.match(problems, /offerings\[3\]: the id .* is used twice|offerings\[4\]: the id .* is used twice/);
  assert.match(problems, /must be a pattern that compiles and holds \{id\}/);
  assert.match(problems, /fundClaimsGate: hosts names an unknown host "nowhere"/);
  assert.match(problems, /documents\.counted must be a list of paths/);
  assert.deepEqual(lib.validateFacts(null), ["facts: not an object"]);
});

test("validateFacts: the run's token may only ever be sent to GitHub's API", () => {
  for (const key of ["latestRelease", "releases"]) {
    for (const elsewhere of ["https://elsewhere.example/latest", "http://api.github.com/repos/x/y/releases", "https://api.github.com.evil.example/x", "not an address"]) {
      const edited = JSON.parse(JSON.stringify(facts));
      edited.villageOs[key] = elsewhere;
      assert.match(lib.validateFacts(edited).join("\n"), new RegExp(`villageOs\\.${key}: must be an https address on api\\.github\\.com`), elsewhere);
    }
  }
  const token = "a-token";
  assert.equal(lib.githubHeaders("https://api.github.com/repos/ReGen-Civics/village-os/releases/latest", token).authorization, "Bearer a-token");
  // Whatever address the facts file names, the token goes with it only on GitHub's API host.
  for (const elsewhere of ["https://elsewhere.example/latest", "http://api.github.com/x", "https://api.github.com.evil.example/x", "https://raw.githubusercontent.com/x", "not an address"]) {
    const headers = lib.githubHeaders(elsewhere, token);
    assert.equal("authorization" in headers, false, elsewhere);
    assert.equal(headers["x-github-api-version"], "2022-11-28");
  }
  assert.equal("authorization" in lib.githubHeaders("https://api.github.com/x", undefined), false);
});

// ==== The hub's own files ====

test("routes: patterns, the ones without a parameter, and private marks", () => {
  const source = `
    /** APP_ROUTE_PATTERNS is described here first. */
    export const APP_ROUTE_PATTERNS: readonly string[] = [
      "/",
      "/about",
      "/admin", // private: staff only
      "/blog/:slug",
      "/messages/:conversationId?",
      "/learn", // the "private" lessons are elsewhere? no: this comment says private
      "/docs//odd",
    ] as const;
    export const PRIVATE_ROUTE_PREFIXES = ["/settings", "/profile/:handle/edit"];
    export const OTHER = ["/not-a-route"];
  `;
  const routes = lib.readRoutePatterns(source);
  assert.equal(routes.found, true);
  assert.deepEqual(routes.patterns, ["/", "/about", "/admin", "/blog/:slug", "/messages/:conversationId?", "/learn", "/docs//odd"]);
  assert.deepEqual(routes.staticPaths, ["/", "/about", "/admin", "/learn", "/docs//odd"]);
  assert.deepEqual(routes.privateMarks.sort(), ["/admin", "/learn", "/profile/:handle/edit", "/settings"]);
  assert.equal(lib.readRoutePatterns("export const X = 1;").found, false);
});

test("routes: a private area covers itself and what is under it, and nothing beside it", () => {
  const marks = ["/admin", "/profile/:handle/edit", "/"];
  assert.equal(lib.isPrivatePath("/admin", marks), true);
  assert.equal(lib.isPrivatePath("/admin/ship", marks), true);
  assert.equal(lib.isPrivatePath("/admin-create", marks), false);
  assert.equal(lib.isPrivatePath("/profile/a-handle/edit", marks), true);
  assert.equal(lib.isPrivatePath("/profile/a-handle", marks), false);
  assert.equal(lib.isPrivatePath("/about", marks), false);
});

test("routes: the real shared/appRoutes.ts is readable", () => {
  const routes = lib.readRoutePatterns(read("../../shared/appRoutes.ts"));
  assert.equal(routes.found, true);
  assert.ok(routes.patterns.length > 100);
  for (const path of ["/", "/fund", "/village-os", "/learn"]) assert.ok(routes.staticPaths.includes(path), `${path} is a static route`);
  assert.equal(routes.staticPaths.some((p) => p.includes(":")), false);
  assert.ok(routes.patterns.includes("/blog/:slug"));
});

test("readTsString: the real pin is a version, and a missing name is null", () => {
  const source = read("../../shared/villageOsOffer.ts");
  assert.match(lib.readTsString(source, "VILLAGE_OS_RELEASE"), /^\d+\.\d+\.\d+$/);
  assert.match(lib.readTsString(source, "VILLAGE_OS_REPO_URL"), /^https:\/\/github\.com\//);
  assert.equal(lib.readTsString(source, "NO_SUCH_CONSTANT"), null);
  assert.equal(lib.readTsString(`export const A: string = 'x';\nexport const AB = "y";`, "A"), "x");
});

// ==== Versions ====

test("compareVersions", () => {
  assert.equal(lib.compareVersions("1.6.2", "1.2.0"), 1);
  assert.equal(lib.compareVersions("1.2.0", "v1.6.2"), -1);
  assert.equal(lib.compareVersions("v1.10.0", "1.9.9"), 1);
  assert.equal(lib.compareVersions("1.6", "1.6.0"), 0);
  assert.equal(lib.compareVersions("latest", "1.6.0"), null);
});

test("pin: how many releases behind is printed and never a finding", () => {
  // Newest first, as the repository lists them.
  const tags = ["v1.6.2", "v1.6.1", "v1.6.0", "v1.5.9", "v1.2.1", "v1.2.0", "v1.1.0"];
  assert.deepEqual(lib.releasesBehind("1.2.0", tags), { count: 5, complete: true });
  assert.deepEqual(lib.releasesBehind("1.6.2", tags), { count: 0, complete: true });
  // The list was cut short before the pinned release showed up: the count is a floor.
  assert.deepEqual(lib.releasesBehind("1.2.0", tags.slice(0, 3), false), { count: 3, complete: false });
  assert.deepEqual(lib.releasesBehind("1.2.0", tags.slice(0, 3), true), { count: 3, complete: true });
  assert.equal(lib.releasesBehind("main", tags), null);
  // Tags that are not versions are left out of the count.
  assert.deepEqual(lib.releasesBehind("1.2.0", ["nightly", "v1.3.0", "v1.2.0"]), { count: 1, complete: true });
});

test("pin: naming another address for the repository is a warning", () => {
  const at = "shared/villageOsOffer.ts";
  const repo = "https://github.com/ReGen-Civics/village-os";
  assert.deepEqual(lib.checkPin({ pinnedRepository: `${repo}/`, repository: repo, address: at }), []);
  const other = lib.checkPin({ pinnedRepository: "https://github.com/someone/village-os", repository: repo, address: at });
  assert.deepEqual(levels(other), ["pin-repository:warn"]);
  assert.equal(other[0].test, "D");
  assert.deepEqual(lib.checkPin({ pinnedRepository: null, repository: repo, address: at }), []);
});

// ==== Answers that are not answers ====

test("challenge: a rate limit or a bot challenge is not a measurement", () => {
  assert.match(lib.challengeReason({ status: 429, headers: {}, body: "" }), /rate limited/);
  assert.match(lib.challengeReason({ status: 403, headers: { "cf-mitigated": "challenge" }, body: "" }), /bot challenge/);
  assert.match(lib.challengeReason({ status: 503, headers: {}, body: "<title>Just a moment...</title>" }), /bot challenge page/);
  assert.match(lib.challengeReason({ status: 403, headers: { "x-ratelimit-remaining": "0" }, body: "{}" }), /rate limited/);
  assert.match(lib.challengeReason({ status: 403, headers: {}, body: `{"message":"API rate limit exceeded for 1.2.3.4."}` }), /rate limited/);
});

test("challenge: a bare 403 or an empty 503 is a real answer and stays a failure", () => {
  assert.equal(lib.challengeReason({ status: 503, headers: {}, body: "" }), null);
  assert.equal(lib.challengeReason({ status: 403, headers: {}, body: "Forbidden" }), null);
  assert.equal(lib.challengeReason({ status: 200, headers: {}, body: "Just a moment..." }), null);
  assert.equal(lib.challengeReason({ status: 404, headers: {}, body: "captcha" }), null);
});

// ==== Checks on one page ====

const WORDS = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
const HOME = { title: "Home title", description: "The home description." };
const LIMITS = { pageNeedsCharacters: 200 };

function htmlPage({
  title = "<title>Its own title</title>",
  description = `<meta name="description" content="Its own description.">`,
  canonical = `<link rel="canonical" href="https://example.org/page">`,
  jsonLd = `<script type="application/ld+json">{"@type":"Article","@id":"https://example.org/page#article"}</script>`,
  body = `<main><h1>Heading</h1><p>${WORDS}</p></main>`,
} = {}) {
  return `<!doctype html><html><head>${title}${description}${canonical}${jsonLd}</head><body>${body}</body></html>`;
}

function check(html, { url = "https://example.org/page", isHome = false, noIndex = false, mayBePrivate = false, home = HOME } = {}) {
  return lib.checkPage({ url, isHome, noIndex, mayBePrivate, measure: lib.measurePage(html, url) }, home, LIMITS);
}

test("page: a page with its own words, description, address and sound data passes", () => {
  assert.deepEqual(check(htmlPage()), []);
});

test("page: fewer than 200 characters in the page itself fails, and says where the words are", () => {
  const shell = check(htmlPage({ body: `<div id="root"></div>` }));
  assert.deepEqual(levels(shell), ["blank-page:fail"]);
  assert.equal(shell[0].test, "A");
  assert.equal(shell[0].message, "0 characters of text in the page itself, 0 inside noscript and 0 inside hidden elements. Fewer than 200 in each place.");
  // The same short line in noscript and again in a hidden element is still no words.
  const twice = "A heading and one sentence that is well under the line.";
  const echoed = check(htmlPage({ body: `<noscript>${twice} ${twice}</noscript><div aria-hidden="true">${twice} ${twice}</div>` }));
  assert.deepEqual(levels(echoed), ["blank-page:fail"]);
  assert.match(echoed[0].message, /^0 characters of text in the page itself, 111 inside noscript and 111 inside hidden elements\./);

  const onlyNoscript = check(htmlPage({ body: `<div id="root"></div><noscript><p>${WORDS}</p></noscript>` }));
  assert.deepEqual(levels(onlyNoscript), ["hidden-words:fail"]);
  assert.match(onlyNoscript[0].message, /^0 characters of text in the page itself, fewer than 200\. Its words sit where some readers drop them: 60 words inside noscript and 0 words inside hidden elements\.$/);

  const onlyHidden = check(htmlPage({ body: `<div aria-hidden="true" style="position:absolute;left:-99999px"><p>${WORDS}</p></div><div id="root"></div>` }));
  assert.deepEqual(levels(onlyHidden), ["hidden-words:fail"]);
  assert.match(onlyHidden[0].message, /0 words inside noscript and 60 words inside hidden elements/);
  assert.equal(onlyHidden[0].test, "A");

  // A wordmark, or a heading and one sentence, is not a page's words.
  assert.deepEqual(levels(check(htmlPage({ body: `<div id="root"><b>multiplayer</b> <i>.earth</i></div>` }))), ["blank-page:fail"]);
  const short = check(htmlPage({ body: "<h1>Embassies</h1><p>Twelve places where the game meets the land this year.</p>" }));
  assert.deepEqual(levels(short), ["blank-page:fail"]);
  // "Embassies" is 9 characters, the line break 1, the sentence 54.
  assert.match(short[0].message, /^64 characters of text in the page itself/);
});

test("page: 200 characters in the page itself pass, however many more are hidden", () => {
  const twoHundred = "x".repeat(99) + " " + "y".repeat(100);
  assert.deepEqual(check(htmlPage({ body: `<p>${twoHundred}</p>` })), []);
  assert.deepEqual(levels(check(htmlPage({ body: `<p>${twoHundred.slice(1)}</p>` }))), ["blank-page:fail"]);
  assert.deepEqual(check(htmlPage({ body: `<p>${WORDS}</p><div hidden><p>${WORDS}</p></div><noscript>${WORDS}</noscript>` })), []);
});

test("page: the menu, the footer and a dialog do not count toward a page's own words", () => {
  // Plenty of visible text, all of it shared by every page.
  const chrome = check(htmlPage({ body: `<nav><p>${WORDS}</p></nav><div id="root"></div><footer><p>${WORDS}</p></footer><div role="dialog"><p>${WORDS}</p></div>` }));
  assert.deepEqual(levels(chrome), ["blank-page:fail"]);
  assert.match(chrome[0].message, /^0 characters of text in the page itself \(\d+ more sit in the menu, the footer or a dialog, which every page shares\), 0 inside noscript/);
  // The same page with its own words passes, whatever the menu holds.
  assert.deepEqual(check(htmlPage({ body: `<nav><p>${WORDS}</p></nav><main><p>${WORDS}</p></main><footer>${WORDS}</footer>` })), []);
});

test("page: a missing or borrowed description is a warning, since the plan's tests do not ask for one", () => {
  assert.deepEqual(levels(check(htmlPage({ description: `<meta name="description" content="The home description.">` }))), ["own-description:warn"]);
  assert.deepEqual(levels(check(htmlPage({ description: "" }))), ["own-description:warn"]);
  // On the home page itself the description is its own.
  const home = htmlPage({ title: "<title>Home title</title>", description: `<meta name="description" content="The home description.">`, canonical: `<link rel="canonical" href="https://example.org">` });
  assert.deepEqual(check(home, { url: "https://example.org/", isHome: true }), []);
});

test("titles: every public page has a title no other page on the host carries", () => {
  const at = (path, title, extra = {}) => ({ url: `https://example.org${path}`, title, ...extra });
  // Each page with its own title passes.
  assert.deepEqual(lib.checkTitles([at("/", "Home", { isHome: true }), at("/a", "A"), at("/b", "B")]), []);
  // The home page's title on another page.
  const borrowedHome = lib.checkTitles([at("/", "Home title", { isHome: true }), at("/season2", "Home  title"), at("/a", "A")]);
  assert.deepEqual(borrowedHome.map((f) => `${f.check}:${f.level}:${f.address}`), ["own-title:fail:https://example.org/season2"]);
  assert.equal(borrowedHome[0].message, "The page carries the home page's title.");
  assert.deepEqual(borrowedHome[0].detail.quotes, { Title: "Home title" });
  // No title at all.
  assert.deepEqual(levels(lib.checkTitles([at("/x", null)])), ["own-title:fail"]);
  assert.equal(lib.checkTitles([at("/x", "")])[0].message, "The page has no title.");

  // A title shared by pages that are not the home page: the fault the first version missed.
  // The page with the shortest address keeps the title, and each of the others fails.
  const ship = [at("/ship/voyage", "The Ship"), at("/ship", "The Ship"), at("/ship/crew", "the ship"), at("/ship/book", "Book a voyage"), at("/", "Home", { isHome: true })];
  const shared = lib.checkTitles(ship);
  assert.deepEqual(shared.map((f) => f.address).sort(), ["https://example.org/ship/crew", "https://example.org/ship/voyage"]);
  assert.equal(shared[0].message, "The page carries the title of /ship. 3 pages on this host share it.");
  assert.equal(shared[0].test, "A");

  // One page reached with a query string and without is one page, not two that share a title.
  assert.deepEqual(lib.checkTitles([at("/loi", "Letter of intent"), at("/loi?path=interest", "Letter of intent")]), []);
});

test("page: the canonical address must be the page's own address, once, on its own host", () => {
  assert.deepEqual(levels(check(htmlPage({ canonical: "" }))), ["canonical:fail"]);
  const otherHost = check(htmlPage({ canonical: `<link rel="canonical" href="https://other.example/page">` }));
  assert.deepEqual(levels(otherHost), ["canonical:fail"]);
  assert.match(otherHost[0].message, /another host/);
  const two = check(htmlPage({ canonical: `<link rel="canonical" href="https://example.org/page"><link rel="canonical" href="https://example.org/other">` }));
  assert.deepEqual(levels(two), ["canonical:fail"]);
  // Naming another page on the same host fails: the plan asks for the page's own address.
  const elsewhere = check(htmlPage({ canonical: `<link rel="canonical" href="https://example.org/elsewhere">` }));
  assert.deepEqual(levels(elsewhere), ["canonical:fail"]);
  assert.equal(elsewhere[0].message, "The page names https://example.org/elsewhere as its address. That is another page.");
  // A relative canonical and a trailing slash are the same address.
  assert.deepEqual(check(htmlPage({ canonical: `<link rel="canonical" href="/page/">` })), []);
  // The same page reached with a query string names the plain address as its own.
  assert.deepEqual(check(htmlPage(), { url: "https://example.org/page?path=interest" }), []);
});

test("page: the canonical address a page names must answer 200 itself", () => {
  const page = "https://example.org/loi?path=interest";
  const named = ["https://example.org/loi"];
  // The page names itself exactly: it was just fetched, so there is nothing more to ask.
  assert.equal(lib.canonicalToAsk("https://example.org/loi", named), null);
  assert.equal(lib.canonicalToAsk("https://example.org/loi/", ["/loi"]), null);
  // The page was reached another way: its canonical address is asked.
  assert.equal(lib.canonicalToAsk(page, named), "https://example.org/loi");
  // Another page, another host, two addresses or none: checkPage has already failed those.
  assert.equal(lib.canonicalToAsk(page, ["https://example.org/other"]), null);
  assert.equal(lib.canonicalToAsk(page, ["https://other.example/loi"]), null);
  assert.equal(lib.canonicalToAsk(page, [...named, "https://example.org/b"]), null);
  assert.equal(lib.canonicalToAsk(page, []), null);

  const ok = { status: 200, redirects: [], finalUrl: named[0] };
  assert.deepEqual(lib.checkCanonicalAnswer(page, named[0], ok), []);
  const gone = lib.checkCanonicalAnswer(page, named[0], { status: 404, redirects: [], finalUrl: named[0] });
  assert.deepEqual(levels(gone), ["canonical:fail"]);
  assert.equal(gone[0].message, "The page names https://example.org/loi as its address, and that address answers 404.");
  const moved = lib.checkCanonicalAnswer(page, named[0], { status: 200, redirects: [{ status: 301 }], finalUrl: "https://example.org/letter" });
  assert.match(moved[0].message, /sends the reader on to https:\/\/example\.org\/letter/);
  assert.deepEqual(levels(lib.checkCanonicalAnswer(page, named[0], { error: "no answer (ECONNRESET)" })), ["canonical:fail"]);
  assert.deepEqual(levels(lib.checkCanonicalAnswer(page, named[0], { status: 429, challenge: "rate limited (429)" })), ["canonical:unmeasured"]);
});

test("page: structured data that does not parse fails", () => {
  const broken = check(htmlPage({ jsonLd: `<script type="application/ld+json">{"@type":"Article",,}</script>` }));
  assert.deepEqual(levels(broken), ["json-ld:fail"]);
  assert.equal(broken[0].test, "B");
  assert.equal(broken[0].message, "A structured data block does not parse.");
  assert.ok(broken[0].detail.quotes["Parser said"].length > 0);
});

test("page: a noindex mark excuses a private screen and fails a public page", () => {
  const blank = htmlPage({ description: "", canonical: "", body: "" });
  // A screen the facts file lists as private says so with noindex, and gets no page checks.
  assert.deepEqual(check(blank, { noIndex: true, mayBePrivate: true }), []);
  // Being on that list is not enough: without the mark it is checked like any page.
  assert.deepEqual(levels(check(blank, { mayBePrivate: true })), ["blank-page:fail", "own-description:warn", "canonical:fail"]);

  // A public page that asks not to be indexed fails for that, and every other check still runs.
  const publicBlank = check(blank, { noIndex: true });
  assert.deepEqual(levels(publicBlank), ["public-noindex:fail", "blank-page:fail", "own-description:warn", "canonical:fail"]);
  assert.equal(publicBlank[0].test, "A");
  assert.match(publicBlank[0].message, /asks not to be indexed, and the facts file does not list it as a private screen/);
  // Even a page that is sound in every other way fails once it tells crawlers to stay away.
  assert.deepEqual(levels(check(htmlPage(), { noIndex: true })), ["public-noindex:fail"]);
});

test("page: the day every page of a site asks not to be indexed, the count of failing checks goes up", () => {
  // Fifty public pages, as a site serves them today: ten blank, forty sound.
  const pages = Array.from({ length: 50 }, (_, i) => ({ url: `https://example.org/p${i}`, html: i < 10 ? htmlPage({ body: "" }) : htmlPage({ canonical: `<link rel="canonical" href="https://example.org/p${i}">` }) }));
  const failing = (noIndex) =>
    pages.flatMap((p) => lib.checkPage({ url: p.url, isHome: false, noIndex, mayBePrivate: false, measure: lib.measurePage(p.html, p.url) }, HOME, LIMITS)).filter((f) => f.level === "fail").length;
  const today = failing(false);
  const afterTheMark = failing(true);
  assert.equal(today, 10 + 10, "ten blank pages, each also naming another page as its address");
  assert.equal(afterTheMark, today + 50, "each of the fifty pages gains one failure, and none is lost");
});

test("unknown address: only a 404 passes", () => {
  const url = "https://example.org/zz-llm-audit-not-here";
  assert.deepEqual(lib.checkUnknownAddress(url, { status: 404, finalUrl: url }), []);
  assert.deepEqual(lib.checkUnknownAddress(url, { status: 410, finalUrl: url }), []);
  const found = lib.checkUnknownAddress(url, { status: 200, finalUrl: url });
  assert.deepEqual(levels(found), ["false-found:fail"]);
  assert.match(found[0].message, /answers 200/);
  const moved = lib.checkUnknownAddress(url, { status: 200, finalUrl: "https://example.org/" });
  assert.match(moved[0].message, /after sending the reader to https:\/\/example\.org\//);
  assert.deepEqual(levels(lib.checkUnknownAddress(url, { status: 500, finalUrl: url })), ["false-found:fail"]);
  assert.deepEqual(levels(lib.checkUnknownAddress(url, { status: 403, challenge: "bot challenge (403)" })), ["false-found:unmeasured"]);
  assert.deepEqual(levels(lib.checkUnknownAddress(url, { error: "timed out" })), ["false-found:unmeasured"]);
});

// ==== Checks on one host's files ====

test("words: a body tag or a title named inside a comment is not the body or the title", () => {
  const html = `<html><head><!-- this paints the <body> once it arrives. <title>not this</title> Many words here. --><title>Real</title></head>
    <body><!-- a note for developers, with words --><noscript>This site needs JavaScript.</noscript><div id="root"></div></body></html>`;
  const out = lib.extractText(html);
  assert.equal(out.words.outsideNoscript, 0);
  assert.equal(out.words.insideNoscript, 4);
  assert.equal(out.words.all, 4);
  assert.equal(lib.parseHead(html).title, "Real");
});

test("robots sitemap: robots.txt must name a sitemap on its own host", () => {
  const url = "https://up.example.org/robots.txt";
  assert.deepEqual(lib.checkRobotsSitemap(url, lib.parseRobots("Sitemap: https://up.example.org/sitemap.xml")), []);
  assert.deepEqual(lib.checkRobotsSitemap(url, lib.parseRobots("Sitemap: /sitemap.xml")), []);
  const other = lib.checkRobotsSitemap(url, lib.parseRobots("User-agent: *\nAllow: /\nSitemap: https://example.org/sitemap.xml"));
  assert.deepEqual(levels(other), ["robots-sitemap:fail"]);
  assert.match(other[0].message, /names https:\/\/example\.org\/sitemap\.xml as the sitemap\. That is another host\./);
  const none = lib.checkRobotsSitemap(url, lib.parseRobots("User-agent: *\nAllow: /"));
  assert.match(none[0].message, /names no sitemap/);
});

test("sitemap hosts: a sitemap that lists another host's addresses fails", () => {
  const url = "https://up.example.org/sitemap.xml";
  assert.deepEqual(lib.checkSitemapHosts(url, [{ loc: "https://up.example.org/" }, { loc: "https://UP.example.org/games" }]), []);
  const borrowed = lib.checkSitemapHosts(url, [{ loc: "https://example.org/" }, { loc: "https://example.org/fund" }, { loc: "https://up.example.org/" }]);
  assert.deepEqual(levels(borrowed), ["sitemap-other-host:fail"]);
  assert.match(borrowed[0].message, /2 of 3 addresses in the sitemap are on another host: example\.org\./);
  assert.deepEqual(lib.checkSitemapHosts(url, []), []);
});

test("advertised access: who robots.txt keeps out, and who may still read", () => {
  const feed = "https://example.org/api/feed.json";
  const open = lib.robotsFromResponse(200, "User-agent: *\nAllow: /\n");
  assert.deepEqual(lib.checkAdvertisedAccess(feed, open, "llms.txt line 3"), []);

  // The shape the hub had: everyone may read the feed except the crawlers the file names.
  const named = lib.CRAWLERS.map((c) => c.token).filter((t) => t !== "Googlebot" && t !== "bingbot");
  const hubLike = ["User-agent: *", "Allow: /", "", "User-agent: Googlebot", "Allow: /", "", "User-agent: Bingbot", "Allow: /", ""];
  for (const token of named) hubLike.push(`User-agent: ${token}`, "Allow: /", "Disallow: /admin", "Disallow: /api/", "");
  const blocked = lib.checkAdvertisedAccess(feed, lib.robotsFromResponse(200, hubLike.join("\n")), "llms.txt line 237");
  assert.deepEqual(levels(blocked), ["advertised-blocked:fail"]);
  assert.match(blocked[0].message, /^Named in llms\.txt line 237\. robots\.txt on example\.org \(rule Disallow: \/api\/\) keeps it from 14 of 17 readers: GPTBot, /);
  assert.match(blocked[0].message, /Still open to: \*, Googlebot, bingbot\.$/);
  assert.equal(blocked[0].detail.agents.length, 14);

  const everyone = lib.checkAdvertisedAccess(feed, lib.robotsFromResponse(200, "User-agent: *\nDisallow: /api/\n"), null, "agent-docs-blocked");
  assert.deepEqual(levels(everyone), ["agent-docs-blocked:fail"]);
  assert.match(everyone[0].message, /^robots\.txt on example\.org \(rule Disallow: \/api\/\) keeps it from every reader: all 16 crawlers on the list/);

  const one = lib.checkAdvertisedAccess(feed, lib.robotsFromResponse(200, "User-agent: GPTBot\nDisallow: /\n"), "the sitemap");
  assert.match(one[0].message, /keeps it from 1 of 17 readers: GPTBot\.$/);

  // No robots.txt at all lets everyone in. A server error keeps everyone out.
  assert.deepEqual(lib.checkAdvertisedAccess(feed, lib.robotsFromResponse(404, ""), "llms.txt line 3"), []);
  const down = lib.checkAdvertisedAccess(feed, lib.robotsFromResponse(503, ""), "llms.txt line 3");
  assert.match(down[0].message, /it gave a server error, which crawlers read as a block on everything/);
});

test("example campaigns: each place that names one says example beside the name", () => {
  const titles = ["Harmony Valley Ecovillage", "Terra Nova Regenerative Farm"];
  const rule = { mustSay: facts.exampleCampaigns.mustSay, near: facts.exampleCampaigns.near };
  const page = (bodyTexts, title = "Campaigns", description = "") => ({ title, description, bodyTexts: [].concat(bodyTexts) });
  const run = (...args) => lib.checkExampleCampaigns("https://example.org/project/c79", page(...args), titles, rule);

  // The body names a campaign and says nothing: the plain case.
  const unlabelled = run("Harmony Valley Ecovillage in Costa Rica.\nTarget: USD 21,000.");
  assert.deepEqual(levels(unlabelled), ["example-unlabelled:fail"]);
  assert.equal(unlabelled[0].message, "The page names 1 campaign that the public campaign list marks as an example, and the body text never says example beside the name.");
  assert.deepEqual(unlabelled[0].detail.quotes, { Named: "Harmony Valley Ecovillage" });
  assert.equal(unlabelled[0].test, "C");
  const both = run("Harmony Valley Ecovillage and Terra Nova Regenerative Farm are open.");
  assert.match(both[0].message, /names 2 campaigns that the public campaign list marks as examples/);

  // The word beside the name passes, in the same line or the same block.
  assert.deepEqual(run("Example: Harmony Valley Ecovillage in Costa Rica."), []);
  assert.deepEqual(run("Harmony Valley Ecovillage\nExample campaign\nCosta Rica. Target: USD 21,000."), []);
  assert.deepEqual(run(["Harmony Valley Ecovillage", "Harmony Valley Ecovillage (an example)"]), []);
  // One labelled mention covers later ones.
  assert.deepEqual(run(`Example: Harmony Valley Ecovillage. ${"More about the land. ".repeat(40)}Harmony Valley Ecovillage has a food forest.`), []);

  // A stray use of the word says nothing about the campaign: this passed in the first version.
  const stray = run("Harmony Valley Ecovillage in Costa Rica. For example, share this page.");
  assert.deepEqual(levels(stray), ["example-unlabelled:fail"]);
  // So does the word far from the name, such as in a menu at the top of the page.
  const far = run(`Examples\n${"A long page about many other things. ".repeat(20)}\nHarmony Valley Ecovillage in Costa Rica.`);
  assert.deepEqual(levels(far), ["example-unlabelled:fail"]);
  // A longer word that holds the letters is not the page saying example.
  assert.deepEqual(levels(run("An exemplary start for Harmony Valley Ecovillage.")), ["example-unlabelled:fail"]);

  // The description says it and the body does not: the finding says exactly that, and no more.
  const described = run("Harmony Valley Ecovillage\nTerra Nova Regenerative Farm", "Campaigns", "The campaigns shown today are examples; real campaigns open later.");
  assert.deepEqual(levels(described), ["example-unlabelled:fail"]);
  assert.equal(
    described[0].message,
    "The page names 2 campaigns that the public campaign list marks as examples, and the body text never says example beside the name. The page's description does say example.",
  );
  assert.equal(described[0].message.includes("its own words never say"), false);

  // The title names the campaign without the word, while the body carries it.
  const titled = run("Example: Harmony Valley Ecovillage in Costa Rica.", "Harmony Valley Ecovillage | Campaigns");
  assert.deepEqual(levels(titled), ["example-unlabelled:fail"]);
  assert.match(titled[0].message, /and the title never says example beside the name\.$/);
  assert.deepEqual(titled[0].detail.places, ["the title"]);
  assert.deepEqual(run("Example: Harmony Valley Ecovillage in Costa Rica.", "Example: Harmony Valley Ecovillage | Campaigns"), []);
  // Title and body both lack it.
  assert.match(run("Harmony Valley Ecovillage in Costa Rica.", "Harmony Valley Ecovillage")[0].message, /and the title and the body text never say example beside the name/);

  // A page that names no example campaign is left alone, and so is a run with no examples.
  assert.deepEqual(run("A real campaign with no example."), []);
  assert.deepEqual(lib.checkExampleCampaigns("u", page("Harmony Valley Ecovillage"), [], rule), []);
});

test("llms copy: the host the first line names keeps the file, the other host fails twice", () => {
  const text = "# ReGen Civics - Information for AI Agents\n\n> summary";
  const url = "https://up.example.org/llms.txt";
  const copied = lib.checkLlmsCopy({ url, hostName: "United Planet", text, twins: ["example.org", "core.example.org"] });
  // One cause, two faults: the file is untrue about this host (C), and the host has no file of its own (B).
  assert.deepEqual(copied.findings.map((f) => `${f.check}:${f.level}:${f.test}`), ["llms-copy:fail:C", "llms-file:fail:B"]);
  assert.equal(copied.findings[0].message, "The file is byte for byte the one example.org and core.example.org serve, and its first line does not name United Planet.");
  assert.deepEqual(copied.findings[0].detail.quotes, { "First line": "# ReGen Civics - Information for AI Agents" });
  assert.equal(copied.findings[1].message, "The host answers with another host's file here, so it has no llms.txt of its own.");
  const own = lib.checkLlmsCopy({ url: "https://example.org/llms.txt", hostName: "ReGen Civics", text, twins: ["up.example.org"] });
  assert.deepEqual(own.findings, []);
  assert.match(own.note, /\/llms\.txt is this host's own file\. up\.example\.org serves the same bytes\./);
  assert.deepEqual(lib.checkLlmsCopy({ url, hostName: "United Planet", text, twins: [] }), { findings: [], note: null });
});

test("village version: a gap is a warning, an unreadable version is not a pass", () => {
  const url = "https://village.example/api/platform/info";
  assert.deepEqual(lib.checkVillageVersion({ url, version: "1.6.2", latest: "1.6.2" }), []);
  assert.deepEqual(lib.checkVillageVersion({ url, version: "1.6.2", latest: "v1.6.2" }), []);
  const behind = lib.checkVillageVersion({ url, version: "1.6.1", latest: "1.6.2" });
  assert.deepEqual(levels(behind), ["village-version:warn"]);
  assert.match(behind[0].message, /reports version 1\.6\.1\. The latest release is 1\.6\.2\./);
  assert.deepEqual(levels(lib.checkVillageVersion({ url, version: null, latest: "1.6.2", note: "it answers 404" })), ["village-version:unmeasured"]);
  assert.deepEqual(lib.checkVillageVersion({ url, version: "1.6.1", latest: null }), []);
  assert.deepEqual(levels(lib.checkVillageVersion({ url, version: "dev", latest: "1.6.2" })), ["village-version:unmeasured"]);
});

// ==== The same page as each crawler ====

const seenAs = (status, fingerprint, extra = {}) => ({ status, fingerprint, error: null, challenge: null, skipped: null, ...extra });

test("crawler: the same status and the same page is the same", () => {
  assert.deepEqual(lib.judgeCrawler({ token: "GPTBot", plain: seenAs(200, "aaa"), answer: seenAs(200, "aaa") }), { verdict: "same" });
});

test("crawler: an empty 503 for the crawler, twice, while a plain reader gets the page, fails", () => {
  const plain = seenAs(200, "aaa");
  const answer = seenAs(503, "empty");
  assert.deepEqual(lib.judgeCrawler({ token: "GPTBot", plain, answer }), { need: "plainAgain" });
  assert.deepEqual(lib.judgeCrawler({ token: "GPTBot", plain, answer, plainAgain: seenAs(200, "aaa") }), { need: "answerAgain" });
  const judged = lib.judgeCrawler({ token: "GPTBot", plain, answer, plainAgain: seenAs(200, "aaa"), answerAgain: seenAs(503, "empty") });
  assert.equal(judged.verdict, "different");
  assert.equal(judged.message, "As GPTBot the address answers 503. A plain reader gets 200.");
});

test("crawler: the same status with another page, twice, on a page that holds still, fails", () => {
  const judged = lib.judgeCrawler({
    token: "ClaudeBot",
    plain: seenAs(200, "aaa"),
    answer: seenAs(200, "bbb"),
    plainAgain: seenAs(200, "aaa"),
    answerAgain: seenAs(200, "bbb"),
  });
  assert.equal(judged.verdict, "different");
  assert.match(judged.message, /As ClaudeBot the page is not the page a plain reader gets/);
});

test("crawler: no answer at all for the crawler, twice, fails", () => {
  const gone = seenAs(0, null, { error: "no answer (ECONNRESET), on two tries 20 seconds apart" });
  const judged = lib.judgeCrawler({ token: "CCBot", plain: seenAs(200, "aaa"), answer: gone, plainAgain: seenAs(200, "aaa"), answerAgain: gone });
  assert.equal(judged.verdict, "different");
  assert.match(judged.message, /^As CCBot: no answer \(ECONNRESET\).*on both tries\. A plain reader gets 200\.$/);
});

test("crawler: a bot challenge or a cap is could not measure, never a failure and never a pass", () => {
  const challenged = lib.judgeCrawler({ token: "GPTBot", plain: seenAs(200, "aaa"), answer: seenAs(403, "x", { challenge: "bot challenge page (403)" }) });
  assert.equal(challenged.verdict, "unmeasured");
  assert.match(challenged.message, /could not measure, the answer was a bot challenge page \(403\)/);
  const capped = lib.judgeCrawler({ token: "GPTBot", plain: seenAs(200, "aaa"), answer: seenAs(0, null, { skipped: "the cap of 400 requests for one host" }) });
  assert.equal(capped.verdict, "unmeasured");
  const lateChallenge = lib.judgeCrawler({
    token: "GPTBot",
    plain: seenAs(200, "aaa"),
    answer: seenAs(502, "bad"),
    plainAgain: seenAs(200, "aaa"),
    answerAgain: seenAs(429, "x", { challenge: "rate limited (429)" }),
  });
  assert.equal(lateChallenge.verdict, "unmeasured");
});

test("crawler: a page redeployed between two requests is not the crawler's doing", () => {
  // The crawler got the new build, the first plain fetch got the old one.
  const afterDeploy = lib.judgeCrawler({ token: "GPTBot", plain: seenAs(200, "old"), answer: seenAs(200, "new"), plainAgain: seenAs(200, "new") });
  assert.deepEqual(afterDeploy, { verdict: "same" });
  // The crawler got the old build, and on a second try gets the new one like everyone.
  const caughtUp = lib.judgeCrawler({ token: "GPTBot", plain: seenAs(200, "new"), answer: seenAs(200, "old"), plainAgain: seenAs(200, "newer"), answerAgain: seenAs(200, "newer") });
  assert.deepEqual(caughtUp, { verdict: "same" });
});

test("crawler: a page that changes on every fetch cannot be compared", () => {
  const judged = lib.judgeCrawler({ token: "GPTBot", plain: seenAs(200, "a1"), answer: seenAs(200, "a2"), plainAgain: seenAs(200, "a3"), answerAgain: seenAs(200, "a4") });
  assert.equal(judged.verdict, "unmeasured");
  assert.match(judged.message, /The page changed between two fetches by the same plain reader/);
  // A status that differs twice still fails, even on such a page.
  const status = lib.judgeCrawler({ token: "GPTBot", plain: seenAs(200, "a1"), answer: seenAs(503, "e"), plainAgain: seenAs(200, "a3"), answerAgain: seenAs(503, "e") });
  assert.equal(status.verdict, "different");
});

test("crawler: one bad answer followed by the right one is a warning", () => {
  const judged = lib.judgeCrawler({ token: "Applebot", plain: seenAs(200, "aaa"), answer: seenAs(502, "bad"), plainAgain: seenAs(200, "aaa"), answerAgain: seenAs(200, "aaa") });
  assert.equal(judged.verdict, "unsteady");
  assert.equal(judged.message, "As Applebot: the first try gave status 502, the second try matched what a plain reader gets.");
  const noSecondLook = lib.judgeCrawler({ token: "Applebot", plain: seenAs(200, "aaa"), answer: seenAs(502, "bad"), plainAgain: seenAs(0, null, { error: "no answer" }) });
  assert.equal(noSecondLook.verdict, "unmeasured");
});

test("pickSample: the home page first, then pages spread across the rest, the same every run", () => {
  const urls = ["https://example.org/z", "https://example.org/", "https://example.org/a", "https://example.org/m", "https://example.org/b", "https://example.org/y", "https://example.org/c"];
  const sample = lib.pickSample(urls, "https://example.org", 5);
  assert.equal(sample.length, 5);
  assert.equal(sample[0], "https://example.org/");
  assert.deepEqual(sample, lib.pickSample([...urls].reverse(), "https://example.org/", 5));
  assert.deepEqual(sample.slice(1), ["https://example.org/a", "https://example.org/c", "https://example.org/m", "https://example.org/z"]);
  assert.deepEqual(lib.pickSample(["https://example.org/a"], "https://example.org/", 5), ["https://example.org/a"]);
  assert.deepEqual(lib.pickSample([], "https://example.org/", 5), []);
  assert.equal(lib.pickSample(urls, "https://example.org/", 1).length, 1);
});

// ==== Made-up addresses ====

test("made-up addresses: one for each family of routes that take a parameter", () => {
  const patterns = [
    "/",
    "/blog",
    "/blog/:slug",
    "/campaign/:id",
    "/campaign/:id/analytics",
    "/campaign/:id/manage",
    "/checkin",
    "/checkin/:token",
    "/community/post/:id",
    "/watch/:videoId",
    "/season2/week/:week",
    "/admin/application/:id",
    "/messages/:conversationId?",
    "/profile/:handle",
  ];
  const made = lib.madeUpAddresses(patterns, ["/admin", "/profile"], ["/checkin", "/campaign/:id/manage"]);
  assert.deepEqual(made, [
    { family: "/blog", pattern: "/blog/:slug", path: "/blog/zz-llm-audit-not-here", private: false },
    // The family is judged by the route it probes: /campaign/:id is public, whatever sits under it.
    { family: "/campaign", pattern: "/campaign/:id", path: "/campaign/999999991", private: false },
    // A route the facts file lists as a private screen may answer with a page that asks not to be indexed.
    { family: "/checkin", pattern: "/checkin/:token", path: "/checkin/zz-llm-audit-not-here", private: true },
    { family: "/community/post", pattern: "/community/post/:id", path: "/community/post/999999991", private: false },
    { family: "/watch", pattern: "/watch/:videoId", path: "/watch/999999991", private: false },
    { family: "/season2/week", pattern: "/season2/week/:week", path: "/season2/week/999999991", private: false },
  ]);
  // A route on the never judged list gets no probe, and its neighbours keep theirs.
  const fewer = lib.madeUpAddresses(patterns, ["/admin", "/profile"], ["/checkin", "/campaign/:id/manage"], ["/checkin/:token"]);
  assert.deepEqual(fewer, made.filter((m) => m.pattern !== "/checkin/:token"));
  assert.equal(fewer.length, made.length - 1);
  // With no list of private screens, no family is excused.
  assert.equal(lib.madeUpAddresses(patterns, ["/admin", "/profile"]).some((m) => m.private), false);
  assert.deepEqual(lib.madeUpAddresses(["/", "/about"]), []);
});

test("made-up addresses: the real route list gives probes for the public families", () => {
  const routes = lib.readRoutePatterns(read("../../shared/appRoutes.ts"));
  const hub = facts.hosts.find((host) => host.id === "hub");
  const never = Object.keys(hub.neverJudged);
  const made = lib.madeUpAddresses(routes.patterns, hub.privateAreas, hub.mayBePrivate, never);
  const paths = made.map((m) => m.path);
  for (const path of ["/blog/zz-llm-audit-not-here", "/learn/zz-llm-audit-not-here", "/project/zz-llm-audit-not-here", "/community/post/999999991"]) {
    assert.ok(paths.includes(path), `${path} is probed`);
  }
  assert.equal(paths.some((p) => p.startsWith("/admin") || p.startsWith("/messages") || p.startsWith("/profile")), false);
  assert.equal(new Set(made.map((m) => m.family)).size, made.length);
  // Three routes are never judged, and every one is a route the hub has. Nothing under them is asked.
  assert.deepEqual([...never].sort(), ["/bridge/hypha/:bridgeKey", "/checkin/:token", "/community/tag/:tag"]);
  for (const pattern of never) {
    assert.ok(routes.patterns.includes(pattern), `${pattern} is a route of the hub`);
    assert.equal(made.some((m) => m.path.startsWith(pattern.slice(0, pattern.indexOf(":")))), false, `${pattern} is not probed`);
  }
  // The list takes away those three probes and no other.
  const all = lib.madeUpAddresses(routes.patterns, hub.privateAreas, hub.mayBePrivate);
  assert.deepEqual(all.filter((m) => !never.includes(m.pattern)), made);
  assert.equal(all.length, made.length + never.length);
  // Every family that is asked is a public one and must answer 404.
  assert.deepEqual(made.filter((m) => m.private), []);
  for (const pattern of ["/blog/:slug", "/project/:key", "/events/:id", "/quest/:slug", "/tools/:slug", "/community/post/:id"]) {
    assert.equal(made.find((m) => m.pattern === pattern)?.private, false, `${pattern} is public`);
  }
});

test("route examples: one stored address for each public route that takes a parameter, and the rest named", () => {
  const patterns = ["/", "/blog", "/blog/:slug", "/tools/:slug", "/quest/:slug", "/checkin/:token", "/admin/application/:id", "/messages/:conversationId?"];
  const out = lib.routeExamples(patterns, { "/blog/:slug": "/blog/a-post", "/quest/:slug": "/tools/not-a-quest" }, ["/admin"], ["/checkin"]);
  assert.deepEqual(out.stored, [{ pattern: "/blog/:slug", path: "/blog/a-post" }]);
  // No entry, or an entry that is not an address of the route, is a route nobody read.
  assert.deepEqual(out.missing, ["/tools/:slug", "/quest/:slug"]);
  assert.equal(lib.matchesRoutePattern("/blog/:slug", "/blog/a-post"), true);
  assert.equal(lib.matchesRoutePattern("/blog/:slug", "/blog/a-post?x=1"), true);
  assert.equal(lib.matchesRoutePattern("/blog/:slug", "/blog"), false);
  assert.equal(lib.matchesRoutePattern("/blog/:slug", "/blog/a/b"), false);
  assert.equal(lib.matchesRoutePattern("/blog/:slug", "/blog/"), false);
  assert.equal(lib.matchesRoutePattern("/campaign/:id/manage", "/campaign/82/manage"), true);
});

test("route examples: every example in the facts file fits a route the hub really has", () => {
  const routes = lib.readRoutePatterns(read("../../shared/appRoutes.ts"));
  const hub = facts.hosts.find((host) => host.id === "hub");
  for (const [pattern, path] of Object.entries(hub.routeExamples)) {
    assert.ok(routes.patterns.includes(pattern), `${pattern} is a route of the hub`);
    assert.equal(lib.matchesRoutePattern(pattern, path), true, `${path} fits ${pattern}`);
  }
  const { stored, missing } = lib.routeExamples(routes.patterns, hub.routeExamples, hub.privateAreas, hub.mayBePrivate);
  assert.equal(stored.length, Object.keys(hub.routeExamples).length);
  // The routes still without an example are named in every report. This list shrinks as examples are stored.
  assert.deepEqual(missing.sort(), ["/bounties/:id", "/community/tag/:tag", "/community/user/:id", "/gov/:slug", "/gov/:slug/backfield", "/ship/inventory/:slug", "/ship/log/:slug"]);
  // Every screen the facts file allows to be private is a route the hub has.
  for (const path of hub.mayBePrivate) assert.ok(routes.patterns.includes(path), `${path} is a route of the hub`);
  for (const path of hub.mustAnswer404) assert.ok(routes.patterns.includes(path), `${path} is a route of the hub`);
});

test("another host's page: it must answer 404 here, or send the reader to its own host", () => {
  const url = "https://up.example.org/fund";
  assert.deepEqual(lib.checkForeignPath(url, { status: 404, finalUrl: url }), []);
  assert.deepEqual(lib.checkForeignPath(url, { status: 200, finalUrl: "https://example.org/fund" }), []);
  // A redirect the audit did not follow, because it left the hosts it was sent to, still sends the reader away.
  assert.deepEqual(lib.checkForeignPath(url, { status: 301, finalUrl: url, leftTo: "https://elsewhere.example/fund" }), []);
  assert.deepEqual(levels(lib.checkForeignPath(url, { status: 301, finalUrl: url, leftTo: "https://up.example.org/other" })), ["false-found:fail"]);
  const served = lib.checkForeignPath(url, { status: 200, finalUrl: url });
  assert.deepEqual(levels(served), ["false-found:fail"]);
  assert.match(served[0].message, /belongs to another host, and this host answers 200 for it/);
  assert.deepEqual(levels(lib.checkForeignPath(url, { status: 200, finalUrl: "https://up.example.org/" })), ["false-found:fail"]);
  assert.deepEqual(levels(lib.checkForeignPath(url, { status: 503, challenge: "bot challenge page (503)" })), ["false-found:unmeasured"]);
});

// ==== Being a polite client ====

test("retry: a rate limit is never retried sooner than the site asked, and not at all after a long wait", () => {
  // No header: one retry after a short wait.
  assert.equal(lib.retryWait({ status: 429 }), 3000);
  // The site asked for two seconds: wait at least that long.
  assert.equal(lib.retryWait({ status: 429, retryAfter: "2" }), 2000);
  assert.equal(lib.retryWait({ status: 429, retryAfter: "5" }), 5000);
  assert.equal(lib.retryWait({ status: 429, retryAfter: "0" }), 1000);
  // The site asked for ten minutes or an hour: no second request. The first version waited ten seconds and asked again.
  assert.equal(lib.retryWait({ status: 429, retryAfter: "600" }), null);
  assert.equal(lib.retryWait({ status: 429, retryAfter: "3600" }), null);
  assert.equal(lib.retryWait({ status: 429, retryAfter: "6" }), null);
  // The header may be a date.
  const now = Date.parse("2026-12-23T10:00:00Z");
  assert.equal(lib.retryWait({ status: 429, retryAfter: "Wed, 23 Dec 2026 10:00:03 GMT", now }), 3000);
  assert.equal(lib.retryWait({ status: 429, retryAfter: "Wed, 23 Dec 2026 11:00:00 GMT", now }), null);
  assert.equal(lib.retryAfterSeconds("nonsense"), null);
  assert.equal(lib.retryAfterSeconds(""), null);
  // Other answers: a server error or no answer gets its one retry, a page gets none.
  assert.equal(lib.retryWait({ status: 503 }), 3000);
  assert.equal(lib.retryWait({ status: 0, error: "no answer (ECONNRESET)" }), 20000);
  assert.equal(lib.retryWait({ status: 200 }), null);
  assert.equal(lib.retryWait({ status: 404 }), null);
  assert.equal(lib.PACE.stopAfterRateLimits, 3);
});

test("redirects: the audit follows one only to a host it was sent to", () => {
  const ours = new Set(["example.org", "up.example.org", "api.service.example"]);
  assert.equal(lib.mayFollowRedirect("https://example.org/a", "https://example.org/b", ours), true);
  assert.equal(lib.mayFollowRedirect("https://example.org/a", "https://up.example.org/b", ours), true);
  assert.equal(lib.mayFollowRedirect("https://example.org/a", "https://www.example.org/a", ours), true);
  // A redirect that leaves our hosts is where the audit stops.
  assert.equal(lib.mayFollowRedirect("https://example.org/a", "https://elsewhere.example/a", ours), false);
  // An address on someone else's site is asked once and never followed, not even on its own host.
  assert.equal(lib.mayFollowRedirect("https://chat.example/invite", "https://chat.example/app", ours), false);
  assert.equal(lib.mayFollowRedirect("https://chat.example/invite", "https://example.org/", ours), false);
  assert.equal(lib.mayFollowRedirect("not an address", "https://example.org/", ours), false);
  assert.equal(lib.sameSite("www.Example.org", "example.org"), true);
  assert.equal(lib.sameSite("up.example.org", "example.org"), false);
  assert.equal(lib.sameSite("", ""), false);
});

test("outside addresses: a refusal from another site is not a dead link of ours", () => {
  assert.equal(lib.outsideVerdict({ status: 200 }), "answers");
  assert.equal(lib.outsideVerdict({ status: 301, leftTo: "https://chat.example/app" }), "answers");
  assert.equal(lib.outsideVerdict({ status: 404 }), "gone");
  assert.equal(lib.outsideVerdict({ status: 410 }), "gone");
  assert.equal(lib.outsideVerdict({ status: 0, error: "no answer (ENOTFOUND), on two tries 20 seconds apart" }), "gone");
  for (const status of [401, 403, 429, 500, 503, 999]) assert.equal(lib.outsideVerdict({ status }), "refused", String(status));
  assert.equal(lib.outsideVerdict({ status: 403, challenge: "bot challenge (403)" }), "refused");
  assert.equal(lib.outsideVerdict({ status: 0, error: "no answer within 20 seconds, on two tries 20 seconds apart" }), "refused");
  assert.equal(lib.outsideVerdict(null), "refused");
});

// ==== The things we run, row by row ====

test("offerings: each row gets four answers, and each no is one failing check under B", () => {
  const need = { pageNeedsCharacters: 200 };
  const sound = {
    id: "game", name: "The game", page: "https://example.org/game",
    pageFacts: { status: 200, chars: 900 },
    llms: { own: true, links: true },
    description: { kind: "llms", address: "https://example.org/llms.txt", ok: true, blockedBy: [] },
  };
  const good = lib.evaluateOfferings([{ ...sound, host: "example.org" }], need);
  assert.deepEqual(good.findings, []);
  // Four answers, all of them checks that ran and could have failed.
  assert.deepEqual(good.ran, { "example.org": 4 });
  assert.deepEqual(good.table, [{ id: "game", name: "The game", page: "https://example.org/game", description: "llms", cells: { words: "yes", linked: "yes", described: "yes", open: "yes" } }]);

  // Words exist only in a hidden block, llms.txt does not link the page, the description is not built.
  const tools = {
    id: "tools", name: "Tools Library", page: "https://example.org/tools",
    pageFacts: { status: 200, chars: 0 },
    llms: { own: true, links: false },
    description: { kind: "none", ok: false, note: "no description machines can read exists yet. It waits on plan row 3.8", blockedBy: null },
  };
  const bad = lib.evaluateOfferings([tools], need);
  assert.deepEqual(bad.table[0].cells, { words: "no", linked: "no", described: "no", open: "none" });
  assert.deepEqual(bad.findings.map((f) => `${f.check}:${f.level}:${f.test}`), ["offering-page:fail:B", "offering-linked:fail:B", "offering-described:fail:B"]);
  assert.equal(bad.findings[0].message, "Tools Library: its official page has 0 characters of text in the page itself, fewer than 200.");
  assert.equal(bad.findings[1].message, "Tools Library: its host's llms.txt does not link its official page.");
  assert.equal(bad.findings[2].message, "Tools Library: no description machines can read exists yet. It waits on plan row 3.8.");
  assert.deepEqual(bad.findings[0].detail, { offering: "tools" });

  // A page that does not exist yet, on a host that serves another host's llms file, with a description robots.txt closes.
  const facts = {
    id: "facts", name: "Facts and history", page: "https://up.example.org/learn/what-is",
    pageFacts: { status: 404, chars: 0 },
    llms: { own: false, why: "it serves another host's file", links: false },
    description: { kind: "file", address: "https://up.example.org/api/feed.json", ok: true, blockedBy: ["GPTBot", "ClaudeBot"] },
  };
  const worse = lib.evaluateOfferings([facts], need);
  assert.deepEqual(worse.table[0].cells, { words: "no", linked: "no", described: "yes", open: "no" });
  assert.equal(worse.findings[0].message, "Facts and history: its official page answers 404.");
  assert.equal(worse.findings[1].message, "Facts and history: its host has no llms.txt of its own (it serves another host's file), so nothing links its official page.");
  assert.equal(worse.findings[2].check, "offering-blocked");
  assert.equal(worse.findings[2].address, "https://up.example.org/api/feed.json");
  assert.match(worse.findings[2].message, /robots\.txt keeps 2 readers out of its description for machines: GPTBot, ClaudeBot\./);

  // What could not be read is "could not measure", never a pass and never a failure.
  const unread = { id: "x", name: "X", page: "https://example.org/x", pageFacts: { unmeasured: "the page was not fetched" }, llms: null, description: { kind: "villageDocuments", ok: null, note: "No village was audited in this run", blockedBy: null } };
  const unknown = lib.evaluateOfferings([unread], need);
  assert.deepEqual(unknown.ran, {}, "what could not be measured did not run");
  assert.deepEqual(unknown.table[0].cells, { words: "unmeasured", linked: "unmeasured", described: "unmeasured", open: "none" });
  assert.deepEqual([...new Set(unknown.findings.map((f) => f.level))], ["unmeasured"]);
  // A page that sends the reader elsewhere is not the official page.
  const moved = lib.evaluateOfferings([{ ...sound, pageFacts: { status: 200, chars: 0, redirectedTo: "https://example.org/play" } }], need);
  assert.equal(moved.findings[0].message, "The game: its official page sends the reader on to https://example.org/play.");
});

test("offerings: the facts file holds a row for each thing the plan's section 5 lists", () => {
  assert.equal(facts.offerings.length, 13);
  const hostIds = facts.hosts.map((host) => host.id);
  for (const row of facts.offerings) {
    assert.ok(hostIds.includes(row.host), `${row.id} is on a host of this file`);
    assert.ok(lib.DESCRIPTION_KINDS.includes(row.description.kind), row.id);
  }
  // The two Learn pages that are still to be written are listed, so they fail until they exist.
  const pages = facts.offerings.map((row) => row.pages[0]);
  assert.ok(pages.includes("/learn/what-is-regen-civics"));
  assert.ok(pages.includes("/learn/integrate-with-regen-civics"));
});

// ==== Days in a row ====

const day = (date, counts = {}) => ({ day: date, A: 0, B: 0, D: 0, complete: true, kinds: {}, ...counts });

test("history: the days in a row with A, B and D at zero, counted only on days that measured everything", () => {
  let history = { days: [], last: null };
  for (const date of ["2026-12-20", "2026-12-21", "2026-12-22"]) history = lib.updateHistory(history, day(date));
  assert.equal(history.streak, 3);
  assert.equal(history.target, 14);
  // A failing check under A, B or D ends the row.
  assert.equal(lib.updateHistory(history, day("2026-12-23", { A: 1, kinds: { "example.org | blank-page": 1 } })).streak, 0);
  assert.equal(lib.updateHistory(history, day("2026-12-23", { D: 2 })).streak, 0);
  // A day that could not measure everything never counts, whatever its numbers.
  assert.equal(lib.updateHistory(history, day("2026-12-23", { complete: false })).streak, 0);
  // A day with no run breaks the row.
  assert.equal(lib.updateHistory(history, day("2026-12-24")).streak, 1);
  // The next clean day carries on.
  assert.equal(lib.updateHistory(history, day("2026-12-23")).streak, 4);
});

test("history: a second run on one day keeps the worse of the two", () => {
  const morning = lib.updateHistory({ days: [], last: null }, day("2026-12-23", { B: 3 }));
  const afternoon = lib.updateHistory(morning, day("2026-12-23"));
  assert.deepEqual(afternoon.days, [{ day: "2026-12-23", A: 0, B: 3, D: 0, ok: true }]);
  assert.equal(afternoon.streak, 0);
  const unfinished = lib.updateHistory(lib.updateHistory({ days: [], last: null }, day("2026-12-23")), day("2026-12-23", { complete: false }));
  assert.equal(unfinished.days[0].ok, false);
  assert.equal(unfinished.streak, 0);
});

test("history: what is new since the last run, and a held-back finding that rose", () => {
  const first = lib.updateHistory({ days: [], last: null }, day("2026-12-22", { A: 5, kinds: { "example.org | blank-page": 3, "example.org | never-say | season2-follow-live": 1, "up.example.org | llms-file": 1 } }));
  assert.equal(first.changes.comparedWith, null);
  assert.equal(first.heldBackRose, false);
  const second = lib.updateHistory(first, day("2026-12-23", { A: 6, kinds: { "example.org | blank-page": 4, "example.org | public-noindex": 2, "held back": 1 } }));
  assert.equal(second.changes.comparedWith, "2026-12-22");
  assert.deepEqual(second.changes.fresh, [{ kind: "example.org | public-noindex", n: 2 }, { kind: "held back", n: 1 }]);
  assert.deepEqual(second.changes.grown, [{ kind: "example.org | blank-page", from: 3, to: 4 }]);
  assert.deepEqual(second.changes.gone.map((k) => k.kind), ["example.org | never-say | season2-follow-live", "up.example.org | llms-file"]);
  assert.equal(second.heldBackRose, true);
  // The same count the next day is not news.
  assert.equal(lib.updateHistory(second, day("2026-12-24", { kinds: { "held back": 1 } })).heldBackRose, false);
  // A held-back finding on the very first run is news.
  assert.equal(lib.updateHistory({ days: [], last: null }, day("2026-12-23", { kinds: { "held back": 2 } })).heldBackRose, true);
  // Only thirty days are kept.
  let long = { days: [], last: null };
  for (let i = 1; i <= 40; i++) long = lib.updateHistory(long, day(new Date(Date.UTC(2026, 0, i)).toISOString().slice(0, 10)));
  assert.equal(long.days.length, 30);
  assert.equal(long.streak, 30);
});

test("history: the line kept in the issue survives the round trip and is read as data, never trusted", () => {
  const history = lib.updateHistory({ days: [], last: null }, day("2026-12-23", { A: 2, kinds: { "xn--example-9ua.org | blank-page": 2, "a --> b": 1 } }));
  const line = lib.historyLine(history);
  assert.match(line, /^<!-- llm-audit-history: \{.*\} -->$/);
  // Nothing in it can close the comment early.
  assert.equal(line.slice(0, -3).includes("-->"), false);
  assert.equal(line.includes("\n"), false);
  const issue = `The LLM audit found failing checks.\n\n${line}\n\nEach run rewrites this text.`;
  assert.deepEqual(lib.parseHistory(issue), { days: history.days, last: history.last });
  assert.deepEqual(lib.parseHistory(JSON.stringify({ days: history.days, last: history.last })), { days: history.days, last: history.last });

  const empty = { days: [], last: null };
  assert.deepEqual(lib.parseHistory(""), empty);
  assert.deepEqual(lib.parseHistory("no history here"), empty);
  assert.deepEqual(lib.parseHistory("<!-- llm-audit-history: {broken -->"), empty);
  assert.deepEqual(lib.parseHistory(null), empty);
  // Entries that do not fit are dropped one by one.
  const edited = JSON.stringify({
    days: [{ day: "2026-12-23", A: 0, B: 0, D: 0, ok: true }, { day: "yesterday", A: 0, B: 0, D: 0, ok: true }, { day: "2026-12-22", A: -1, B: 0, D: 0, ok: true }, { day: "2026-12-21", A: 0, B: 0, D: 0, ok: "yes" }, "junk"],
    last: { day: "2026-12-23", kinds: { fine: 2, bad: "many", [`${"x".repeat(300)}`]: 1 } },
  });
  assert.deepEqual(lib.parseHistory(edited), { days: [{ day: "2026-12-23", A: 0, B: 0, D: 0, ok: true }], last: { day: "2026-12-23", kinds: { fine: 2 } } });
});

test("failureKinds: failing checks by host, check and rule, with held-back findings under one name", () => {
  const kinds = lib.failureKinds(SAMPLE_FINDINGS.filter((f) => !f.detail?.sensitive), 1);
  assert.deepEqual(kinds, {
    "a.example | blank-page": 2,
    "a.example | stale-words | season2-follow-live": 1,
    "a.example | own-title": 1,
    "b.example | agent-docs": 1,
    "held back": 1,
  });
});

// ==== The scoreboard and the reports ====

const SAMPLE_FINDINGS = [
  { host: "a.example", ...lib.finding("blank-page", "fail", "https://a.example/x", "0 characters of text in the page itself, 0 inside noscript and 0 inside hidden elements. Fewer than 200 in each place.") },
  { host: "a.example", ...lib.finding("blank-page", "fail", "https://a.example/y", "0 characters of text in the page itself, 0 inside noscript and 0 inside hidden elements. Fewer than 200 in each place.") },
  { host: "a.example", ...lib.finding("listed-redirect", "warn", "https://a.example/z", "Listed in the sitemap, and it sends the reader to https://a.example/zz.") },
  {
    host: "a.example",
    ...lib.finding("stale-words", "fail", "https://a.example/llms.txt", "It invites people to follow Season 2 live, and Season 2 is paused.", {
      rule: "season2-follow-live",
      fault: "It invites people to follow Season 2 live, and Season 2 is paused.",
      reason: "While Season 2 is paused, no page says people can follow it live (plan 4.3).",
      todo: "Take the live-session lines out of llms.txt and llms-full.txt, or build them from the pause switches (plan rows 1.2 and 4.1).",
      quotes: { "Matched text": "Follow Season Two LIVE", "In context": "Anyone can Follow Season Two LIVE, and land projects" },
      matches: ["Follow Season Two LIVE"],
    }),
  },
  {
    host: "a.example",
    ...lib.finding("never-say", "fail", "https://a.example/fund", "It puts a percentage in front of the word return, yield, IRR or dividend, which reads as a promise.", {
      rule: "return-promise-number-first",
      sensitive: true,
      fault: "It puts a percentage in front of the word return, yield, IRR or dividend, which reads as a promise.",
      reason: "No page promises a return (plan 4.3).",
      quotes: { "Matched text": "12% annual return", "In context": "The treasury targets a 12% annual return for members" },
      matches: ["12% annual return"],
    }),
  },
  { host: "a.example", ...lib.finding("own-title", "fail", "https://a.example/x", "The page carries the home page's title.", { quotes: { Title: "Home | pipe" } }) },
  { host: "b.example", ...lib.finding("agent-docs", "fail", "https://b.example/api/agent/v1/openapi.json", "The document should answer as JSON, and it answers 404.") },
  { host: "b.example", ...lib.finding("blank-page", "note", "https://b.example/", "0 characters of text in the page itself, 95 inside noscript and 0 inside hidden elements. Fewer than 200 in each place.") },
  { host: "b.example", ...lib.finding("false-found", "unmeasured", "https://b.example/zz", "Could not measure: rate limited (429).") },
  lib.finding("pin-repository", "warn", "shared/villageOsOffer.ts", "The hub names https://github.com/someone/village-os as the repository. The repository is at https://github.com/ReGen-Civics/village-os."),
];
const SAMPLE_RUNS = { "a.example": { A: 40, B: 12, C: 300, D: 31 }, "b.example": { A: 4, B: 3, C: 0, D: 0 } };

test("finding: a rule may name its own test, and an unknown check or test is refused", () => {
  const own = lib.finding("must-contain", "fail", "https://a.example/llms.txt", "Missing.", { rule: "llms-cooperative-statement", test: "C" });
  assert.equal(own.test, "C");
  assert.deepEqual(own.detail, { rule: "llms-cooperative-statement" });
  assert.equal(lib.finding("must-contain", "fail", "u", "Missing.").test, "B");
  assert.equal(lib.finding("stale-words", "fail", "u", "Stale.").test, "D");
  assert.throws(() => lib.finding("no-such-check", "fail", "x", "y"), /Unknown check/);
  assert.throws(() => lib.finding("must-contain", "fail", "x", "y", { test: "E" }), /Unknown test/);
  // Every check that can fail has the words the summary needs.
  for (const [id, check] of Object.entries(lib.CHECKS)) {
    assert.ok(["A", "B", "C", "D"].includes(check.test), id);
    if (check.one) {
      assert.ok(check.many.includes("{n}"), `${id} says how many`);
      assert.ok(check.todo.length > 10, `${id} says what to do`);
    }
  }
});

test("scoreboard: failing checks of checks run, per host and test, with everything else kept apart", () => {
  const board = lib.buildScoreboard(SAMPLE_FINDINGS, ["a.example", "b.example", "c.example"], SAMPLE_RUNS);
  assert.deepEqual(board.rows.map((r) => r.host), ["a.example", "b.example", "c.example", "across services"]);
  assert.deepEqual(board.rows[0], { host: "a.example", A: 3, B: 0, C: 1, D: 1, ran: { A: 40, B: 12, C: 300, D: 31 }, warnings: 1, unmeasured: 0, notes: 0 });
  // A village's blank page is reported and never counted.
  assert.deepEqual(board.rows[1], { host: "b.example", A: 0, B: 1, C: 0, D: 0, ran: { A: 4, B: 3, C: 0, D: 0 }, warnings: 0, unmeasured: 1, notes: 1 });
  assert.deepEqual(board.rows[2], { host: "c.example", A: 0, B: 0, C: 0, D: 0, ran: { A: 0, B: 0, C: 0, D: 0 }, warnings: 0, unmeasured: 0, notes: 0 });
  assert.deepEqual(board.total, { host: "total", A: 3, B: 1, C: 1, D: 1, ran: { A: 44, B: 15, C: 300, D: 31 }, warnings: 2, unmeasured: 1, notes: 1 });
  assert.equal(board.failing, 6);
  const text = lib.renderScoreboard(board);
  const lines = text.split("\n");
  assert.equal(lines.length, 6);
  assert.match(lines[0], /^host\s+A readable\s+B understandable\s+C accurate\s+D current\s+warnings\s+unmeasured\s+not counted$/);
  assert.match(lines[1], /^a\.example\s+3\/40\s+0\/12\s+1\/300\s+1\/31\s+1\s+0\s+0$/);
  // A zero where checks ran is a pass. A dash where none ran is not.
  assert.match(lines[2], /^b\.example\s+0\/4\s+1\/3\s+-\s+-\s+0\s+1\s+1$/);
  assert.match(lines[3], /^c\.example\s+-\s+-\s+-\s+-\s+0\s+0\s+0$/);
  assert.match(lines[5], /^total\s+3\/44\s+1\/15\s+1\/300\s+1\/31\s+2\s+1\s+1$/);
  assert.equal(lib.boardCell(board.rows[2], "B"), "-");
  assert.equal(lib.boardCell(board.rows[1], "A"), "0/4");
  // A failing check ran, whatever the tally says: a cell never reads 2/0.
  const untallied = lib.buildScoreboard(SAMPLE_FINDINGS, ["a.example"], {});
  assert.equal(lib.boardCell(untallied.rows[0], "A"), "3/3");
});

test("scoreboard: exit codes, and a host that could not be measured is never a pass", () => {
  const failing = lib.buildScoreboard(SAMPLE_FINDINGS);
  assert.equal(lib.exitCodeFor(failing, { hosts: 2 }), 1);
  const warnOnly = lib.buildScoreboard(SAMPLE_FINDINGS.filter((f) => f.level !== "fail"));
  assert.equal(lib.exitCodeFor(warnOnly, { hosts: 2 }), 0);
  assert.equal(lib.exitCodeFor(warnOnly, { strict: true, hosts: 2 }), 1);
  assert.equal(lib.exitCodeFor(lib.buildScoreboard([]), { hosts: 2 }), 0);

  const nothingFails = lib.buildScoreboard(SAMPLE_FINDINGS.filter((f) => f.level === "unmeasured" || f.level === "note"));
  // One address that could not be measured does not change the exit code.
  assert.equal(lib.exitCodeFor(nothingFails, { strict: true, hosts: 2 }), 0);
  // A whole host that could not be measured does: nothing fails, and the run is still not a pass.
  // The first version exited 0 here, and the workflow then closed the issue with "The audit passed".
  const challenged = { host: "a.example", why: "bot challenge (403)" };
  assert.equal(lib.exitCodeFor(nothingFails, { hosts: 2, unmeasuredHosts: [challenged] }), 2);
  assert.equal(lib.exitCodeFor(lib.buildScoreboard([]), { hosts: 5, unmeasuredHosts: [challenged] }), 2);
  // Every host unmeasured: the run could not finish, whatever else it found.
  assert.equal(lib.exitCodeFor(lib.buildScoreboard([]), { hosts: 1, unmeasuredHosts: [challenged] }), 2);
  assert.equal(lib.exitCodeFor(failing, { hosts: 1, unmeasuredHosts: [challenged] }), 2);
  // Failures on the hosts that did answer still exit 1.
  assert.equal(lib.exitCodeFor(failing, { hosts: 2, unmeasuredHosts: [challenged] }), 1);
});

test("a run counts as a passing day only when it measured everything it set out to", () => {
  const clean = { unmeasuredHosts: [], notCovered: [], args: { hosts: [], max: null }, findings: [] };
  assert.equal(lib.runIsComplete(clean), true);
  // What the audit leaves out by the way it is set up does not hold a day back.
  assert.equal(lib.runIsComplete({ ...clean, notCovered: [{ host: "a", kind: "standing", what: "7 routes have no stored example." }] }), true);
  // Coverage lost in this run does.
  assert.equal(lib.runIsComplete({ ...clean, notCovered: [{ host: "a", kind: "lost", what: "40 addresses were not fetched: the request cap was reached." }] }), false);
  assert.equal(lib.runIsComplete({ ...clean, unmeasuredHosts: [{ host: "a", why: "bot challenge (403)" }] }), false);
  assert.equal(lib.runIsComplete({ ...clean, findings: [lib.finding("false-found", "unmeasured", "u", "Could not measure: rate limited (429).")] }), false);
  // A run of one host, or with --max, is a partial reading.
  assert.equal(lib.runIsComplete({ ...clean, args: { hosts: ["hub"], max: null } }), false);
  assert.equal(lib.runIsComplete({ ...clean, args: { hosts: [], max: 10 } }), false);
});

test("findings are grouped by host and check, and kinds of failure are ranked with what to do", () => {
  const groups = lib.groupFindings(SAMPLE_FINDINGS, "fail");
  assert.deepEqual(groups.map((g) => `${g.host} ${g.check} ${g.items.length}`), [
    "a.example never-say 1",
    "a.example stale-words 1",
    "a.example blank-page 2",
    "b.example agent-docs 1",
    "a.example own-title 1",
  ]);
  const kinds = lib.failureKindsRanked(SAMPLE_FINDINGS);
  assert.deepEqual(kinds.map((k) => `${k.test} ${k.check} ${k.count}`), ["C never-say 1", "D stale-words 1", "A blank-page 2", "B agent-docs 1", "A own-title 1"]);
  const stale = kinds[1];
  assert.equal(stale.headline, "1 place says something the live state no longer backs");
  assert.equal(stale.example, "https://a.example/llms.txt");
  assert.equal(stale.fault, "It invites people to follow Season 2 live, and Season 2 is paused.");
  // A rule's own advice wins over the check's, while every failure of the kind shares it.
  assert.match(stale.todo, /^Take the live-session lines out of llms\.txt/);
  const second = { host: "a.example", ...lib.finding("stale-words", "fail", "https://a.example/blog/x", "It tells people to join the sessions, and both live series are paused.", { rule: "join-the-sessions", fault: "It tells people to join the sessions, and both live series are paused.", todo: "Correct the blog lines (plan row 1.14)." }) };
  const mixed = lib.failureKindsRanked([...SAMPLE_FINDINGS, second]).find((k) => k.check === "stale-words");
  assert.deepEqual(mixed.rules, [{ id: "season2-follow-live", n: 1 }, { id: "join-the-sessions", n: 1 }]);
  // Two rules with two pieces of advice: the kind gives the check's general advice, and names both rules.
  assert.equal(mixed.todo, lib.CHECKS["stale-words"].todo);
  const mixedResult = sampleResult();
  mixedResult.findings = [...SAMPLE_FINDINGS, second];
  mixedResult.scoreboard = lib.buildScoreboard(mixedResult.findings, ["a.example", "b.example"], SAMPLE_RUNS);
  assert.match(lib.renderSummary(mixedResult).replace(/\n\s*/g, " "), /Example: a\.example\/llms\.txt\. It invites people to follow Season 2 live, and Season 2 is paused\. 2 rules are broken: season2-follow-live \(1\), join-the-sessions \(1\)\. To do: Read the switch when the words are asked for/);
  assert.equal(kinds[2].headline, "2 pages give a reader without JavaScript no words");
  assert.equal(kinds[2].todo, lib.CHECKS["blank-page"].todo);
  // One line per kind of failure, however many hosts it is on.
  const twoHosts = [...SAMPLE_FINDINGS, { host: "c.example", ...lib.finding("blank-page", "fail", "https://c.example/", "12 characters of text in the page itself.") }];
  const blank = lib.failureKindsRanked(twoHosts).find((k) => k.check === "blank-page");
  assert.equal(blank.count, 3);
  assert.deepEqual(blank.hosts, [{ host: "a.example", n: 2 }, { host: "c.example", n: 1 }]);
});

test("route groups: many failures on one template are named as one place", () => {
  const post = (i) => ({ host: "a.example", ...lib.finding("hidden-words", "fail", `https://a.example/community/post/${i}`, "0 characters.") });
  const items = [...Array.from({ length: 84 }, (_, i) => post(i)), ...["/ship/a", "/ship/b", "/ship/c", "/loi", "/apply", "/blog/x", "/blog/y"].map((p) => ({ host: "a.example", ...lib.finding("hidden-words", "fail", `https://a.example${p}`, "0 characters.") }))];
  assert.deepEqual(lib.routeGroups(items), [{ folder: "/community/post/", n: 84 }, { folder: "/ship/", n: 3 }]);
  const kind = lib.failureKindsRanked(items)[0];
  assert.deepEqual(kind.routes, [{ folder: "/community/post/", n: 84 }, { folder: "/ship/", n: 3 }]);
  // A handful of failures is not grouped.
  assert.deepEqual(lib.failureKindsRanked(items.slice(0, 5))[0].routes, []);
});

function sampleResult() {
  const board = lib.buildScoreboard(SAMPLE_FINDINGS, ["a.example", "b.example"], SAMPLE_RUNS);
  const result = {
    startedAt: "2026-12-23T20:00:00Z",
    finishedAt: "2026-12-23T20:05:00Z",
    public: false,
    args: { hosts: [], max: null, matrix: true },
    requests: { total: 321 },
    states: {
      "season2-paused": { value: true, whenTrue: "Season 2's live sessions are paused, so the rules against saying they run live were applied.", whenFalse: "Season 2's live sessions are running, so the rules against saying they run live were not applied." },
      "open-access-paused": { value: false, whenTrue: "The monthly Open Access sessions are paused.", whenFalse: "The monthly Open Access sessions are running, so the rules against saying they run were not applied." },
      "interop-circle-paused": { value: null, whenTrue: "Paused.", whenFalse: "Meeting.", note: "Reason: it answers 503." },
    },
    exampleCampaigns: ["Harmony Valley Ecovillage"],
    versions: {
      pinned: "1.2.0",
      pinnedRepository: "https://github.com/someone/village-os",
      latest: "1.6.2",
      releasesBehind: { count: 204, complete: true },
      villages: [{ host: "b.example", version: "1.6.2" }],
    },
    runs: SAMPLE_RUNS,
    unmeasuredHosts: [],
    offerings: [
      { id: "game", name: "The game", page: "https://a.example/", description: "llms", cells: { words: "yes", linked: "yes", described: "yes", open: "yes" } },
      { id: "tools", name: "Tools Library", page: "https://a.example/tools", description: "none", cells: { words: "no", linked: "no", described: "no", open: "none" } },
    ],
    hosts: [
      {
        hostname: "a.example",
        row: "a.example",
        kind: "site",
        label: "The hub",
        description: "One sentence.",
        requests: 300,
        files: [{ path: "/robots.txt", state: "present", expected: true, note: "answers 200" }],
        sitemap: { total: 3, onHost: 3, dated: 3, days: 1 },
        pageCounts: { fetched: 3, inPage: 1, hiddenWords: 0, blank: 2, private: 0, publicNoIndex: 0, redirected: 0, failed: 0 },
        probes: { asked: 24, found: 21 },
        matrix: { crawlers: 16, addresses: [{ url: "https://a.example/", same: 16, different: 0, unmeasured: 0 }] },
        pages: [
          {
            url: "https://a.example/x",
            status: 200,
            words: { all: 1, outsideNoscript: 0, visible: 0, own: 0, shared: 0, insideNoscript: 0, insideHidden: 0 },
            title: "Home | pipe",
            titleIs: "the home page's",
            description: "The home description.",
            jsonLdTypes: ["FAQPage"],
            sources: ["sitemap"],
          },
        ],
        notes: [],
      },
      { hostname: "b.example", row: "b.example", kind: "village", label: "A village running Village OS", requests: 21, files: [], pages: [], notes: [] },
    ],
    findings: SAMPLE_FINDINGS,
    notCovered: [
      { host: "a.example", kind: "lost", what: "40 addresses were not fetched: the request cap was reached.", addresses: ["https://a.example/later"] },
      { host: "a.example", kind: "standing", what: "7 public routes that take a parameter have no stored example in facts.json." },
    ],
    scoreboard: board,
    exitCode: lib.exitCodeFor(board, { hosts: 2 }),
    outFiles: { markdown: "out/audit.md", json: "out/audit.json" },
  };
  result.complete = lib.runIsComplete(result);
  return result;
}

test("summary: the scoreboard, what the tests do not measure, the worst kinds with what to do, and what was not covered", () => {
  const text = lib.renderSummary(sampleResult());
  const lines = text.split("\n");
  const flat = text.replace(/\n\s*/g, " ");
  // The first sentence says that a village's own pages are reported and never counted.
  assert.match(flat, /^LLM audit of 2 hosts, 2026-12-23T20:05:00Z, 321 requests\. A village's own pages are reported and never counted\. /);
  assert.match(text, /Failing checks \/ checks run, by host and by test of the plan/);
  assert.match(flat, /A dash means no check of that test ran there, which is not a pass\./);
  assert.match(text, /What each test does not measure yet\n {2}A: /);
  assert.match(text, /\n {2}C: [^\n]+\n {2}D: Whether a generated file equals a fresh build[^\n]+\n\n/);
  for (const t of lib.TESTS) assert.ok(lib.NOT_MEASURED_YET[t.id].length > 20, `test ${t.id} says what it does not measure yet`);
  // Each kind of failure says what it is, gives an example with what the page got wrong, and says what to do.
  assert.match(text, /The 5 worst kinds of failure\n 1\. \[C\] 1 place says something untrue today on a\.example\.\n {4}Example: a\.example\/fund\. It puts a percentage in front of the word return/);
  assert.match(text, / 2\. \[D\] 1 place says something the live state no longer backs on a\.example\.\n {4}Example: a\.example\/llms\.txt\. It invites people to follow Season 2 live, and Season 2 is paused\.\n {4}To do: Take the live-session lines out of llms\.txt/);
  assert.match(text, / 3\. \[A\] 2 pages give a reader without JavaScript no words on a\.example\.\n {4}Example: a\.example\/x\.\n {4}To do: Write each page's words into the page itself \(plan rows 2\.5a and 2\.5b\)\./);
  // Three lines for a kind: what it is, an example, what to do.
  assert.equal(lines.filter((line) => /^ {4}Example: /.test(line)).length, 5);
  assert.equal(lines.filter((line) => /^ {4}To do: /.test(line)).length, 5);
  // The warnings are printed, the one about the pin first.
  assert.match(text, /Warnings \(2\)\n {2}across services shared\/villageOsOffer\.ts: The hub names[\s\S]*\n {2}a\.example \/z: Listed in the sitemap/);
  assert.match(flat, /The hub's Village OS pin is 1\.2\.0\. It is 204 releases behind the latest, 1\.6\.2\. The pin is moved by hand, so this is printed and never fails\./);
  assert.match(text, /Could not measure \(1\)\. These are not failures and they are not passes\./);
  assert.match(text, /Not covered by this run\n {2}a\.example: 40 addresses were not fetched/);
  assert.match(text, /Full report: out\/audit\.md\nExit 1\. 6 checks fail\. 2 warnings\.$/);
  // Nothing is cut short, and no line but the scoreboard's is longer than 100 characters.
  assert.equal(text.includes("..."), false);
  const board = lib.renderScoreboard(sampleResult().scoreboard).split("\n");
  for (const line of lines) if (!board.includes(line)) assert.ok(line.length <= 100, `a line of ${line.length} characters: ${line}`);
  assert.ok(lines.length < 70, `${lines.length} lines`);

  const clean = sampleResult();
  clean.findings = [];
  clean.notCovered = [];
  clean.scoreboard = lib.buildScoreboard([], ["a.example"], SAMPLE_RUNS);
  clean.exitCode = 0;
  clean.complete = true;
  clean.versions.releasesBehind = { count: 0, complete: true };
  const cleanText = lib.renderSummary(clean);
  assert.match(cleanText, /No check fails\.[\s\S]*It is level with the latest release\.[\s\S]*Exit 0\. Nothing fails\. 0 warnings\./);
  const floor = sampleResult();
  floor.versions.releasesBehind = { count: 600, complete: false };
  assert.match(lib.renderSummary(floor), /It is at least 600 releases behind the latest/);
});

test("summary: a village behind the latest release is never pushed off the screen by a crowd of small warnings", () => {
  const many = [
    ...Array.from({ length: 30 }, (_, i) => ({ host: "a.example", ...lib.finding("own-description", "warn", `https://a.example/p${i}`, "The page has no description.") })),
    { host: "a.example", ...lib.finding("listed-redirect", "warn", "https://a.example/old", "Listed in the sitemap, and it sends the reader to https://a.example/new.") },
    { host: "b.example", ...lib.finding("village-version", "warn", "https://b.example/api/platform/info", "The village reports version 1.6.1. The latest release is 1.6.2.") },
    lib.finding("pin-repository", "warn", "shared/villageOsOffer.ts", "The hub names another address as the repository."),
  ];
  const lines = lib.warningLines(many);
  assert.equal(lines.total, 33);
  assert.deepEqual(lines.lines.map((line) => line.text), [
    "b.example /api/platform/info: The village reports version 1.6.1. The latest release is 1.6.2.",
    "across services shared/villageOsOffer.ts: The hub names another address as the repository.",
    "30 of one kind: A page has no description of its own. Each is in the full report.",
    "a.example /old: Listed in the sitemap, and it sends the reader to https://a.example/new.",
  ]);
  const result = sampleResult();
  result.findings = many;
  result.scoreboard = lib.buildScoreboard(many, ["a.example", "b.example"], SAMPLE_RUNS);
  result.exitCode = 0;
  const text = lib.renderSummary(result);
  assert.match(text, /Warnings \(33\)\n {2}b\.example \/api\/platform\/info: The village reports version 1\.6\.1\. The latest release is 1\.6\.2\./);
  assert.deepEqual(lib.warningLines([]), { total: 0, lines: [] });
});

test("summary: the kinds of failure below the ten get one line, with their count by test", () => {
  const checks = ["never-say", "stale-words", "crawler-differs", "example-unlabelled", "public-noindex", "false-found", "advertised-blocked", "advertised-dead", "page-status", "blank-page", "hidden-words", "llms-file", "sitemap-lastmod"];
  const result = sampleResult();
  result.findings = checks.flatMap((check, i) => Array.from({ length: i < 10 ? 1 : 3 }, (_, n) => ({ host: "a.example", ...lib.finding(check, "fail", `https://a.example/${check}/${n}`, "A failure.") })));
  result.scoreboard = lib.buildScoreboard(result.findings, ["a.example"], SAMPLE_RUNS);
  const text = lib.renderSummary(result);
  assert.match(text, /The ten worst kinds of failure\n 1\. \[C\] /);
  assert.equal(text.split("\n").filter((line) => /^ {4}To do: /.test(line)).length, 10);
  // hidden-words (A), llms-file (B) and sitemap-lastmod (D), three checks each.
  assert.match(text.replace(/\n\s*/g, " "), /And 3 more kinds of failure, 9 failing checks in all: 3 under A, 3 under B, 3 under D\. The full report lists each\./);
  assert.match(lib.renderSummaryMarkdown(result), /\nAnd 3 more kinds of failure, 9 failing checks in all: 3 under A, 3 under B, 3 under D\. The full report lists each\.\n/);
});

test("status: the few facts the workflow reads, one to a line", () => {
  const result = sampleResult();
  assert.equal(lib.statusLines(result), "exit=1\nfailing=6\ncomplete=no\nheld_back=0\nheld_back_rose=no\nnew_kinds=0\n");
  const copy = lib.publicCopy(result);
  copy.history = lib.updateHistory({ days: [], last: null }, { day: "2026-12-23", A: 3, B: 1, D: 1, complete: false, kinds: lib.failureKinds(copy.findings, copy.heldBack.total) });
  assert.match(lib.statusLines(copy), /^exit=1\nfailing=6\ncomplete=no\nheld_back=1\nheld_back_rose=yes\nnew_kinds=0\n$/);
  const clean = sampleResult();
  clean.findings = [];
  clean.notCovered = [];
  clean.scoreboard = lib.buildScoreboard([], ["a.example"], SAMPLE_RUNS);
  clean.exitCode = 0;
  clean.complete = lib.runIsComplete(clean);
  assert.match(lib.statusLines(clean), /^exit=0\nfailing=0\ncomplete=yes\n/);
  // Every line is a name, an equals sign and a word or a number: nothing a site wrote can reach the workflow this way.
  for (const line of lib.statusLines(copy).trim().split("\n")) assert.match(line, /^[a-z_]+=(?:yes|no|\d+)$/);
});

test("summary: a run that could not measure a host never ends on words that read as a pass", () => {
  const unmeasured = sampleResult();
  unmeasured.findings = [{ host: "a.example", ...lib.finding("page-status", "unmeasured", "https://a.example/", "Could not measure this host: its home page answers with a bot challenge (403).") }];
  unmeasured.unmeasuredHosts = [{ host: "a.example", why: "bot challenge (403)" }];
  unmeasured.notCovered = [{ host: "a.example", kind: "lost", what: "The host could not be measured (bot challenge (403)), so none of its checks ran." }];
  unmeasured.scoreboard = lib.buildScoreboard(unmeasured.findings, ["a.example", "b.example"], { "b.example": { A: 4, B: 3, C: 0, D: 0 } });
  unmeasured.exitCode = lib.exitCodeFor(unmeasured.scoreboard, { hosts: 2, unmeasuredHosts: unmeasured.unmeasuredHosts });
  unmeasured.complete = lib.runIsComplete(unmeasured);
  assert.equal(unmeasured.exitCode, 2);
  const text = lib.renderSummary(unmeasured);
  assert.match(text, /Exit 2\. No check fails, and 1 host could not be measured: a\.example\. That is not a pass\.$/);
  assert.equal(/Nothing fails/.test(text), false);
  // Its row shows dashes, never zeros that read as passes.
  assert.match(text, /\na\.example\s+-\s+-\s+-\s+-\s+0\s+1\s+0\n/);

  // Every host unmeasured.
  unmeasured.unmeasuredHosts.push({ host: "b.example", why: "rate limited (429)" });
  unmeasured.exitCode = lib.exitCodeFor(unmeasured.scoreboard, { hosts: 2, unmeasuredHosts: unmeasured.unmeasuredHosts });
  assert.match(lib.renderSummary(unmeasured), /Exit 2\. No host could be measured, so the run could not finish\./);

  // Failures on one host while another could not be measured: exit 1, and the last line names the host.
  const mixed = sampleResult();
  mixed.unmeasuredHosts = [{ host: "b.example", why: "no answer" }];
  assert.match(lib.renderSummary(mixed), /Exit 1\. 6 checks fail\. 2 warnings\. Not measured: b\.example\.$/);

  // Nothing fails and one address could not be measured: exit 0, said plainly as not a passing day.
  const partial = sampleResult();
  partial.findings = [{ host: "b.example", ...lib.finding("false-found", "unmeasured", "https://b.example/zz", "Could not measure: rate limited (429).") }];
  partial.notCovered = [];
  partial.scoreboard = lib.buildScoreboard(partial.findings, ["a.example", "b.example"], SAMPLE_RUNS);
  partial.exitCode = 0;
  partial.complete = lib.runIsComplete(partial);
  assert.equal(partial.complete, false);
  assert.match(lib.renderSummary(partial).replace(/\n\s*/g, " "), /Exit 0\. No check fails\. 0 warnings\. Some things could not be measured or were left out, so this run does not count as a passing day\.$/);
  assert.equal(/Nothing fails/.test(lib.renderSummary(partial)), false);
});

test("summary: the days in a row and what is new since the last run", () => {
  const result = sampleResult();
  const earlier = lib.updateHistory({ days: [], last: null }, { day: "2026-12-22", A: 2, B: 0, D: 0, complete: true, kinds: { "a.example | blank-page": 2 } });
  result.history = lib.updateHistory(earlier, { day: "2026-12-23", A: 3, B: 1, D: 1, complete: false, kinds: lib.failureKinds(result.findings) });
  const text = lib.renderSummary(result);
  assert.match(text, /Days in a row with A, B and D at zero and everything measured: 0 of 14\./);
  assert.match(text, /New since the last run \(2026-12-22\): 4 new kinds of failure: /);
  const first = sampleResult();
  first.history = lib.updateHistory({ days: [], last: null }, { day: "2026-12-23", A: 0, B: 0, D: 0, complete: true, kinds: {} });
  assert.match(lib.renderSummary(first), /Days in a row with A, B and D at zero and everything measured: 1 of 14\.\nNew since the last run: there is no earlier run to compare with\./);
  // A run by hand with no history prints neither line.
  assert.equal(/Days in a row/.test(lib.renderSummary(sampleResult())), false);
});

test("summary as Markdown: only the scoreboard is a code block, and nothing a site wrote can be read as Markdown", () => {
  const result = sampleResult();
  // An address a site controls, made to look like a link, a mention and a heading.
  result.findings = [
    ...result.findings,
    { host: "a.example", ...lib.finding("page-status", "fail", "https://a.example/x)[click](https://evil.example)@someone`#", "The address answers 404. Listed in: sitemap.") },
    { host: "a.example", ...lib.finding("listed-redirect", "warn", "https://a.example/w", "Listed in the sitemap, and it sends the reader to https://evil.example/[x](y) @team `code`.") },
  ];
  result.scoreboard = lib.buildScoreboard(result.findings, ["a.example", "b.example"], SAMPLE_RUNS);
  const md = lib.renderSummaryMarkdown(result);
  assert.equal(md.split("```").length, 3, "one code block, the scoreboard");
  assert.match(md, /```text\nhost\s+A readable/);
  assert.match(md, /\*\*What each test does not measure yet\*\*\n\n- A: /);
  assert.match(md, /1\. \[C\] 1 place says something untrue today on a\.example\.\n {3}- Example: `a\.example\/fund`\. It puts a percentage/);
  assert.match(md, / {3}- To do: Take the live-session lines out of llms\.txt/);
  // Every address, and every sentence that carries one, sits inside a code span with its backticks taken out.
  const outside = md.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  for (const risky of ["evil.example", "@someone", "@team", "[click]", "[x](y)"]) {
    assert.equal(outside.includes(risky), false, `"${risky}" must not sit outside a code span`);
  }
  assert.match(md, /`a\.example\/x\)\[click\]\(https:\/\/evil\.example\)@someone%60`/);
});

test("report: every failure names its check, its rule and its address, and quotes what the page said", () => {
  const md = lib.renderMarkdown(sampleResult());
  assert.match(md.split("\n")[2], /^A village's own pages are reported and never counted\./);
  assert.match(md, /\| a\.example \| 3\/40 \| 0\/12 \| 1\/300 \| 1\/31 \| 1 \| 0 \| 0 \|/);
  assert.match(md, /\| b\.example \| 0\/4 \| 1\/3 \| - \| - \| 0 \| 1 \| 1 \|/);
  assert.match(md, /What each test does not measure yet:\n\n- A readable: /);
  // The rows of things we run, at the top.
  assert.match(md, /## What we run, row by row\n\n[^\n]+\n\n\| what we run \| official page \| words in the page itself \| linked from its host's llms\.txt \| description for machines \| open to crawlers \|/);
  assert.match(md, /\| The game \| a\.example \| yes \| yes \| yes \(llms\) \| yes \|/);
  assert.match(md, /\| Tools Library \| a\.example\/tools \| NO \| NO \| NO \(none\) \| - \|/);
  assert.match(md, /- https:\/\/a\.example\/llms\.txt: It invites people to follow Season 2 live, and Season 2 is paused\. Rule: `season2-follow-live`\. Why: While Season 2 is paused, no page says people can follow it live \(plan 4\.3\)\. Matched text: "Follow Season Two LIVE"\. In context: "Anyone can Follow Season Two LIVE, and land projects"\./);
  assert.match(md, /Rule: `return-promise-number-first`\. Why: No page promises a return \(plan 4\.3\)\. Matched text: "12% annual return"\./);
  assert.match(md, /check `blank-page`, 2 findings/);
  assert.match(md, /- https:\/\/a\.example\/x: 0 characters of text in the page itself/);
  assert.match(md, /- https:\/\/a\.example\/x: The page carries the home page's title\. Title: "Home \| pipe"\./);
  // What was lost in this run is kept apart from what the audit leaves out by design.
  assert.match(md, /## What this run did not cover\n\nLost in this run:\n\n- a\.example: 40 addresses were not fetched/);
  assert.match(md, /Left out by the way the audit is set up:\n\n- a\.example: 7 public routes that take a parameter have no stored example/);
  assert.match(md, /## Could not measure\n\n[^\n]+\n\n- b\.example, A made-up address answers as if it exists: https:\/\/b\.example\/zz: Could not measure: rate limited \(429\)\./);
  // Each state as a sentence that is true today.
  assert.match(md, /- `season2-paused`: Season 2's live sessions are paused, so the rules against saying they run live were applied\./);
  assert.match(md, /- `open-access-paused`: The monthly Open Access sessions are running, so the rules against saying they run were not applied\./);
  assert.match(md, /- `interop-circle-paused` could not be read, so the rules that wait on it did not run\. Reason: it answers 503\./);
  assert.equal(/does not hold\. .*are paused/.test(md), false, "a state line never says two opposite things");
  assert.match(md, /- The hub's Village OS pin is 1\.2\.0\. It is 204 releases behind the latest, 1\.6\.2\./);
  assert.match(md, /- The pin names the repository as https:\/\/github\.com\/someone\/village-os\./);
  // A kind that holds one rule names it. A kind that holds several names them all, once.
  assert.match(md, /\n\d+\. \[D\] 1 place says something the live state no longer backs on a\.example\. Hosts: a\.example 1\.\n {3}- Example: a\.example\/llms\.txt\. It invites people to follow Season 2 live, and Season 2 is paused\. Rule: `season2-follow-live`\.\n/);
  assert.match(md, /### Reported, not counted\n\n\*\*A page gives a reader without JavaScript no words\*\* \(A readable, check `blank-page`, 1 finding\)\n\n- https:\/\/b\.example\/: 0 characters/);
  assert.match(md, /## Across services\n\n- shared\/villageOsOffer\.ts: The hub names https:\/\/github\.com\/someone\/village-os as the repository/);
  assert.match(md, /\| \/x \| 200 \| 0 \/ 0 \/ 0 \/ 0 \| 1 \/ 0 \| Home \\\| pipe \| FAQPage \| sitemap \|/);
  assert.match(md, /Made-up addresses asked: 24\. Answered as if they exist: 21\./);
  assert.match(md, /Addresses fetched: 3\. Pages with their words in the page itself: 1\. With words only in noscript or hidden elements: 0\. With no words: 2\./);
});

test("state lines: one sentence, true today, for either answer", () => {
  const def = { whenTrue: "Season 2's live sessions are paused.", whenFalse: "Season 2's live sessions are running." };
  assert.equal(lib.stateLine("season2-paused", { value: true, ...def }), "`season2-paused`: Season 2's live sessions are paused.");
  assert.equal(lib.stateLine("season2-paused", { value: false, ...def }), "`season2-paused`: Season 2's live sessions are running.");
  assert.match(lib.stateLine("season2-paused", { value: null, ...def, note: "Reason: it answers 503." }), /could not be read, so the rules that wait on it did not run\. Reason: it answers 503\.$/);
});

test("public copy: checks and addresses are named, nothing a page said is quoted, sensitive findings are held back", () => {
  const result = sampleResult();
  const copy = lib.publicCopy(result);
  // The original is left as it was.
  assert.equal(result.findings.length, SAMPLE_FINDINGS.length);
  assert.equal(result.hosts[0].pages[0].title, "Home | pipe");
  assert.equal(copy.public, true);
  assert.equal(copy.findings.length, SAMPLE_FINDINGS.length - 1);
  assert.deepEqual(copy.heldBack, { total: 1, failing: 1 });
  assert.equal(copy.findings.some((f) => f.detail?.quotes || f.detail?.matches), false);
  assert.equal(copy.hosts[0].pages[0].title, undefined);
  assert.equal(copy.hosts[0].pages[0].description, undefined);
  assert.equal(copy.exampleCampaigns, undefined);
  // The scoreboard still counts what is held back, in a row of its own that names no host.
  assert.deepEqual(copy.scoreboard.rows.map((r) => r.host), ["a.example", "b.example", "across services", "held back"]);
  assert.equal(copy.scoreboard.rows[0].C, 0);
  assert.equal(copy.scoreboard.rows[3].C, 1);
  assert.equal(copy.scoreboard.failing, result.scoreboard.failing);

  const everything = `${lib.renderMarkdown(copy)}\n${lib.renderSummary(copy)}\n${lib.renderSummaryMarkdown(copy)}\n${JSON.stringify(copy)}`;
  for (const said of ["Follow Season Two LIVE", "Anyone can Follow", "12% annual return", "The treasury targets", "Home | pipe", "Home \\| pipe", "The home description.", "Harmony Valley"]) {
    assert.equal(everything.includes(said), false, `the public copy must not quote "${said}"`);
  }
  assert.equal(everything.includes("return-promise-number-first"), false, "a held-back finding names no rule");
  assert.equal(everything.includes("https://a.example/fund"), false, "a held-back finding names no address");
  assert.equal(everything.includes("a.example/fund"), false, "a held-back finding names no address");
  assert.equal(everything.includes("percentage in front of"), false, "a held-back finding does not say what the page got wrong");
  const md = lib.renderMarkdown(copy);
  assert.match(md, /This is the public copy\. It names each check and each address and quotes nothing a page said\./);
  assert.match(md, /- https:\/\/a\.example\/llms\.txt: It invites people to follow Season 2 live, and Season 2 is paused\. Rule: `season2-follow-live`\. Why: While Season 2 is paused, no page says people can follow it live \(plan 4\.3\)\.\n/);
  assert.match(md, /1 finding is counted in the scoreboard's "held back" row and left out of this public copy\./);
  assert.match(md, /\| \/x \| 200 \| 0 \/ 0 \/ 0 \/ 0 \| 1 \/ 0 \| the home page's \| FAQPage \| sitemap \|/);
  // The public words say what is true: nobody is sent a held-back finding.
  const summary = lib.renderSummary(copy);
  assert.match(summary.replace(/\n\s*/g, " "), /1 finding is held back from this public report\. They are about money, the cooperative or a person\. Nobody is sent them: someone with the repository runs the audit on their own computer to read them\./);
  assert.equal(/go to the people who hold those questions/.test(everything), false);
  assert.match(summary, /Full report: the file audit\.md in the artifact llm-audit-report, on the run's page/);
  assert.equal(summary.includes("out/audit.md"), false, "a public summary names no path on the build machine");
  assert.match(summary, /Exit 1\. 6 checks fail\. 2 warnings\./);
  // In the history a held-back finding has one name, with no host and no rule.
  assert.deepEqual(Object.keys(lib.failureKinds(copy.findings, copy.heldBack.total)).filter((k) => /held|return/.test(k)), ["held back"]);
});

// ==== Our own words ====

test("the writing rules hold in every file of the audit", () => {
  const dash = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);
  const banned = new RegExp(
    `\\b(?:${[
      "delve", "tapestry", "foster", "leverage", "embark", "vibrant", "crucial", "groundbreaking", "nurture",
      "unlock", "unleash", "seamless", "robust", "comprehensive", "cutting-edge", "empower", "utilize",
      "straightforward", "genuinely", "honestly", "rather than", "it's worth noting", "in conclusion",
      "testament to", "beacon of", "transformative journey",
    ].join("|")})`,
    "i",
  );
  const contrast = /\bnot (?:just|only) [^.\n]{1,60}, (?:but|it's)\b|\bisn't about\b/i;
  for (const file of ["./README.md", "./facts.json", "./lib.mjs", "./audit.mjs", "./index.js", "../../.github/workflows/llm-audit.yml"]) {
    const text = read(file);
    assert.equal(dash.test(text), false, `${file} has an em or en dash`);
    const word = banned.exec(text);
    assert.equal(word, null, `${file} uses "${word?.[0]}"`);
    const framed = contrast.exec(text);
    assert.equal(framed, null, `${file} uses contrast framing: "${framed?.[0]}"`);
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      assert.ok(code === 10 || code === 13 || code === 9 || (code >= 32 && code <= 126), `${file} has a character outside plain ASCII at ${i} (code ${code})`);
    }
  }
});

test("the workflow asks for no more than it needs, and cannot mistake a crash for failing checks", () => {
  const yml = read("../../.github/workflows/llm-audit.yml");
  // Two permissions and no other.
  const permissions = /\npermissions:\n((?: {2}[^\n]+\n)+)/.exec(yml)[1].trim().split("\n").map((line) => line.trim());
  assert.deepEqual(permissions, ["contents: read", "issues: write"]);
  assert.equal(/pull_request_target|git push|git commit|secrets\./.test(yml), false);
  // The unit test step loads the runner itself, so a pull request that breaks audit.mjs fails.
  assert.match(yml, /node --check scripts\/llm-audit\/audit\.mjs\n\s+node scripts\/llm-audit\/audit\.mjs --help > \/dev\/null\n\s+node --test scripts\/llm-audit\//);
  assert.match(yml, /grep -Eq 'pass \[1-9\]\[0-9\]\*\$' llm-audit-tests\.log/);
  // Exit 1 is read as failing checks only when the audit wrote its report.
  assert.match(yml, /if \[ "\$code" = "1" \]; then\n\s+for file in audit\.json summary\.md status\.txt summary\.txt; do\n\s+if \[ ! -s "llm-audit-out\/\$file" \]; then[\s\S]{0,160}code=2/);
  // The live audit never runs on a pull request, and what it publishes is the public copy.
  assert.match(yml, /name: Audit the live sites\n\s+id: audit\n\s+if: github\.event_name != 'pull_request'/);
  assert.match(yml, /audit\.mjs --public \$sample --history llm-audit-out\/history-before\.txt --out llm-audit-out/);
  // The scheduled run carries no crawler's name: the hub's crawler log cannot tell the audit from a visit yet.
  assert.match(yml, /sample="--no-matrix"\n\s+if \[ "\$CRAWLER_SAMPLE" = "true" \]; then sample=""; fi/);
  // The issue closes only on a run that found nothing failing and measured everything.
  assert.match(yml, /if \[ "\$CODE" = "0" \] && \[ "\$COMPLETE" = "yes" \]; then\n\s+if \[ "\$state" = "OPEN" \]; then\n\s+gh issue close/);
  assert.equal(/The audit passed/.test(yml), false);
  assert.equal(yml.split("gh issue close").length, 2, "one place closes the issue");
  // Only words and numbers the audit made itself reach the step outputs.
  assert.match(yml, /grep -E '\^\(complete\|held_back\|held_back_rose\|new_kinds\)=\(yes\|no\|\[0-9\]\+\)\$' llm-audit-out\/status\.txt >> "\$GITHUB_OUTPUT"/);
});

test("the crawler list names sixteen crawlers, each with its own token in its user agent", () => {
  assert.equal(lib.CRAWLERS.length, 16);
  assert.equal(new Set(lib.CRAWLERS.map((c) => c.token.toLowerCase())).size, 16);
  for (const crawler of lib.CRAWLERS) {
    assert.ok(crawler.userAgent.toLowerCase().includes(crawler.token.toLowerCase()), crawler.token);
  }
  assert.match(lib.READER_USER_AGENT, /^regen-llm-audit\/1\.0 \(\+https:\/\/github\.com\/Rieki777\/ReGenCivics\.Earth\/tree\/main\/scripts\/llm-audit\)$/);
  assert.deepEqual(lib.UNKNOWN_PATHS, ["/zz-llm-audit-not-here", "/.well-known/zz-llm-audit-not-here"]);
});

test("small helpers", () => {
  assert.equal(lib.normaliseAddress("HTTPS://Example.org/a/#top"), "https://example.org/a");
  assert.equal(lib.normaliseAddress("https://example.org"), "https://example.org/");
  assert.equal(lib.normaliseAddress("/b?x=1", "https://example.org/a"), "https://example.org/b?x=1");
  assert.equal(lib.normaliseAddress("not an address"), null);
  assert.equal(lib.sameHost("https://a.example/x", "https://A.example/y"), true);
  assert.equal(lib.sameHost("https://a.example/x", "https://www.a.example/y"), false);
  assert.equal(lib.looksLikeHtml("\n <!DOCTYPE html><html>"), true);
  assert.equal(lib.looksLikeHtml("# Title"), false);
  assert.equal(lib.decodeEntities("&amp;&#39;&#x27;&nosuch;&constructor;"), "&''&nosuch;&constructor;");
  assert.equal(lib.sha256("a").length, 64);
});
