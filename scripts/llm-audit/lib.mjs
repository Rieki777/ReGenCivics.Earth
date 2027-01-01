/**
 * LLM audit: the parts that only compute.
 *
 * Every function here takes text or plain data in and gives plain data back.
 * Nothing makes a request, reads a file or looks at the clock, so each one has
 * a unit test in lib.test.mjs. audit.mjs does the fetching and calls these.
 *
 * Why the care: this audit tells people whether AI assistants can read our
 * sites. A check that passes when it should fail is worse than no check, so
 * each rule below says what it measures and each has a test that must fail.
 *
 * Node 22, built-ins only.
 */
import { createHash } from "node:crypto";

// ==== Who is reading ====

/** How the audit names itself on every plain request. */
export const READER_USER_AGENT =
  "regen-llm-audit/1.0 (+https://github.com/Rieki777/ReGenCivics.Earth/tree/main/scripts/llm-audit)";

/**
 * The crawlers the audit speaks as, and the robots.txt name (token) of each.
 * The strings follow each vendor's published format where one exists. The
 * others carry the token inside a browser-style string. A newer version number
 * changes nothing here: robots.txt matches on the token alone.
 */
export const CRAWLERS = [
  {
    token: "GPTBot",
    userAgent:
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.4; +https://openai.com/gptbot",
  },
  {
    token: "OAI-SearchBot",
    userAgent:
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot",
  },
  {
    token: "ChatGPT-User",
    userAgent:
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
  },
  {
    token: "ClaudeBot",
    userAgent:
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
  },
  {
    token: "Claude-SearchBot",
    userAgent:
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +Claude-SearchBot@anthropic.com)",
  },
  {
    token: "Claude-User",
    userAgent:
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
  },
  {
    token: "PerplexityBot",
    userAgent:
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
  },
  {
    token: "Perplexity-User",
    userAgent:
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)",
  },
  {
    token: "Googlebot",
    userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  },
  {
    token: "bingbot",
    userAgent: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  },
  {
    token: "Applebot",
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)",
  },
  { token: "CCBot", userAgent: "CCBot/2.0 (https://commoncrawl.org/faq/)" },
  {
    token: "meta-externalagent",
    userAgent: "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
  },
  {
    token: "MistralAI-User",
    userAgent:
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; MistralAI-User/1.0; +https://docs.mistral.ai/robots)",
  },
  { token: "DuckAssistBot", userAgent: "DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)" },
  {
    token: "Amazonbot",
    userAgent:
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot) Chrome/119.0.6045.214 Safari/537.36",
  },
];

/** Made-up addresses. A site that answers "found" for these answers "found" for anything. */
export const UNKNOWN_PATHS = ["/zz-llm-audit-not-here", "/.well-known/zz-llm-audit-not-here"];

/** The one host the run's GitHub token may be sent to. */
export const GITHUB_API_HOST = "api.github.com";

/**
 * The headers for a call to GitHub's API. The token only raises the limit on
 * a few public calls. It is attached for GitHub's API host and for no other
 * address, whatever the facts file names.
 */
export function githubHeaders(url, token) {
  const headers = { "x-github-api-version": "2022-11-28" };
  const u = safeUrl(url);
  if (token && u && u.protocol === "https:" && u.hostname === GITHUB_API_HOST) headers.authorization = `Bearer ${token}`;
  return headers;
}

// ==== The plan's four tests, and the checks under each ====

/** Tests A to D of docs/planning/LLM_DISCOVERABILITY_PLAN.md, section 1. */
export const TESTS = [
  { id: "A", name: "readable" },
  { id: "B", name: "understandable" },
  { id: "C", name: "accurate" },
  { id: "D", name: "current" },
];

/**
 * Every check the audit can report.
 *
 *   test    which test of the plan it belongs to
 *   weight  how much it matters when findings are ranked
 *   title   its plain name, for the full report
 *   one     the same as a count of one, for the summary ("1 page ...")
 *   many    the same as a count of many, with {n} where the number goes
 *   todo    what to do about it, with the plan row that holds the work
 *
 * A check with no "one" only ever warns, so the summary never counts it.
 */
export const CHECKS = {
  // A, readable
  "crawler-differs": {
    test: "A", weight: 98, title: "A crawler gets a different answer from other readers",
    one: "1 time a crawler got a different answer from other readers",
    many: "{n} times a crawler got a different answer from other readers",
    todo: "Serve one page to every reader who is not signed in (plan section 9).",
  },
  "public-noindex": {
    test: "A", weight: 94, title: "A public page asks not to be indexed",
    one: "1 public page asks search engines to leave it out",
    many: "{n} public pages ask search engines to leave them out",
    todo: "Take the noindex mark off. If the page is a private screen, add it to mayBePrivate in facts.json (plan row 2.6).",
  },
  "false-found": {
    test: "A", weight: 92, title: "A made-up address answers as if it exists",
    one: "1 made-up address answers as if it exists",
    many: "{n} made-up addresses answer as if they exist",
    todo: "Answer 404 for an address that does not exist (plan rows 2.2, 2.12 and 2.14).",
  },
  "advertised-blocked": {
    test: "A", weight: 90, title: "robots.txt blocks an address the site points crawlers to",
    one: "robots.txt keeps crawlers out of 1 address the site points them to",
    many: "robots.txt keeps crawlers out of {n} addresses the sites point them to",
    todo: "Open those addresses in robots.txt (plan row 2.3).",
  },
  "agent-docs-blocked": {
    test: "A", weight: 88, title: "robots.txt blocks the documents a village keeps for assistants",
    one: "A village's robots.txt keeps crawlers out of 1 document it keeps for assistants",
    many: "A village's robots.txt keeps crawlers out of {n} documents it keeps for assistants",
    todo: "Let the agent documents be read ahead of the /api/ rule in a village's robots.txt (plan row 2.15).",
  },
  "advertised-dead": {
    test: "A", weight: 86, title: "An llms file names an address that does not answer",
    one: "1 address an llms file names does not answer",
    many: "{n} addresses an llms file names do not answer",
    todo: "Fix or remove the dead links in the llms files (plan row 1.12).",
  },
  "page-status": {
    test: "A", weight: 84, title: "A listed address does not answer",
    one: "1 listed address does not answer",
    many: "{n} listed addresses do not answer",
    todo: "Restore the page, or take its address out of the sitemap and the llms files (plan row 2.4).",
  },
  "blank-page": {
    test: "A", weight: 80, title: "A page gives a reader without JavaScript no words",
    one: "1 page gives a reader without JavaScript no words",
    many: "{n} pages give a reader without JavaScript no words",
    todo: "Write each page's words into the page itself (plan rows 2.5a and 2.5b).",
  },
  "hidden-words": {
    test: "A", weight: 79, title: "A page keeps its words out of the page itself, in noscript or a hidden element",
    one: "1 page keeps its words where some AI readers skip them",
    many: "{n} pages keep their words where some AI readers skip them",
    todo: "Put the words in the page itself, outside noscript and hidden blocks (plan row 2.11b).",
  },
  "listed-noindex": {
    test: "A", weight: 62, title: "A private page is listed for crawlers",
    one: "1 private page is listed in the sitemap or an llms file",
    many: "{n} private pages are listed in the sitemap or an llms file",
    todo: "Take private pages out of the sitemap and the llms files (plan rows 1.1a and 2.4).",
  },
  "own-title": {
    test: "A", weight: 60, title: "A page has no title of its own",
    one: "1 page has no title of its own",
    many: "{n} pages have no title of their own",
    todo: "Give each page a title no other page on its site carries (plan rows 1.10 and 2.6).",
  },
  "canonical": {
    test: "A", weight: 58, title: "A page does not name its own address as its one canonical address",
    one: "1 page does not name its own address as its one canonical address",
    many: "{n} pages do not name their own address as their one canonical address",
    todo: "Name each page's own address once, on its own host, and make sure it answers (plan row 1.7 for the church's pages).",
  },
  "robots-file": {
    test: "A", weight: 56, title: "The host has no robots.txt",
    one: "1 host has no robots.txt",
    many: "{n} hosts have no robots.txt",
    todo: "Serve a robots.txt on each host (plan rows 2.8b and 2.14).",
  },
  "sitemap-file": {
    test: "A", weight: 55, title: "The host's sitemap is missing, empty or broken",
    one: "1 sitemap is missing, empty or broken",
    many: "{n} sitemaps are missing, empty or broken",
    todo: "Serve a sitemap that lists the host's own pages (plan rows 2.4, 2.8b and 2.14).",
  },
  "sitemap-other-host": {
    test: "A", weight: 54, title: "The sitemap lists addresses on another host",
    one: "1 sitemap lists addresses on another host",
    many: "{n} sitemaps list addresses on another host",
    todo: "Give each host a sitemap of its own pages (plan rows 2.8b and 2.14).",
  },
  "robots-sitemap": {
    test: "A", weight: 50, title: "robots.txt names no sitemap on its own host",
    one: "1 robots.txt names no sitemap on its own host",
    many: "{n} robots.txt files name no sitemap on their own host",
    todo: "Name the host's own sitemap in its robots.txt (plan rows 2.8b and 2.14).",
  },
  "feed-file": {
    test: "A", weight: 40, title: "The feed does not answer",
    one: "1 feed does not answer",
    many: "{n} feeds do not answer",
    todo: "Serve the feed the facts file expects, or set the feed to null there.",
  },
  "listed-redirect": { test: "A", weight: 18, title: "A listed address sends readers to another address" },
  "crawler-unsteady": { test: "A", weight: 15, title: "A crawler got a different answer once, then the same" },
  // B, understandable
  "llms-file": {
    test: "B", weight: 78, title: "The host has no llms file of its own",
    one: "1 llms file is missing or belongs to another host",
    many: "{n} llms files are missing or belong to another host",
    todo: "Give each host its own llms.txt (plan rows 2.8b, 2.10, 2.14 and 4.1).",
  },
  "offering-page": {
    test: "B", weight: 77, title: "The official page of something we run has no words in the page itself",
    one: "1 official page of something we run has no words in the page itself",
    many: "{n} official pages of things we run have no words in the page itself",
    todo: "Write the page, with its words in the page itself (plan rows 2.1, 2.11b, 3.1 and 3.2).",
  },
  "offering-described": {
    test: "B", weight: 76, title: "Something we run has no description machines can read",
    one: "1 thing we run has no description machines can read",
    many: "{n} things we run have no description machines can read",
    todo: "Publish the description the plan names for each (plan rows 2.1, 3.3, 3.8 and 4.6).",
  },
  "offering-linked": {
    test: "B", weight: 75, title: "llms.txt does not link the official page of something we run",
    one: "1 official page is not linked from its host's llms.txt",
    many: "{n} official pages are not linked from their host's llms.txt",
    todo: "Link each official page from the llms.txt of the host that serves it (plan row 4.1).",
  },
  "agent-docs": {
    test: "B", weight: 74, title: "A village's documents for assistants do not answer as JSON",
    one: "1 document a village keeps for assistants does not answer as JSON",
    many: "{n} documents villages keep for assistants do not answer as JSON",
    todo: "Serve each agent document as JSON on every village (plan row 4.4).",
  },
  "offering-blocked": {
    test: "B", weight: 73, title: "robots.txt blocks the description machines read of something we run",
    one: "robots.txt keeps crawlers out of 1 description machines read of something we run",
    many: "robots.txt keeps crawlers out of {n} descriptions machines read of things we run",
    todo: "Open the description's address in robots.txt (plan rows 2.3 and 2.15).",
  },
  "must-contain": {
    test: "B", weight: 72, title: "Something the facts file says must be there is missing",
    one: "1 fact that must be on a page is missing",
    many: "{n} facts that must be on a page are missing",
    todo: "Add the missing words, link or structured data. The full report names each rule.",
  },
  "json-ld": {
    test: "B", weight: 62, title: "A structured data block does not parse",
    one: "1 structured data block does not parse",
    many: "{n} structured data blocks do not parse",
    todo: "Fix the JSON so the block parses (plan row 2.7).",
  },
  "own-description": { test: "B", weight: 48, title: "A page has no description of its own" },
  "llms-heading": {
    test: "B", weight: 45, title: "llms.txt does not start with a heading",
    one: "1 llms.txt does not start with a heading",
    many: "{n} llms.txt files do not start with a heading",
    todo: "Start llms.txt with one line that names the site, as the format asks (plan row 4.1).",
  },
  // C, accurate
  "never-say": {
    test: "C", weight: 100, title: "A page says something on the never say list",
    one: "1 place says something untrue today",
    many: "{n} places say something untrue today",
    todo: "Correct the words. The full report names each rule and address.",
  },
  "example-unlabelled": {
    test: "C", weight: 96, title: "A page names an example campaign without saying it is an example",
    one: "1 page names an example campaign without saying it is an example",
    many: "{n} pages name an example campaign without saying it is an example",
    todo: "Say example beside each example campaign's name, in the title and in the words (plan row 1.1a).",
  },
  "named-with": {
    test: "C", weight: 71, title: "A page names one of our things without its full name or a link to its official page",
    one: "1 page names one of our things without its full name or a link to its official page",
    many: "{n} pages name one of our things without its full name or a link to its official page",
    todo: "Write the full name at the first mention, or link the official page (plan section 4.2).",
  },
  "llms-copy": {
    test: "C", weight: 70, title: "The host serves another host's llms file",
    one: "1 llms file is another host's file, byte for byte",
    many: "{n} llms files are another host's file, byte for byte",
    todo: "Give each host a file about itself (plan rows 2.8b and 2.14).",
  },
  // D, current
  "stale-words": {
    test: "D", weight: 99, title: "A page says what the live state no longer backs",
    one: "1 place says something the live state no longer backs",
    many: "{n} places say something the live state no longer backs",
    todo: "Read the switch when the words are asked for, or take the line out (plan rows 1.2 and 1.14).",
  },
  "pin-repository": { test: "D", weight: 68, title: "The hub points at a different address for the Village OS repository" },
  "feed-sitemap": {
    test: "D", weight: 66, title: "The feed and the sitemap do not list the same posts",
    one: "1 post is in the feed or the sitemap and missing from the other",
    many: "{n} posts are in the feed or the sitemap and missing from the other",
    todo: "Build the sitemap and the feed from one list (plan row 2.4).",
  },
  "sitemap-lastmod": {
    test: "D", weight: 64, title: "Every date in the sitemap is the same day",
    one: "1 sitemap gives every address the same date",
    many: "{n} sitemaps give every address the same date",
    todo: "Give real change dates, or none (plan row 2.4).",
  },
  "village-version": { test: "D", weight: 30, title: "A village reports a version other than the latest release" },
  "source-unread": { test: "D", weight: 10, title: "Something the audit reads could not be read" },
};

/**
 * What the daily audit does not measure yet, test by test. Printed under the
 * scoreboard, so nobody reads a low number as the whole of a test.
 */
export const NOT_MEASURED_YET = {
  A: "What a browser draws after scripts run, and what a crawler's own addresses get through a CDN.",
  B: "Whether each official page says who it is for, its cost, its state today and how to connect.",
  C: "What assistants answer about us (the model panel), and never say items 4, 6 and 10 of the plan.",
  D: "Whether a generated file equals a fresh build and carries a version. The change drill.",
};

/**
 * One finding. level: fail, warn or unmeasured ("could not measure").
 * A rule in the facts file may name its own test: detail.test replaces the
 * check's test and is taken out of the detail.
 */
export function finding(check, level, address, message, detail) {
  const known = CHECKS[check];
  if (!known) throw new Error(`Unknown check "${check}"`);
  const out = { check, test: known.test, level, address, message };
  if (detail !== undefined) {
    const { test, ...rest } = detail;
    if (test !== undefined) {
      if (!TESTS.some((t) => t.id === test)) throw new Error(`Unknown test "${test}"`);
      out.test = test;
    }
    if (Object.keys(rest).length > 0) out.detail = rest;
  }
  return out;
}

// ==== Small shared helpers ====

export function sha256(input) {
  return createHash("sha256").update(input).digest("hex");
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A URL object, or null when the text is not an address. */
export function safeUrl(value, base) {
  try {
    return base ? new URL(value, base) : new URL(value);
  } catch {
    return null;
  }
}

/**
 * One spelling per address, for telling two addresses apart: lower-case host,
 * no fragment, no trailing slash except on the home page. The query stays.
 */
export function normaliseAddress(value, base) {
  const u = safeUrl(value, base);
  if (!u) return null;
  u.hash = "";
  let path = u.pathname;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return `${u.protocol}//${u.host.toLowerCase()}${path}${u.search}`;
}

export function sameHost(a, b) {
  const ua = safeUrl(a);
  const ub = safeUrl(b);
  return Boolean(ua && ub && ua.hostname.toLowerCase() === ub.hostname.toLowerCase());
}

/** True when a body is a web page, whatever the address claimed to be. */
export function looksLikeHtml(body) {
  return /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(String(body ?? "").slice(0, 600));
}

/** Words that carry at least one letter or digit. A lone dot or bar is not a word. */
export function countWords(text) {
  let n = 0;
  for (const w of String(text ?? "").split(/\s+/)) {
    if (/[\p{L}\p{N}]/u.test(w)) n++;
  }
  return n;
}

function clip(text, max = 160) {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 3)}...` : s;
}

/** Some files start with an invisible byte order mark. It is not part of the text. */
function withoutByteOrderMark(text) {
  const s = String(text ?? "");
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

// ==== robots.txt, by RFC 9309 ====

/** The name a robots.txt line is addressed to, lower-cased. "*" means everyone. */
function productToken(value) {
  const v = String(value).trim().toLowerCase();
  if (v.startsWith("*")) return "*";
  const m = /^[a-z0-9_-]+/.exec(v);
  return m ? m[0] : "";
}

/**
 * Reads a robots.txt into groups.
 *
 * The rules of RFC 9309 that matter here:
 *   - A group is one or more User-agent lines and the rules that follow them.
 *     A User-agent line after a rule starts a new group.
 *   - Blank lines and comments do not end a group. Neither do lines the
 *     standard does not define, such as Sitemap and Crawl-delay.
 *   - A rule that comes before any User-agent line belongs to nobody.
 *
 * The hub's file showed why this needs a real parser: a block headed "all
 * crawlers" sat under the last named group, so it applied to that one name.
 */
export function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  let current = null;
  let takingAgents = false;
  const lines = withoutByteOrderMark(text).split(/\r\n|\r|\n/);
  for (const raw of lines) {
    const hash = raw.indexOf("#");
    const line = (hash >= 0 ? raw.slice(0, hash) : raw).trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === "user-agent") {
      if (!current || !takingAgents) {
        current = { agents: [], rules: [] };
        groups.push(current);
        takingAgents = true;
      }
      const token = productToken(value);
      if (token && !current.agents.includes(token)) current.agents.push(token);
    } else if (key === "allow" || key === "disallow") {
      if (!current) continue;
      takingAgents = false;
      // An empty pattern matches nothing: "Disallow:" on its own allows everything.
      if (value === "") continue;
      current.rules.push({ allow: key === "allow", path: value });
    } else if (key === "sitemap") {
      if (value) sitemaps.push(value);
    } else if (key === "crawl-delay") {
      if (current) current.crawlDelay = value;
    }
  }
  return { groups, sitemaps };
}

/**
 * The rules that bind one crawler. A group that names the crawler replaces the
 * "*" group for it; the two are never added together. Several groups with the
 * same name are read as one.
 */
export function robotsRulesFor(robots, agent) {
  const want = String(agent).trim().toLowerCase();
  const named = robots.groups.filter((g) => g.agents.includes(want));
  if (named.length) return { group: want, rules: named.flatMap((g) => g.rules) };
  const star = robots.groups.filter((g) => g.agents.includes("*"));
  if (star.length) return { group: "*", rules: star.flatMap((g) => g.rules) };
  return { group: null, rules: [] };
}

/**
 * One spelling for a path before comparing: characters outside plain ASCII are
 * percent-encoded, and percent-encoded letters, digits and - . _ ~ are decoded.
 */
function normaliseRobotsPath(path) {
  let s = String(path);
  s = s.replace(/[^!-~]+/g, (run) => {
    try {
      return encodeURI(run);
    } catch {
      return run;
    }
  });
  return s.replace(/%([0-9a-fA-F]{2})/g, (whole, hex) => {
    const ch = String.fromCharCode(parseInt(hex, 16));
    return /[A-Za-z0-9\-._~]/.test(ch) ? ch : `%${hex.toUpperCase()}`;
  });
}

/** "*" matches any run of characters. "$" at the very end pins the end of the address. */
function robotsPatternToRegExp(pattern) {
  let p = pattern;
  let pinned = false;
  if (p.endsWith("$")) {
    pinned = true;
    p = p.slice(0, -1);
  }
  const body = p.split("*").map(escapeRegExp).join("[\\s\\S]*");
  return new RegExp(`^${body}${pinned ? "$" : ""}`);
}

/** The part of an address robots.txt rules are matched against: path and query. */
function robotsTarget(target) {
  const text = String(target);
  if (/^https?:\/\//i.test(text)) {
    const u = safeUrl(text);
    if (u) return normaliseRobotsPath(u.pathname + u.search);
  }
  const noFragment = text.split("#")[0];
  return normaliseRobotsPath(noFragment.startsWith("/") ? noFragment : `/${noFragment}`);
}

/**
 * May this crawler read this address?
 *
 * The longest matching rule wins. When an Allow and a Disallow match with the
 * same length, Allow wins. No matching rule means allowed. /robots.txt itself
 * is always allowed.
 */
export function robotsAllows(robots, agent, target) {
  const path = robotsTarget(target);
  const { group, rules } = robotsRulesFor(robots, agent);
  if (path === "/robots.txt") return { allowed: true, group, rule: null };
  let best = null;
  for (const rule of rules) {
    const pattern = normaliseRobotsPath(rule.path);
    if (!robotsPatternToRegExp(pattern).test(path)) continue;
    const length = pattern.length;
    if (!best || length > best.length || (length === best.length && rule.allow && !best.rule.allow)) {
      best = { rule, length };
    }
  }
  if (!best) return { allowed: true, group, rule: null };
  return {
    allowed: best.rule.allow,
    group,
    rule: `${best.rule.allow ? "Allow" : "Disallow"}: ${best.rule.path}`,
  };
}

/** Every crawler name, plus "*", that robots.txt keeps away from an address. */
export function blockedAgents(robots, target, tokens = CRAWLERS.map((c) => c.token)) {
  const blocked = [];
  for (const agent of ["*", ...tokens]) {
    const verdict = robotsAllows(robots, agent, target);
    if (!verdict.allowed) blocked.push({ agent, rule: verdict.rule, group: verdict.group });
  }
  return blocked;
}

/**
 * What a robots.txt answer means for a crawler (RFC 9309, section 2.3.1).
 * No file (a 4xx answer): everything may be read. A server error or no answer:
 * nothing may be read. A web page served in its place carries no rules.
 */
export function robotsFromResponse(status, body) {
  if (!status || status >= 500) {
    return {
      state: "unreachable",
      robots: { groups: [{ agents: ["*"], rules: [{ allow: false, path: "/" }] }], sitemaps: [] },
    };
  }
  if (status >= 400) return { state: "missing", robots: { groups: [], sitemaps: [] } };
  if (looksLikeHtml(body)) return { state: "not-robots", robots: { groups: [], sitemaps: [] } };
  return { state: "present", robots: parseRobots(body) };
}

// ==== HTML, read without a DOM ====

/** Elements that never hold content. */
const VOID_ELEMENTS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr",
]);

/** Elements whose content is text up to their own closing tag, never tags. */
const RAW_TEXT_ELEMENTS = new Set(["script", "style", "textarea", "title", "xmp", "iframe", "noembed", "noframes"]);

/** Raw content that is code or fallback markup. A reader never sees it as words. */
const CODE_ELEMENTS = new Set(["script", "style", "iframe", "noembed", "noframes"]);

/** Elements a browser starts on a new line. Their edges end a line of text. */
const BLOCK_ELEMENTS = new Set([
  "address", "article", "aside", "blockquote", "body", "br", "caption", "dd", "details", "dialog", "div", "dl", "dt",
  "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "head", "header",
  "hgroup", "hr", "html", "legend", "li", "main", "nav", "noscript", "ol", "optgroup", "option", "p", "pre",
  "section", "summary", "table", "tbody", "td", "template", "tfoot", "th", "thead", "title", "tr", "ul",
]);

/** Code points for the named character references pages use most. */
const NAMED_ENTITIES = {
  amp: 38, lt: 60, gt: 62, quot: 34, apos: 39, nbsp: 160, iexcl: 161, cent: 162, pound: 163, yen: 165,
  sect: 167, copy: 169, laquo: 171, reg: 174, deg: 176, plusmn: 177, para: 182, middot: 183, raquo: 187,
  frac14: 188, frac12: 189, frac34: 190, iquest: 191, times: 215, divide: 247, ndash: 8211, mdash: 8212,
  lsquo: 8216, rsquo: 8217, sbquo: 8218, ldquo: 8220, rdquo: 8221, bdquo: 8222, bull: 8226, hellip: 8230,
  prime: 8242, euro: 8364, trade: 8482, larr: 8592, uarr: 8593, rarr: 8594, darr: 8595, harr: 8596,
  ensp: 8194, emsp: 8195, thinsp: 8201, zwnj: 8204, zwj: 8205, shy: 173,
  agrave: 224, aacute: 225, acirc: 226, atilde: 227, auml: 228, aring: 229, ccedil: 231, egrave: 232,
  eacute: 233, ecirc: 234, euml: 235, igrave: 236, iacute: 237, icirc: 238, iuml: 239, ntilde: 241,
  ograve: 242, oacute: 243, ocirc: 244, otilde: 245, ouml: 246, oslash: 248, ugrave: 249, uacute: 250,
  ucirc: 251, uuml: 252, szlig: 223,
};

function codePointToString(code) {
  if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
    return String.fromCharCode(0xfffd);
  }
  return String.fromCodePoint(code);
}

/** Turns character references such as &amp; and &#39; back into characters. */
export function decodeEntities(text) {
  const s = String(text ?? "");
  if (!s.includes("&")) return s;
  return s.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g, (whole, body) => {
    if (body[0] === "#") {
      const hex = body[1] === "x" || body[1] === "X";
      return codePointToString(parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10));
    }
    const key = Object.hasOwn(NAMED_ENTITIES, body) ? body : body.toLowerCase();
    return Object.hasOwn(NAMED_ENTITIES, key) ? codePointToString(NAMED_ENTITIES[key]) : whole;
  });
}

function isSpaceChar(ch) {
  return ch === " " || ch === "\n" || ch === "\t" || ch === "\r" || ch === "\f";
}

/**
 * Splits HTML into tags and text.
 *
 * Yields { t: "open", name, attrs, selfClosing }, { t: "close", name },
 * { t: "text", v } and { t: "raw", name, v } for the content of script, style
 * and the other elements whose content is never tags. Comments, the doctype
 * and processing instructions are dropped.
 *
 * Attributes are read one by one, so a ">" inside a quoted value does not end
 * the tag and the word "hidden" inside class="hidden md:block" is not the
 * hidden attribute.
 */
export function* htmlTokens(html) {
  const s = String(html ?? "");
  const n = s.length;
  const closeTag = /<\/([a-zA-Z][^\s/>]*)[^>]*>/y;
  let i = 0;
  while (i < n) {
    const lt = s.indexOf("<", i);
    if (lt < 0) {
      yield { t: "text", v: s.slice(i) };
      break;
    }
    if (lt > i) yield { t: "text", v: s.slice(i, lt) };
    const next = s[lt + 1];

    if (s.startsWith("<!--", lt)) {
      const end = s.indexOf("-->", lt + 4);
      i = end < 0 ? n : end + 3;
      continue;
    }
    if (next === "!" || next === "?") {
      const end = s.indexOf(">", lt + 2);
      i = end < 0 ? n : end + 1;
      continue;
    }
    if (next === "/") {
      closeTag.lastIndex = lt;
      const m = closeTag.exec(s);
      if (m) {
        yield { t: "close", name: m[1].toLowerCase() };
        i = closeTag.lastIndex;
      } else {
        yield { t: "text", v: "<" };
        i = lt + 1;
      }
      continue;
    }
    if (!next || !/[a-zA-Z]/.test(next)) {
      yield { t: "text", v: "<" };
      i = lt + 1;
      continue;
    }

    // An opening tag: its name, then its attributes one at a time.
    let j = lt + 1;
    while (j < n && !isSpaceChar(s[j]) && s[j] !== "/" && s[j] !== ">") j++;
    const name = s.slice(lt + 1, j).toLowerCase();
    const attrs = Object.create(null);
    let selfClosing = false;
    for (;;) {
      while (j < n && isSpaceChar(s[j])) j++;
      if (j >= n) break;
      if (s[j] === ">") {
        j++;
        break;
      }
      if (s[j] === "/") {
        selfClosing = s[j + 1] === ">";
        j++;
        continue;
      }
      let k = j;
      while (k < n && !isSpaceChar(s[k]) && s[k] !== "=" && s[k] !== ">" && s[k] !== "/") k++;
      const attrName = s.slice(j, k).toLowerCase();
      j = k;
      while (j < n && isSpaceChar(s[j])) j++;
      let value = "";
      if (s[j] === "=") {
        j++;
        while (j < n && isSpaceChar(s[j])) j++;
        const quote = s[j];
        if (quote === '"' || quote === "'") {
          const end = s.indexOf(quote, j + 1);
          value = s.slice(j + 1, end < 0 ? n : end);
          j = end < 0 ? n : end + 1;
        } else {
          k = j;
          while (k < n && !isSpaceChar(s[k]) && s[k] !== ">") k++;
          value = s.slice(j, k);
          j = k;
        }
      }
      if (attrName && !(attrName in attrs)) attrs[attrName] = decodeEntities(value);
    }
    yield { t: "open", name, attrs, selfClosing };
    i = j;

    // In HTML "<script />" does not close itself: what follows is still script.
    if (RAW_TEXT_ELEMENTS.has(name)) {
      const end = new RegExp(`</${name}(?=[\\s/>])`, "gi");
      end.lastIndex = i;
      const m = end.exec(s);
      if (!m) {
        yield { t: "raw", name, v: s.slice(i) };
        i = n;
      } else {
        yield { t: "raw", name, v: s.slice(i, m.index) };
        const gt = s.indexOf(">", m.index);
        yield { t: "close", name };
        i = gt < 0 ? n : gt + 1;
      }
    }
  }
}

/** True for aria-hidden="true" and for the hidden attribute, whatever its value. */
function isHiddenElement(attrs) {
  if ("hidden" in attrs) return true;
  const aria = attrs["aria-hidden"];
  if (typeof aria === "string" && aria.trim().toLowerCase() === "true") return true;
  // Placed out of sight by its own style: not drawn, or pushed a thousand pixels or more off screen.
  const style = typeof attrs.style === "string" ? attrs.style.toLowerCase().replace(/\s+/g, "") : "";
  if (!style) return false;
  if (/(?:^|;)(?:display:none|visibility:hidden)/.test(style)) return true;
  return /(?:^|;)(?:left|top|right|bottom|text-indent|margin-left|margin-top):-\d{4,}/.test(style);
}

/**
 * Which open elements a new tag closes without a closing tag of its own, as
 * browsers do: a new <li> ends the last <li>, a block ends an open <p>, and so
 * on. Without this, one <p hidden> with no </p> would hide the rest of a page.
 */
const IMPLIED_END = {
  li: { ends: ["li"], stopAt: ["ul", "ol", "menu"] },
  dt: { ends: ["dt", "dd"], stopAt: ["dl"] },
  dd: { ends: ["dt", "dd"], stopAt: ["dl"] },
  tr: { ends: ["tr"], stopAt: ["table", "thead", "tbody", "tfoot"] },
  td: { ends: ["td", "th"], stopAt: ["tr", "table"] },
  th: { ends: ["td", "th"], stopAt: ["tr", "table"] },
  thead: { ends: ["thead", "tbody", "tfoot"], stopAt: ["table"] },
  tbody: { ends: ["thead", "tbody", "tfoot"], stopAt: ["table"] },
  tfoot: { ends: ["thead", "tbody", "tfoot"], stopAt: ["table"] },
  option: { ends: ["option"], stopAt: ["select", "datalist", "optgroup"] },
  optgroup: { ends: ["optgroup", "option"], stopAt: ["select"] },
};

const ENDS_OPEN_P = new Set([
  "address", "article", "aside", "blockquote", "details", "div", "dl", "fieldset", "figcaption", "figure", "footer",
  "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hgroup", "hr", "main", "menu", "nav", "ol", "p", "pre",
  "section", "table", "ul",
]);
const P_SCOPE_EDGE = ["button", "td", "th", "table", "caption", "template", "object", "marquee", "applet"];

const FLAG_CODE = 1; // inside script or style
const FLAG_TEMPLATE = 2;
const FLAG_NOSCRIPT = 4;
const FLAG_HIDDEN = 8;
const FLAG_SHARED = 16; // inside the site menu, the footer or a dialog

/**
 * True for the parts every page of a site shares: a nav or footer element, a
 * dialog element, or anything with the role dialog. The plan's Test A leaves
 * their text out of a page's own count.
 */
function isSharedElement(name, attrs) {
  if (name === "nav" || name === "footer" || name === "dialog") return true;
  const role = typeof attrs.role === "string" ? attrs.role.trim().toLowerCase() : "";
  return role === "dialog" || role === "alertdialog";
}

/** Marks where an inline tag stood, so text can be read with or without a space there. */
const INLINE_EDGE = String.fromCharCode(1);

function tidyText(text, inlineEdgeAs) {
  return text
    .split(INLINE_EDGE)
    .join(inlineEdgeAs)
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * The words of a page, counted three ways, without a DOM.
 *
 *   all              every piece of text in the body, script and style included
 *   outsideNoscript  with script, style, template and noscript taken out
 *   visible          with those taken out, and every hidden element taken out
 *                    too, however deep it is nested. Hidden means it carries
 *                    aria-hidden="true" or the hidden attribute, or its own
 *                    style keeps it from being drawn or places it off screen.
 *
 * Three numbers because our own sites keep their words for crawlers inside
 * noscript and inside an off-screen aria-hidden block, and some readers drop
 * one or both.
 *
 * The plan's Test A names the same split from the other side, and leaves out
 * what every page shares, so four more counts say where the words are:
 *
 *   own              the visible words outside the site menu, the footer and
 *                    dialogs. These are the page's own words, and the count
 *                    Test A holds to its bar.
 *   shared           the visible words inside a nav or footer element, a
 *                    dialog element, or an element with the role dialog
 *   insideNoscript   words inside noscript
 *   insideHidden     words inside hidden elements, outside noscript
 *
 * chars holds the length of the text for own, visible, shared, insideNoscript
 * and insideHidden, because Test A sets its bar in characters.
 *
 * Also returns the text itself:
 *   text.readable  all text a reader could get: everything but script and
 *                  style. Two spellings, one with inline tags read as nothing
 *                  ("Re<b>Gen</b>" is "ReGen") and one with them read as a
 *                  space, so a rule can match either.
 *   text.visible   the same two spellings of the visible text, the menu and
 *                  the footer included. A fact in a footer is still in the page.
 */
export function extractText(html) {
  const tokens = [...htmlTokens(html)];
  // Where the body starts: after <body>, else after </head>, else at the top.
  let start = tokens.findIndex((tok) => tok.t === "open" && tok.name === "body");
  if (start < 0) start = tokens.findIndex((tok) => tok.t === "close" && tok.name === "head");
  start = start < 0 ? 0 : start + 1;

  const parts = [];
  const stack = [];
  const NESTING = [FLAG_TEMPLATE, FLAG_NOSCRIPT, FLAG_HIDDEN, FLAG_SHARED];
  const depth = { [FLAG_TEMPLATE]: 0, [FLAG_NOSCRIPT]: 0, [FLAG_HIDDEN]: 0, [FLAG_SHARED]: 0 };
  let foreign = 0;

  const pop = () => {
    const el = stack.pop();
    if (!el) return;
    for (const flag of NESTING) if (el.flags & flag) depth[flag]--;
    if (el.foreign) foreign--;
  };
  const popThrough = (index) => {
    while (stack.length > index) pop();
  };
  const nearest = (names, stopAt) => {
    for (let i = stack.length - 1; i >= 0; i--) {
      if (names.includes(stack[i].name)) return i;
      if (stopAt.includes(stack[i].name)) return -1;
    }
    return -1;
  };
  const currentFlags = () =>
    (depth[FLAG_TEMPLATE] ? FLAG_TEMPLATE : 0) |
    (depth[FLAG_NOSCRIPT] ? FLAG_NOSCRIPT : 0) |
    (depth[FLAG_HIDDEN] ? FLAG_HIDDEN : 0) |
    (depth[FLAG_SHARED] ? FLAG_SHARED : 0);
  // Tag edges go into every count, so words never run together across a tag
  // that was itself left out.
  const edge = (name) => parts.push({ s: BLOCK_ELEMENTS.has(name) ? "\n" : INLINE_EDGE, edge: true });

  for (let t = start; t < tokens.length; t++) {
    const tok = tokens[t];
    if (tok.t === "text") {
      parts.push({ s: decodeEntities(tok.v).replace(/\s+/g, " "), flags: currentFlags() });
    } else if (tok.t === "raw") {
      const flags = currentFlags() | (CODE_ELEMENTS.has(tok.name) ? FLAG_CODE : 0);
      const value = CODE_ELEMENTS.has(tok.name) ? tok.v : decodeEntities(tok.v);
      parts.push({ s: value.replace(/\s+/g, " "), flags });
    } else if (tok.t === "open") {
      const name = tok.name;
      const implied = IMPLIED_END[name];
      if (implied) {
        const at = nearest(implied.ends, implied.stopAt);
        if (at >= 0) popThrough(at);
      }
      if (ENDS_OPEN_P.has(name)) {
        const at = nearest(["p"], P_SCOPE_EDGE);
        if (at >= 0) popThrough(at);
      }
      edge(name);
      const startsForeign = name === "svg" || name === "math";
      // "/>" closes a tag only inside SVG and MathML. In HTML, <div /> stays open.
      const closesItself = VOID_ELEMENTS.has(name) || (tok.selfClosing && (foreign > 0 || startsForeign));
      if (closesItself) continue;
      let flags = 0;
      if (isHiddenElement(tok.attrs)) flags |= FLAG_HIDDEN;
      if (name === "noscript") flags |= FLAG_NOSCRIPT;
      if (name === "template") flags |= FLAG_TEMPLATE;
      if (isSharedElement(name, tok.attrs)) flags |= FLAG_SHARED;
      for (const flag of NESTING) if (flags & flag) depth[flag]++;
      if (startsForeign) foreign++;
      stack.push({ name, flags, foreign: startsForeign });
    } else if (tok.t === "close") {
      const name = tok.name;
      edge(name);
      // Text after </body> still lands in the body, so these two close nothing.
      if (name === "body" || name === "html") continue;
      let at = -1;
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].name === name) {
          at = i;
          break;
        }
      }
      if (at >= 0) popThrough(at);
    }
  }

  const join = (keep) => parts.filter((p) => p.edge || keep(p.flags)).map((p) => p.s).join("");
  const outsideMask = FLAG_CODE | FLAG_TEMPLATE | FLAG_NOSCRIPT;
  const raw = {
    all: join(() => true),
    outsideNoscript: join((f) => !(f & outsideMask)),
    visible: join((f) => !(f & (outsideMask | FLAG_HIDDEN))),
    own: join((f) => !(f & (outsideMask | FLAG_HIDDEN | FLAG_SHARED))),
    shared: join((f) => Boolean(f & FLAG_SHARED) && !(f & (outsideMask | FLAG_HIDDEN))),
    insideNoscript: join((f) => Boolean(f & FLAG_NOSCRIPT) && !(f & FLAG_CODE)),
    insideHidden: join((f) => Boolean(f & FLAG_HIDDEN) && !(f & outsideMask)),
    readable: join((f) => !(f & FLAG_CODE)),
  };
  const visible = tidyText(raw.visible, "");
  const own = tidyText(raw.own, "");
  const shared = tidyText(raw.shared, "");
  const insideNoscript = tidyText(raw.insideNoscript, "");
  const insideHidden = tidyText(raw.insideHidden, "");
  return {
    words: {
      all: countWords(tidyText(raw.all, "")),
      outsideNoscript: countWords(tidyText(raw.outsideNoscript, "")),
      visible: countWords(visible),
      own: countWords(own),
      shared: countWords(shared),
      insideNoscript: countWords(insideNoscript),
      insideHidden: countWords(insideHidden),
    },
    chars: {
      own: own.length,
      visible: visible.length,
      shared: shared.length,
      insideNoscript: insideNoscript.length,
      insideHidden: insideHidden.length,
    },
    text: {
      readable: [tidyText(raw.readable, ""), tidyText(raw.readable, " ")],
      visible: [visible, tidyText(raw.visible, " ")],
    },
  };
}

/**
 * The head of a page: its title, description, canonical addresses (the address
 * a page names as its own), robots meta and og:type.
 *
 * Reads up to <body>. A <title> inside an SVG drawing is a label for the
 * drawing and is skipped.
 */
export function parseHead(html) {
  const out = { title: null, description: null, canonicals: [], robots: null, ogType: null };
  let svg = 0;
  let wantTitle = false;
  for (const tok of htmlTokens(html)) {
    if (tok.t === "open") {
      if (tok.name === "body") break;
      if (tok.name === "svg" && !tok.selfClosing) svg++;
      if (tok.name === "title" && svg === 0 && out.title === null) wantTitle = true;
      if (tok.name === "meta") {
        const name = String(tok.attrs.name ?? "").trim().toLowerCase();
        const property = String(tok.attrs.property ?? "").trim().toLowerCase();
        const content = typeof tok.attrs.content === "string" ? tok.attrs.content.replace(/\s+/g, " ").trim() : "";
        if (name === "description" && out.description === null && content) out.description = content;
        if (name === "robots" && out.robots === null && content) out.robots = content;
        if ((property === "og:type" || name === "og:type") && out.ogType === null && content) out.ogType = content;
      }
      if (tok.name === "link") {
        const rel = String(tok.attrs.rel ?? "").toLowerCase().split(/\s+/);
        const href = typeof tok.attrs.href === "string" ? tok.attrs.href.trim() : "";
        if (rel.includes("canonical") && href && !out.canonicals.includes(href)) out.canonicals.push(href);
      }
    } else if (tok.t === "raw" && tok.name === "title" && wantTitle) {
      const title = decodeEntities(tok.v).replace(/\s+/g, " ").trim();
      out.title = title || null;
      wantTitle = false;
    } else if (tok.t === "close" && tok.name === "svg" && svg > 0) {
      svg--;
    }
  }
  return out;
}

/** True when a robots meta value or an X-Robots-Tag header asks not to be indexed. */
export function asksNoIndex(...values) {
  return values.some((v) => typeof v === "string" && /(?:^|[\s,])(?:noindex|none)(?:$|[\s,])/i.test(v));
}

function collectJsonLd(value, into, isNode) {
  if (Array.isArray(value)) {
    for (const item of value) collectJsonLd(item, into, isNode);
    return;
  }
  if (!value || typeof value !== "object") {
    if (typeof value === "string" && value.trim()) into.strings.push(value.trim());
    return;
  }
  if (typeof value["@id"] === "string") into.ids.add(value["@id"]);
  if (isNode) {
    const types = Array.isArray(value["@type"]) ? value["@type"] : [value["@type"]];
    for (const type of types) if (typeof type === "string") into.types.add(type);
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === "@context" || key === "@id" || key === "@type") continue;
    // Members of @graph are things in their own right, so their types count.
    collectJsonLd(child, into, key === "@graph");
  }
}

/**
 * Structured data (JSON-LD): every block of JSON a page carries to describe
 * itself to machines. Each block is parsed with JSON.parse. Returns the @type
 * of each thing described (walking @graph), every @id at any depth, the text
 * values, and one entry per block that does not parse.
 */
export function extractJsonLd(html) {
  const blocks = [];
  let inBlock = false;
  for (const tok of htmlTokens(html)) {
    if (tok.t === "open" && tok.name === "script") {
      const type = String(tok.attrs.type ?? "").trim().toLowerCase();
      inBlock = type === "application/ld+json" || type.startsWith("application/ld+json;");
    } else if (tok.t === "raw" && tok.name === "script") {
      if (!inBlock) continue;
      inBlock = false;
      const source = tok.v.trim();
      const into = { types: new Set(), ids: new Set(), strings: [] };
      try {
        collectJsonLd(JSON.parse(source), into, true);
        blocks.push({
          ok: true,
          hash: sha256(source).slice(0, 16),
          types: [...into.types],
          ids: [...into.ids],
          strings: into.strings,
        });
      } catch (err) {
        blocks.push({ ok: false, error: String(err?.message ?? err), excerpt: clip(source, 80) });
      }
    } else if (tok.t === "close" && tok.name === "script") {
      inBlock = false;
    }
  }
  const good = blocks.filter((b) => b.ok);
  return {
    blocks,
    types: [...new Set(good.flatMap((b) => b.types))],
    ids: [...new Set(good.flatMap((b) => b.ids))],
    errors: blocks.filter((b) => !b.ok),
  };
}

/** Every link target on a page, as full addresses. */
export function extractHrefs(html, base) {
  const out = new Set();
  for (const tok of htmlTokens(html)) {
    if (tok.t !== "open" || typeof tok.attrs.href !== "string") continue;
    const address = normaliseAddress(tok.attrs.href.trim(), base);
    if (address && /^https?:/i.test(address)) out.add(address);
  }
  return [...out];
}

/**
 * A page with everything removed that changes from one request to the next:
 * scripts (structured data stays), nonce attributes, and the tokens some hosts
 * stamp into a page. Two readers who got the same page get the same text here.
 */
export function comparableHtml(html) {
  const out = [];
  let skipping = false;
  for (const tok of htmlTokens(html)) {
    if (tok.t === "open") {
      const type = String(tok.attrs.type ?? "").trim().toLowerCase();
      if (tok.name === "script" && !type.startsWith("application/ld+json")) {
        skipping = true;
        continue;
      }
      const csrf = tok.name === "meta" && /csrf/i.test(String(tok.attrs.name ?? ""));
      const attrs = Object.keys(tok.attrs)
        .filter((key) => key !== "nonce" && key !== "data-cfemail")
        .map((key) => {
          let value = csrf && key === "content" ? "" : tok.attrs[key];
          value = String(value).replace(/\/cdn-cgi\/l\/email-protection#[0-9a-f]+/gi, "/cdn-cgi/l/email-protection");
          return ` ${key}="${value}"`;
        })
        .join("");
      out.push(`<${tok.name}${attrs}>`);
    } else if (tok.t === "raw") {
      if (!skipping) out.push(tok.v);
    } else if (tok.t === "close") {
      if (skipping && tok.name === "script") {
        skipping = false;
        continue;
      }
      out.push(`</${tok.name}>`);
    } else if (!skipping) {
      out.push(tok.v);
    }
  }
  return out.join("").replace(/\s+/g, " ").trim();
}

/** A short fingerprint of comparableHtml, for telling whether two readers got one page. */
export function pageFingerprint(html) {
  return sha256(comparableHtml(html)).slice(0, 16);
}

/** Everything a page measures to, in one pass. */
export function measurePage(html, url) {
  const head = parseHead(html);
  const body = extractText(html);
  const jsonLd = extractJsonLd(html);
  const headText = [head.title, head.description].filter(Boolean).join("\n");
  return {
    head,
    words: body.words,
    chars: body.chars,
    jsonLd,
    hrefs: extractHrefs(html, url),
    // Everything a reader without JavaScript could get: the head and all body text.
    texts: body.text.readable.map((text) => [headText, text].filter(Boolean).join("\n")),
    // All body text, the hidden parts included.
    bodyTexts: body.text.readable,
    // The words in the page itself: outside noscript and outside hidden elements.
    pageTexts: body.text.visible,
    headTexts: [headText],
  };
}

/** A feed or any other XML, as plain text for the rules. */
export function xmlToText(xml) {
  return decodeEntities(
    String(xml ?? "")
      .replace(/<!--[\s\S]*?-->/g, " ")
      // A CDATA section holds a piece of a web page: its tags go, its words stay on one line.
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (whole, inner) => inner.replace(/<[^>]+>/g, " ").replace(/</g, "&lt;"))
      .replace(/<[^>]+>/g, "\n"),
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

// ==== Sitemaps ====

function xmlValue(block, tag) {
  const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}\\s*>`, "i").exec(block);
  if (!m) return null;
  const value = decodeEntities(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")).trim();
  return value || null;
}

/**
 * Reads a sitemap. kind is "urlset" (a list of pages), "index" (a list of
 * other sitemaps) or "unknown" (the file is neither).
 */
export function parseSitemap(xml) {
  const text = String(xml ?? "").replace(/<!--[\s\S]*?-->/g, "");
  const urls = [];
  const sitemaps = [];
  if (/<sitemapindex[\s>]/i.test(text)) {
    for (const m of text.matchAll(/<sitemap\b[^>]*>([\s\S]*?)<\/sitemap\s*>/gi)) {
      const loc = xmlValue(m[1], "loc");
      if (loc) sitemaps.push({ loc, lastmod: xmlValue(m[1], "lastmod") });
    }
    return { kind: "index", urls, sitemaps };
  }
  if (/<urlset[\s>]/i.test(text)) {
    for (const m of text.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url\s*>/gi)) {
      const loc = xmlValue(m[1], "loc");
      if (loc) urls.push({ loc, lastmod: xmlValue(m[1], "lastmod") });
    }
    return { kind: "urlset", urls, sitemaps };
  }
  return { kind: "unknown", urls, sitemaps };
}

/**
 * Fetches a sitemap and, when it is an index, each sitemap it lists. One level
 * only: an index inside an index is noted and left alone. getText(url) gives
 * { status, text } and is passed in, so this runs in tests without a network.
 */
export async function collectSitemap(url, getText, { maxChildren = 20 } = {}) {
  const out = { kind: "unknown", urls: [], fetched: [], problems: [], broken: [] };
  // A broken part is one the sitemap promised and did not deliver. problems
  // holds every remark as a sentence; broken holds the ones that cost coverage.
  const broke = (address, why, what) => {
    out.broken.push({ url: address, why, what });
    out.problems.push(`${address} ${what}`);
  };
  const first = await getText(url);
  out.fetched.push({ url, status: first?.status ?? 0 });
  if (!first || first.status !== 200) {
    broke(url, "dead", `answered ${first?.status || "nothing"}`);
    return out;
  }
  const parsed = parseSitemap(first.text);
  out.kind = parsed.kind;
  if (parsed.kind === "urlset") {
    out.urls = parsed.urls;
    return out;
  }
  if (parsed.kind !== "index") {
    broke(url, "not-a-sitemap", "is not a sitemap");
    return out;
  }
  const children = parsed.sitemaps.slice(0, maxChildren);
  if (parsed.sitemaps.length > children.length) {
    broke(url, "too-many", `lists ${parsed.sitemaps.length} sitemaps; the first ${children.length} were read`);
  }
  for (const child of children) {
    // A sitemap on another host is someone else's file. It is named and never fetched.
    if (!sameHost(child.loc, url)) {
      broke(child.loc, "other-host", "is on another host and was not read");
      continue;
    }
    const res = await getText(child.loc);
    out.fetched.push({ url: child.loc, status: res?.status ?? 0 });
    if (!res || res.status !== 200) {
      broke(child.loc, "dead", `answered ${res?.status || "nothing"}`);
      continue;
    }
    const inner = parseSitemap(res.text);
    if (inner.kind === "urlset") out.urls.push(...inner.urls);
    else if (inner.kind === "index") broke(child.loc, "second-level", "is a second level of index and was not followed");
    else broke(child.loc, "not-a-sitemap", "is not a sitemap");
  }
  return out;
}

/**
 * Does the sitemap deliver what it is there for: a list of this host's own
 * addresses? An empty list passes no page to a crawler, and a sitemap index
 * whose parts do not answer hides every page they held. Both fail, because the
 * sitemap is often the audit's only source of a host's addresses.
 */
export function checkSitemapCoverage(sitemapUrl, map) {
  const out = [];
  for (const part of map.broken ?? []) {
    if (part.why === "other-host") {
      out.push(finding("sitemap-other-host", "fail", part.url, `The sitemap index at ${sitemapUrl} names this sitemap. It ${part.what}.`));
    } else if (part.url === sitemapUrl) {
      out.push(finding("sitemap-file", "fail", part.url, `The sitemap ${part.what}.`));
    } else {
      out.push(finding("sitemap-file", "fail", part.url, `Part of the sitemap at ${sitemapUrl} is lost: this address ${part.what}.`));
    }
  }
  // A file that is not a sitemap at all is already named above.
  const named = (map.broken ?? []).some((part) => part.url === sitemapUrl && part.why !== "too-many");
  // A sitemap whose addresses are all on another host is failed by
  // checkSitemapHosts, which names the host. Here the fault is a list of nothing.
  if ((map.urls ?? []).length === 0 && !named) out.push(finding("sitemap-file", "fail", sitemapUrl, "The sitemap lists no address."));
  return out;
}

/**
 * Are the change dates in a sitemap real? A sitemap built with one date for
 * every address says nothing about what changed, and search engines stop
 * trusting it. No dates at all is fine.
 */
export function checkLastmod(address, entries, { minEntries = 5 } = {}) {
  const days = new Map();
  for (const entry of entries) {
    if (!entry.lastmod) continue;
    const day = String(entry.lastmod).slice(0, 10);
    days.set(day, (days.get(day) ?? 0) + 1);
  }
  const dated = [...days.values()].reduce((a, b) => a + b, 0);
  if (dated < 2) return [];
  const [topDay, topCount] = [...days.entries()].sort((a, b) => b[1] - a[1])[0];
  if (days.size === 1) {
    const message = `All ${dated} dated addresses say they changed on ${topDay}.`;
    return [finding("sitemap-lastmod", dated >= minEntries ? "fail" : "warn", address, message, { day: topDay, dated })];
  }
  if (dated >= 10 && topCount / dated >= 0.9) {
    return [
      finding("sitemap-lastmod", "warn", address, `${topCount} of ${dated} dated addresses say they changed on ${topDay}.`, {
        day: topDay,
        dated,
      }),
    ];
  }
  return [];
}

/**
 * The address of every post in a feed: the link of each RSS item or Atom
 * entry. The feed's own link, which names the site, is left out.
 */
export function parseFeedLinks(xml, base) {
  const text = String(xml ?? "").replace(/<!--[\s\S]*?-->/g, "");
  const out = [];
  const add = (value) => {
    const address = normaliseAddress(String(value ?? "").trim(), base);
    if (address && /^https?:/i.test(address) && !out.includes(address)) out.push(address);
  };
  for (const m of text.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item\s*>/gi)) add(xmlValue(m[1], "link"));
  for (const m of text.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry\s*>/gi)) {
    const links = [...m[1].matchAll(/<link\b([^>]*)\/?>/gi)].map((l) => l[1]);
    const pick = links.find((attrs) => /\brel\s*=\s*["']alternate["']/i.test(attrs)) ?? links.find((attrs) => !/\brel\s*=/i.test(attrs));
    const href = pick ? /\bhref\s*=\s*["']([^"']+)["']/i.exec(pick) : null;
    if (href) add(decodeEntities(href[1]));
  }
  return out;
}

/**
 * Do the feed and the sitemap list the same posts? Both are built from the
 * list of posts, so a post in one and missing from the other means one of
 * them was not built from that list. A post is an address the feed lists, or
 * a sitemap address in the same folder as the feed's posts.
 */
export function checkFeedSitemap(feedUrl, feedLinks, sitemapEntries) {
  const own = (feedLinks ?? []).filter((link) => sameHost(link, feedUrl));
  if (own.length === 0) return [];
  const folderOf = (address) => {
    const path = safeUrl(address)?.pathname ?? "";
    return path.slice(0, path.lastIndexOf("/") + 1);
  };
  const folders = new Set(own.map(folderOf).filter((folder) => folder.length > 1));
  const listed = new Set((sitemapEntries ?? []).map((entry) => normaliseAddress(entry.loc)).filter(Boolean));
  const inFeed = new Set(own);
  const out = [];
  for (const link of own) {
    if (!listed.has(link)) out.push(finding("feed-sitemap", "fail", link, "The post is in the feed and missing from the sitemap."));
  }
  for (const address of listed) {
    if (!sameHost(address, feedUrl) || inFeed.has(address)) continue;
    if (folders.has(folderOf(address))) out.push(finding("feed-sitemap", "fail", address, "The post is in the sitemap and missing from the feed."));
  }
  return out;
}

// ==== Addresses named in an llms file ====

/**
 * Every address a text names: Markdown links and bare http(s) addresses.
 * Relative links are read against base. Returns { url, line } in the order
 * they appear, each address once.
 */
export function extractAddresses(text, base) {
  const seen = new Map();
  const lines = String(text ?? "").split(/\r\n|\r|\n/);
  const add = (candidate, line) => {
    let value = candidate.trim().replace(/^<|>$/g, "");
    if (!value || value.startsWith("#") || /^(?:mailto|tel|javascript|data):/i.test(value)) return;
    // Trim punctuation that belongs to the sentence around a bare address.
    value = value.replace(/[.,;:!?'"]+$/, "");
    while (value.endsWith(")") && !value.includes("(")) value = value.slice(0, -1);
    const address = normaliseAddress(value, base);
    if (!address || !/^https?:/i.test(address)) return;
    if (!seen.has(address)) seen.set(address, { url: address, line });
  };
  lines.forEach((content, index) => {
    const line = index + 1;
    let rest = content;
    for (const m of content.matchAll(/\[[^\]]*\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g)) {
      add(m[1], line);
      rest = rest.replace(m[0], " ");
    }
    for (const m of rest.matchAll(/https?:\/\/[^\s<>"'`\]]+/gi)) add(m[0], line);
  });
  return [...seen.values()];
}

/** Does llms.txt open the way the format asks, with a level-one heading? */
export function checkLlmsHeading(address, text) {
  const body = withoutByteOrderMark(text);
  if (body.startsWith("# ")) return [];
  const firstLine = body.split(/\r\n|\r|\n/).find((line) => line.trim()) ?? "";
  return [
    finding("llms-heading", "fail", address, 'The file does not start with "# ", the heading that names the site.', {
      quotes: { "It starts": clip(firstLine, 80) },
    }),
  ];
}

/**
 * Is a standard file really there? An address that answers 200 with the site's
 * web page in place of the file is absent, whatever the status says.
 */
export function classifyFile(kind, res) {
  if (res?.challenge) return { state: "unmeasured", note: res.challenge };
  if (!res || res.error) return { state: "error", note: res?.error ?? "no answer" };
  if (res.status === 404 || res.status === 410) return { state: "missing", note: `answers ${res.status}` };
  if (res.status < 200 || res.status >= 300) return { state: "error", note: `answers ${res.status}` };
  const body = String(res.text ?? "");
  if (looksLikeHtml(body)) return { state: "wrong", note: "answers 200 with a web page in place of the file" };
  if (kind === "sitemap" && !/<(?:urlset|sitemapindex)[\s>]/i.test(body)) {
    return { state: "wrong", note: "answers 200 with something that is not a sitemap" };
  }
  if (kind === "feed" && !/<(?:rss|feed)[\s>]/i.test(body)) {
    return { state: "wrong", note: "answers 200 with something that is not a feed" };
  }
  if (kind === "llms" && !body.trim()) return { state: "wrong", note: "answers 200 with an empty file" };
  return { state: "present", note: `answers ${res.status}` };
}

// ==== Facts: where a rule applies, live state, and the two kinds of rule ====

/**
 * Does a rule's "at" cover this address? "at" is "*" (every address on the
 * host), a path or full address, a path ending in "*" (everything under it),
 * or a list of those. Paths are read against the host's home address.
 */
export function addressMatches(at, url, home) {
  if (Array.isArray(at)) return at.some((one) => addressMatches(one, url, home));
  if (at === "*") return true;
  if (typeof at !== "string" || !at) return false;
  const target = safeUrl(url);
  const prefix = at.endsWith("*");
  const want = safeUrl(prefix ? at.slice(0, -1) : at, home);
  if (!target || !want) return false;
  if (want.hostname.toLowerCase() !== target.hostname.toLowerCase()) return false;
  if (prefix) return target.pathname.startsWith(want.pathname);
  const trim = (p) => (p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p);
  return trim(want.pathname) === trim(target.pathname);
}

function readPath(value, path) {
  let at = value;
  for (const key of String(path).split(".")) {
    if (at === null || at === undefined || typeof at !== "object") return undefined;
    at = at[key];
  }
  return at;
}

/**
 * Reads one piece of live state from a public JSON answer.
 *   holds "truthy": true when the value at path is truthy.
 *   holds "every":  true when the value at path is a list and every item has
 *                   a truthy field. An empty list counts as true.
 * Returns null when the answer does not have the expected shape. A rule that
 * depends on an unknown state is "could not measure", never a pass.
 */
export function readState(definition, json) {
  const value = readPath(json, definition.path);
  if (definition.holds === "truthy") {
    if (value === undefined || value === null) return null;
    return Boolean(value);
  }
  if (definition.holds === "every") {
    if (!Array.isArray(value)) return null;
    return value.every((item) => Boolean(item && typeof item === "object" && item[definition.field]));
  }
  return null;
}

/**
 * May this rule run, given the live state? A rule may wait on one state or on
 * a list: onlyWhile names states that must all hold, and onlyWhileNot names
 * states that must all be known not to hold.
 *
 * Returns { run: true }, or { run: false, unknown: [...] } when a state it
 * needs could not be read (the rule could not be measured), or
 * { run: false, unknown: [] } when the state says the rule does not apply.
 */
export function ruleRuns(rule, states) {
  const list = (value) => (value === undefined ? [] : [].concat(value));
  const valueOf = (name) => states?.[name]?.value ?? null;
  const needs = [...list(rule.onlyWhile), ...list(rule.onlyWhileNot)];
  const unknown = needs.filter((name) => valueOf(name) === null);
  if (unknown.length) return { run: false, unknown };
  const holds = list(rule.onlyWhile).every((name) => valueOf(name) === true);
  const clear = list(rule.onlyWhileNot).every((name) => valueOf(name) === false);
  return { run: holds && clear, unknown: [] };
}

/**
 * The campaigns the public list marks as examples: their ids and titles.
 * unusable counts the example rows that carry no title the audit can look
 * for, so a renamed field is reported and never read as "no examples".
 * Returns null when the answer is not a list.
 */
export function readExamples(definition, json) {
  const rows = readPath(json, definition.path);
  if (!Array.isArray(rows)) return null;
  const marked = rows.filter((row) => row && typeof row === "object" && row[definition.flag]);
  const examples = [];
  let unusable = 0;
  for (const row of marked) {
    const title = row[definition.title];
    if (typeof title !== "string" || title.trim().length < 6) {
      unusable++;
      continue;
    }
    const id = row[definition.id ?? "id"];
    examples.push({ id: id === undefined || id === null ? null : String(id), title: title.trim() });
  }
  return { examples, unusable, rows: rows.length };
}

/** The titles of the campaigns the public list marks as examples. */
export function readExampleTitles(definition, json) {
  const read = readExamples(definition, json);
  return read ? read.examples.map((example) => example.title) : null;
}

/**
 * Is this address the page of an example campaign? pages is a list of path
 * patterns from the facts file with {id} where the campaign's id goes. Such a
 * page may ask not to be indexed: the plan marks example pages that way.
 */
export function isExamplePage(url, examples, pages) {
  const path = safeUrl(url)?.pathname;
  if (!path) return false;
  for (const example of examples ?? []) {
    if (example.id === null || !/^[\w-]+$/.test(example.id)) continue;
    for (const pattern of pages ?? []) {
      if (new RegExp(String(pattern).split("{id}").join(example.id)).test(path)) return true;
    }
  }
  return false;
}

function simplifyQuotes(text) {
  return String(text ?? "")
    .replace(new RegExp(`[${String.fromCharCode(0x2018, 0x2019, 0x201a, 0x2032)}]`, "g"), "'")
    .replace(new RegExp(`[${String.fromCharCode(0x201c, 0x201d, 0x201e, 0x2033)}]`, "g"), '"')
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Runs one "never say" rule over the text of one address.
 *
 * texts is one or more spellings of the same text; a match in any of them
 * counts. Returns the matches, each with the matched words and the words
 * around them, so the report can quote what the page said.
 *
 * A rule may name words it passes over (rule.except, each with its words and
 * why): a match that lies inside those words is no hit, wherever they stand.
 * The same figure outside them is a hit as before.
 */
export function findNeverSay(rule, texts) {
  const flags = new Set(String(rule.flags ?? "i"));
  flags.add("g");
  const pattern = new RegExp(rule.pattern, [...flags].join(""));
  const excepted = exceptedPatterns(rule);
  const found = new Map();
  for (const text of [].concat(texts ?? [])) {
    if (typeof text !== "string" || !text) continue;
    pattern.lastIndex = 0;
    const passedOver = excepted.flatMap((re) => [...text.matchAll(re)].map((e) => [e.index, e.index + e[0].length]));
    for (const m of text.matchAll(pattern)) {
      if (!m[0]) continue;
      if (passedOver.some(([from, to]) => from <= m.index && m.index + m[0].length <= to)) continue;
      const matched = clip(m[0], 200);
      if (found.has(matched)) continue;
      const from = Math.max(0, m.index - 70);
      const to = Math.min(text.length, m.index + m[0].length + 70);
      found.set(matched, { matched, context: clip(text.slice(from, to), 360) });
      if (found.size >= 5) break;
    }
  }
  return [...found.values()];
}

/** The words a rule passes over, each as a pattern that reads any run of white space between two words as one space. */
function exceptedPatterns(rule) {
  return [].concat(rule?.except ?? [])
    .map((entry) => (typeof entry?.words === "string" ? entry.words.trim().split(/\s+/).filter(Boolean) : []))
    .filter((words) => words.length > 0)
    .map((words) => new RegExp(words.map(escapeRegExp).join("\\s+"), "gi"));
}

/**
 * Runs one "must contain" rule against the page it names.
 *
 * page is { status, texts, hrefs, jsonLdIds, raw }. The rule asks for one of:
 *   phrase    words that must appear in the page's text, exactly as written
 *   address   an address the page must link to or spell out
 *   jsonLdId  an @id the page's structured data must carry
 * Returns null when the rule holds, or a short reason when it does not.
 */
export function missingMustContain(rule, page) {
  const phrases = [].concat(rule.phrase ?? []).filter((p) => typeof p === "string" && p);
  if (phrases.length) {
    const where = rule.in ?? "page";
    const texts = where === "head" ? page.headTexts : where === "any" ? page.texts : page.pageTexts;
    const simple = [].concat(texts ?? []).map(simplifyQuotes);
    // A list of spellings: any one of them counts.
    if (phrases.some((phrase) => simple.some((text) => text.includes(simplifyQuotes(phrase))))) return null;
    const place = where === "head" ? "in the page's title or description" : where === "any" ? "anywhere on the page" : "in the page itself";
    return `the words "${clip(phrases[0], 140)}" are not ${place}`;
  }
  if (typeof rule.address === "string") {
    return namesAddress(page, rule.address) ? null : `the address ${rule.address} is not on the page`;
  }
  if (typeof rule.jsonLdId === "string") {
    return (page.jsonLdIds ?? []).includes(rule.jsonLdId)
      ? null
      : `no structured data on the page carries the @id ${rule.jsonLdId}`;
  }
  return "the rule names nothing to look for";
}

/**
 * Does a page name this exact address, as a link or spelled out in its text?
 * The whole address must match. A longer address that starts the same way,
 * such as /village-os/host for /village-os, is another address.
 */
export function namesAddress(page, address) {
  const want = normaliseAddress(address);
  if (!want) return false;
  if ((page.hrefs ?? []).some((href) => normaliseAddress(href) === want)) return true;
  const texts = [].concat(page.texts ?? [], page.raw ?? []).filter((text) => typeof text === "string" && text);
  return texts.some((text) => extractAddresses(text).some((found) => found.url === want));
}

/**
 * A rule of the form "where a page names X, it must also say Y or link Z".
 * The plan's identity table asks this of every service that speaks of
 * another: use the full name, or put a link to the official page beside it.
 *
 * rule: { name, whenNames (a regular expression), mustSay (words), orLinks
 * (an address) }. page is the same shape missingMustContain reads.
 * Returns null when the page does not name the thing or does it properly, or
 * a short reason when it names it and does neither.
 */
export function namedWithout(rule, page) {
  const texts = [].concat(page.texts ?? []).filter((text) => typeof text === "string" && text);
  const names = new RegExp(rule.whenNames, rule.flags ?? "");
  if (!texts.some((text) => names.test(text))) return null;
  if (typeof rule.mustSay === "string" && texts.some((text) => simplifyQuotes(text).includes(simplifyQuotes(rule.mustSay)))) return null;
  if (typeof rule.orLinks === "string" && namesAddress(page, rule.orLinks)) return null;
  const say = typeof rule.mustSay === "string" ? `never says "${rule.mustSay}"` : "";
  const link = typeof rule.orLinks === "string" ? `never links ${rule.orLinks}` : "";
  return `it ${[say, link].filter(Boolean).join(" and ")}`;
}

/**
 * The fund-claims gate's own lists, as never-say rules for served text.
 *
 * The plan names those lists as the pattern for "is a fund, offers an
 * investment, or promises a return". The gate reads source files. Pages
 * filled from the database, and the hosts built outside this repository, are
 * text it never sees, so the audit runs the same lists over what is served.
 *
 * gate: { RETIRED, G5_RULES, TRACTION_RULE } as scripts/check-fund-claims.mjs
 * exports them. config is facts.fundClaimsGate. scope is the host's entry in
 * it: { phrases: { at, jsonLdAt }, traction: { at } }, either part optional.
 */
export function gateRules(gate, config, scope) {
  const out = [];
  if (!gate || !config || !scope) return out;
  const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const skip = new Set(config.skip ?? []);
  const base = { added: config.added, gate: true };
  // Two entries that differ only by case are one pattern here. Two that differ
  // only by punctuation are two patterns and need two ids.
  const ids = new Set();
  const idFor = (name) => {
    let id = name;
    for (let n = 2; ids.has(id); n++) id = `${name}-${n}`;
    ids.add(id);
    return id;
  };
  if (scope.phrases) {
    const where = { at: scope.phrases.at, ...(scope.phrases.jsonLdAt ? { jsonLdAt: scope.phrases.jsonLdAt } : {}) };
    const seen = new Set();
    for (const claim of gate.RETIRED ?? []) {
      if (seen.has(claim.toLowerCase())) continue;
      seen.add(claim.toLowerCase());
      out.push({
        ...base, ...where, id: idFor(`gate-retired-${slug(claim)}`), pattern: escapeRegExp(claim), flags: "i", sensitive: true,
        fault: "It carries a claim the fund-claims gate lists as retired.",
        reason: `${config.file} lists "${claim}" as a retired claim. No served page brings it back (plan 4.3).`,
      });
    }
    for (const rule of gate.G5_RULES ?? []) {
      if (skip.has(rule.label)) continue;
      out.push({
        ...base, ...where, id: idFor(`gate-phrase-${slug(rule.label)}`), pattern: rule.re.source, flags: rule.re.flags.replace(/[gy]/g, ""), sensitive: true,
        fault: "It uses wording the fund-claims gate keeps out of public copy.",
        reason: `${config.file} keeps wording of the kind "${rule.label}" out of public copy. No served page carries it (plan 4.3).`,
      });
    }
  }
  if (scope.traction && gate.TRACTION_RULE) {
    out.push({
      ...base, at: scope.traction.at, id: "gate-traction-number", pattern: gate.TRACTION_RULE.re.source,
      flags: gate.TRACTION_RULE.re.flags.replace(/[gy]/g, ""),
      fault: "It states a count of players, projects or organisations that the metrics table has not published.",
      reason: `${config.file} keeps typed counts off the summary pages. A count reaches a public page only from the metrics table (plan 4.3).`,
    });
  }
  return out;
}

/** The kinds of machine-readable description an offering may name. */
export const DESCRIPTION_KINDS = ["llms", "jsonLdId", "jsonLdType", "file", "villageDocuments", "none", "notNeeded"];

/**
 * Checks the facts file itself, so a typo fails the run loudly (exit 2) and
 * never turns a rule off in silence. Returns a list of problems, empty when
 * the file is sound.
 */
export function validateFacts(facts) {
  const problems = [];
  const say = (where, what) => problems.push(`${where}: ${what}`);
  if (!facts || typeof facts !== "object") return ["facts: not an object"];
  const isText = (value) => typeof value === "string" && value.trim().length > 0;
  const isPaths = (value) => Array.isArray(value) && value.every((p) => typeof p === "string" && p.startsWith("/"));
  const compiles = (pattern, flags = "") => {
    try {
      return new RegExp(pattern, flags);
    } catch {
      return null;
    }
  };

  const states = facts.states && typeof facts.states === "object" ? facts.states : {};
  for (const [name, def] of Object.entries(states)) {
    if (!safeUrl(def?.url)) say(`states.${name}`, "needs a url");
    if (typeof def?.path !== "string") say(`states.${name}`, "needs a path");
    if (def?.holds !== "truthy" && def?.holds !== "every") say(`states.${name}`, 'holds must be "truthy" or "every"');
    if (def?.holds === "every" && typeof def?.field !== "string") say(`states.${name}`, "needs a field");
    if (!isText(def?.whenTrue) || !isText(def?.whenFalse)) say(`states.${name}`, "needs whenTrue and whenFalse: one sentence for each answer");
  }
  const knownStates = (where, key, value) => {
    if (value === undefined) return;
    const names = [].concat(value);
    if (names.length === 0 || names.some((name) => typeof name !== "string")) return say(where, `${key} must be a state or a list of states`);
    for (const name of names) if (!(name in states)) say(where, `${key} names an unknown state "${name}"`);
  };
  const knownTest = (where, value) => {
    if (value !== undefined && !TESTS.some((t) => t.id === value)) say(where, 'test must be "A", "B", "C" or "D"');
  };
  const knownAt = (where, key, value, allowStar = true) => {
    const ok = (one) => typeof one === "string" && one.length > 0 && (allowStar || one !== "*");
    if (!(ok(value) || (Array.isArray(value) && value.length > 0 && value.every(ok)))) say(where, `needs "${key}": an address, a list or "*"`);
  };

  const ids = new Set();
  const takeId = (where, rule) => {
    if (typeof rule.id !== "string" || !rule.id) say(where, "needs an id");
    else if (ids.has(rule.id)) say(where, `the id "${rule.id}" is used twice`);
    else ids.add(rule.id);
  };
  const checkNever = (where, rule) => {
    if (!rule || typeof rule !== "object") return say(where, "not a rule");
    takeId(where, rule);
    knownAt(where, "at", rule.at);
    if (rule.jsonLdAt !== undefined) knownAt(where, "jsonLdAt", rule.jsonLdAt);
    if (!isText(rule.reason)) say(where, "needs a reason");
    if (!isText(rule.fault)) say(where, "needs a fault: one sentence that says what a page that breaks the rule got wrong");
    if (rule.todo !== undefined && !isText(rule.todo)) say(where, "todo must be a sentence");
    if (typeof rule.added !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(rule.added)) say(where, "needs the date it was added, as YYYY-MM-DD");
    if (typeof rule.pattern !== "string" || !rule.pattern) say(where, "needs a pattern");
    else {
      const flags = new Set(String(rule.flags ?? "i"));
      flags.add("g");
      const re = compiles(rule.pattern, [...flags].join(""));
      if (!re) say(where, "the pattern does not compile");
      else if (re.test("")) say(where, "the pattern matches empty text, so it would fire on every page");
    }
    knownStates(where, "onlyWhile", rule.onlyWhile);
    knownStates(where, "onlyWhileNot", rule.onlyWhileNot);
    knownTest(where, rule.test);
    if (rule.sensitive !== undefined && typeof rule.sensitive !== "boolean") say(where, "sensitive must be true or false");
    if (rule.except !== undefined) {
      if (!Array.isArray(rule.except) || rule.except.length === 0) say(where, "except must be a list of { words, why }");
      else {
        rule.except.forEach((entry, i) => {
          const at = where + ".except[" + i + "]";
          if (!entry || typeof entry !== "object" || !isText(entry.words) || !isText(entry.why)) return say(at, "needs words and why");
          if (entry.words.trim().split(/\s+/).length < 5) say(at, "words must be five words or more, so the rule passes over one sentence and no more");
          const flags = new Set(String(rule.flags ?? "i"));
          flags.add("g");
          const re = typeof rule.pattern === "string" && rule.pattern ? compiles(rule.pattern, [...flags].join("")) : null;
          if (re && !re.test(entry.words)) say(at, "the pattern does not match these words, so there is nothing to pass over");
        });
      }
    }
  };
  const checkMust = (where, rule) => {
    if (!rule || typeof rule !== "object") return say(where, "not a rule");
    takeId(where, rule);
    if (typeof rule.at !== "string" || !rule.at || rule.at === "*") say(where, 'needs "at": the one address it must be on');
    if (!isText(rule.reason)) say(where, "needs a reason");
    const hasPhrase = isText(rule.phrase) || (Array.isArray(rule.phrase) && rule.phrase.length > 0 && rule.phrase.every(isText));
    const kinds = [hasPhrase, isText(rule.address), isText(rule.jsonLdId)].filter(Boolean);
    if (kinds.length !== 1) say(where, "needs exactly one of phrase, address or jsonLdId");
    if (rule.in !== undefined && !["page", "head", "any"].includes(rule.in)) say(where, '"in" must be "page", "head" or "any"');
    knownTest(where, rule.test);
    if (rule.sensitive !== undefined && typeof rule.sensitive !== "boolean") say(where, "sensitive must be true or false");
  };
  const checkNamed = (where, rule) => {
    if (!rule || typeof rule !== "object") return say(where, "not a rule");
    takeId(where, rule);
    knownAt(where, "at", rule.at);
    if (!isText(rule.reason)) say(where, "needs a reason");
    if (!isText(rule.name)) say(where, "needs a name: what the rule is about, as the report should call it");
    if (!isText(rule.whenNames) || !compiles(rule.whenNames, rule.flags ?? "")) say(where, "needs whenNames: a pattern that compiles");
    else if (compiles(rule.whenNames, rule.flags ?? "").test("")) say(where, "whenNames matches empty text, so it would fire on every page");
    if (!isText(rule.mustSay) && !isText(rule.orLinks)) say(where, "needs mustSay, orLinks or both");
    if (rule.orLinks !== undefined && !safeUrl(rule.orLinks)) say(where, "orLinks must be a full address");
  };
  const checkExpects = (where, expects) => {
    if (!expects || typeof expects !== "object") return say(where, "needs expects");
    for (const key of ["robots", "sitemap", "llms", "llmsFull"]) {
      if (typeof expects[key] !== "boolean") say(where, `expects.${key} must be true or false`);
    }
    if (expects.feed !== null && typeof expects.feed !== "string") say(where, "expects.feed must be a path or null");
  };

  (facts.everywhere?.neverSay ?? []).forEach((rule, i) => checkNever(`everywhere.neverSay[${i}]`, rule));
  (facts.everywhere?.namedWith ?? []).forEach((rule, i) => checkNamed(`everywhere.namedWith[${i}]`, rule));

  if (!Array.isArray(facts.hosts) || facts.hosts.length === 0) say("hosts", "needs at least one host");
  const hostIds = new Set();
  for (const [i, host] of (facts.hosts ?? []).entries()) {
    const where = `hosts[${i}]`;
    if (typeof host?.id !== "string" || !host.id) say(where, "needs an id");
    else if (hostIds.has(host.id)) say(where, `the id "${host.id}" is used twice`);
    else hostIds.add(host.id);
    if (!isText(host?.name)) say(where, "needs a name");
    if (!safeUrl(host?.home)) say(where, "needs a home address");
    if (!isText(host?.description)) say(where, "needs a description");
    if (host?.kind !== undefined && host.kind !== "site" && host.kind !== "files") say(where, 'kind must be "site" or "files"');
    if (host?.kind === "files") {
      if (!isPaths(host.files) || host.files.length === 0) say(where, "a host of kind files needs files: a list of paths");
    } else {
      checkExpects(where, host?.expects);
      if (!Array.isArray(host?.extraAddresses)) say(where, "needs extraAddresses (a list, may be empty)");
    }
    for (const key of ["crawlerSample", "notHere", "privateAreas", "mayBePrivate", "mustAnswer404"]) {
      if (host?.[key] !== undefined && !isPaths(host[key])) say(where, `${key} must be a list of paths`);
    }
    if (host?.routeExamples !== undefined) {
      const entries = host.routeExamples && typeof host.routeExamples === "object" ? Object.entries(host.routeExamples) : null;
      if (!entries) say(where, "routeExamples must map a route pattern to one real path");
      for (const [pattern, path] of entries ?? []) {
        if (!pattern.startsWith("/") || !pattern.includes(":")) say(where, `routeExamples: "${pattern}" is not a route pattern with a parameter`);
        else if (typeof path !== "string" || !matchesRoutePattern(pattern, path)) say(where, `routeExamples: "${path}" is not an address of the route ${pattern}`);
      }
    }
    if (host?.neverJudged !== undefined) {
      const entries = host.neverJudged && typeof host.neverJudged === "object" && !Array.isArray(host.neverJudged) ? Object.entries(host.neverJudged) : null;
      if (!entries) say(where, "neverJudged must map a route pattern to the reason no made-up address is asked there");
      for (const [pattern, reason] of entries ?? []) {
        if (!pattern.startsWith("/") || !pattern.includes(":")) say(where, `neverJudged: "${pattern}" is not a route pattern with a parameter`);
        else if (!isText(reason)) say(where, `neverJudged: ${pattern} needs a reason`);
      }
    }
    (host?.mustContain ?? []).forEach((rule, j) => checkMust(`${where}.mustContain[${j}]`, rule));
    (host?.neverSay ?? []).forEach((rule, j) => checkNever(`${where}.neverSay[${j}]`, rule));
  }

  if (facts.villages) {
    const v = facts.villages;
    if (!safeUrl(v.list)) say("villages", "needs the address of the public list");
    checkExpects("villages", v.expects);
    if (v.documents !== undefined) {
      const docs = v.documents;
      if (!docs || typeof docs !== "object") say("villages", "documents must be an object");
      else {
        if (!isPaths(docs.counted) || docs.counted.length === 0) say("villages", "documents.counted must be a list of paths");
        for (const key of ["discovery", "info"]) if (typeof docs[key] !== "string" || !docs[key].startsWith("/")) say("villages", `documents.${key} must be a path`);
      }
    }
    (v.mustContain ?? []).forEach((rule, j) => checkMust(`villages.mustContain[${j}]`, rule));
    (v.neverSay ?? []).forEach((rule, j) => checkNever(`villages.neverSay[${j}]`, rule));
  }

  if (facts.exampleCampaigns) {
    const e = facts.exampleCampaigns;
    if (!safeUrl(e.url)) say("exampleCampaigns", "needs a url");
    for (const key of ["path", "flag", "title"]) if (!isText(e[key])) say("exampleCampaigns", `needs ${key}`);
    if (!isText(e.mustSay) || !compiles(e.mustSay, "i")) say("exampleCampaigns", "needs mustSay: a pattern that compiles");
    if (!Number.isInteger(e.near) || e.near < 1) say("exampleCampaigns", "near must be a whole number of characters above 0");
    for (const pattern of e.pages ?? []) {
      if (typeof pattern !== "string" || !pattern.includes("{id}") || !compiles(pattern.split("{id}").join("1"))) {
        say("exampleCampaigns", `pages: "${pattern}" must be a pattern that compiles and holds {id}`);
      }
    }
  }

  // The run's GitHub token goes with these two requests. They may name GitHub's API and nothing else.
  for (const key of ["latestRelease", "releases"]) {
    const address = facts.villageOs?.[key];
    if (address === undefined) continue;
    const u = safeUrl(address);
    if (!u || u.protocol !== "https:" || u.hostname !== GITHUB_API_HOST) say(`villageOs.${key}`, `must be an https address on ${GITHUB_API_HOST}`);
  }

  if (facts.fundClaimsGate) {
    const g = facts.fundClaimsGate;
    if (!isText(g.file)) say("fundClaimsGate", "needs file: the path of the gate in this repository");
    if (typeof g.added !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(g.added)) say("fundClaimsGate", "needs the date it was added, as YYYY-MM-DD");
    if (g.skip !== undefined && !(Array.isArray(g.skip) && g.skip.every(isText))) say("fundClaimsGate", "skip must be a list of rule labels");
    for (const [hostId, scope] of Object.entries(g.hosts ?? {})) {
      if (!hostIds.has(hostId)) say("fundClaimsGate", `hosts names an unknown host "${hostId}"`);
      if (scope?.phrases) {
        knownAt(`fundClaimsGate.hosts.${hostId}.phrases`, "at", scope.phrases.at);
        if (scope.phrases.jsonLdAt !== undefined) knownAt(`fundClaimsGate.hosts.${hostId}.phrases`, "jsonLdAt", scope.phrases.jsonLdAt);
      }
      if (scope?.traction) knownAt(`fundClaimsGate.hosts.${hostId}.traction`, "at", scope.traction.at);
    }
  }

  const offeringIds = new Set();
  for (const [i, row] of (facts.offerings ?? []).entries()) {
    const where = `offerings[${i}]`;
    if (!isText(row?.id)) say(where, "needs an id");
    else if (offeringIds.has(row.id)) say(where, `the id "${row.id}" is used twice`);
    else offeringIds.add(row.id);
    if (!isText(row?.name)) say(where, "needs a name");
    if (!hostIds.has(row?.host)) say(where, `host must be one of the hosts in this file, and "${row?.host}" is none of them`);
    if (!isPaths(row?.pages) || row.pages.length === 0) say(where, "needs pages: a list of paths, the first being the page the test reads");
    const d = row?.description;
    if (!d || !DESCRIPTION_KINDS.includes(d.kind)) say(where, `description.kind must be one of ${DESCRIPTION_KINDS.join(", ")}`);
    else if (d.kind === "jsonLdId" && !isText(d.id)) say(where, "a jsonLdId description needs id");
    else if (d.kind === "jsonLdType" && !isText(d.type)) say(where, "a jsonLdType description needs type");
    else if (d.kind === "file" && !isText(d.address)) say(where, "a file description needs address");
    else if (d.kind === "none" && !isText(d.waitsOn)) say(where, "a description of kind none needs waitsOn: the plan row that will supply one");
    else if (d.kind === "notNeeded" && !isText(d.why)) say(where, "a description of kind notNeeded needs why");
  }

  const limits = facts.limits ?? {};
  for (const key of ["pageNeedsCharacters", "sampleForCrawlers", "requestsPerHost", "requestsPerRun", "outsideAddresses"]) {
    if (!Number.isInteger(limits[key]) || limits[key] < 1) say("limits", `${key} must be a whole number above 0`);
  }
  return problems;
}

// ==== The hub's own files, read as text ====

/** One line of code and its trailing line comment, minding quotes. */
function splitLineComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
    } else if (ch === "/" && line[i + 1] === "/") {
      return [line.slice(0, i), line.slice(i + 2)];
    }
  }
  return [line, null];
}

/**
 * Reads the list of route patterns out of shared/appRoutes.ts as text.
 *
 * Returns every pattern, the ones with no parameter (a ":name" part), and the
 * areas the file marks private. A mark is either a line comment that says
 * "private" beside a pattern, or any exported list whose name contains
 * PRIVATE. The file carries no marks yet (2026-12); when the plan's route
 * guard adds them, the audit follows without a change here.
 */
export function readRoutePatterns(source, constant = "APP_ROUTE_PATTERNS") {
  const text = String(source ?? "");
  const block = new RegExp(`\\b${escapeRegExp(constant)}\\b[^=]*=\\s*\\[([\\s\\S]*?)\\]`).exec(text);
  const patterns = [];
  const privateMarks = new Set();
  if (block) {
    for (const line of block[1].split(/\r\n|\r|\n/)) {
      const [code, comment] = splitLineComment(line);
      const marked = Boolean(comment && /\bprivate\b/i.test(comment));
      for (const m of code.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)) {
        if (!m[2].startsWith("/")) continue;
        patterns.push(m[2]);
        if (marked) privateMarks.add(m[2]);
      }
    }
  }
  for (const m of text.matchAll(/export\s+const\s+([A-Za-z0-9_]*PRIVATE[A-Za-z0-9_]*)\b[^=]*=\s*\[([\s\S]*?)\]/g)) {
    for (const s of m[2].matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)) {
      if (s[2].startsWith("/")) privateMarks.add(s[2]);
    }
  }
  return {
    found: Boolean(block),
    patterns,
    staticPaths: patterns.filter((p) => !p.includes(":") && !p.includes("*")),
    privateMarks: [...privateMarks],
  };
}

/** True when a path sits in one of the private areas. A mark covers itself and everything under it. */
export function isPrivatePath(path, marks) {
  return marks.some((mark) => {
    const area = String(mark).replace(/\/+$/, "");
    if (!area) return false;
    if (!area.includes(":")) return path === area || path.startsWith(`${area}/`);
    const re = new RegExp(
      `^${area
        .split("/")
        .map((seg) => (seg.startsWith(":") ? "[^/]+" : escapeRegExp(seg)))
        .join("/")}(?:/|$)`,
    );
    return re.test(path);
  });
}

/** Reads `export const NAME = "value"` out of a TypeScript file as text. */
export function readTsString(source, name) {
  const m = new RegExp(`\\b${escapeRegExp(name)}\\b\\s*(?::[^=]+)?=\\s*(["'\`])([^"'\`]*)\\1`).exec(String(source ?? ""));
  return m ? m[2] : null;
}

/** 1 when a is newer than b, -1 when older, 0 when the same, null when either is not a version. */
export function compareVersions(a, b) {
  const parse = (v) => {
    const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(v ?? "").trim());
    return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
  };
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

/**
 * The repository address the hub's pin names. The pin itself is moved by hand
 * on purpose: someone reads the setup guide at the new release before the hub
 * points founders at it. So a pin behind the latest release never fails. The
 * report prints how far behind it is (releasesBehind). A pin that names
 * another address for the repository is a warning.
 */
export function checkPin({ pinnedRepository, repository, address }) {
  if (!pinnedRepository || !repository) return [];
  if (normaliseAddress(pinnedRepository) === normaliseAddress(repository)) return [];
  return [
    finding("pin-repository", "warn", address, `The hub names ${pinnedRepository} as the repository. The repository is at ${repository}.`, {
      pinnedRepository,
      repository,
    }),
  ];
}

// ==== Answers that are not answers ====

/**
 * Is this answer a bot challenge or a rate limit? Those say nothing about the
 * site, so they are recorded as "could not measure" and never as a failure.
 * A bare 403 or 503 with no challenge page is a real answer and stays one:
 * a site that sends crawlers an empty 503 is failing them.
 */
export function challengeReason({ status, headers = {}, body = "" }) {
  const header = (name) => String(headers[name] ?? "");
  const sample = String(body ?? "").slice(0, 20000);
  if (status === 429) return "rate limited (429)";
  if (status === 403 && (header("x-ratelimit-remaining") === "0" || /rate limit exceeded/i.test(sample))) {
    return "rate limited (403)";
  }
  if (status !== 403 && status !== 503) return null;
  if (/challenge/i.test(header("cf-mitigated"))) return `bot challenge (${status})`;
  if (
    /just a moment\.\.\.|cf-chl-|__cf_chl|challenge-platform|attention required!\s*\|\s*cloudflare|verify(?:ing)? you are (?:a )?human|are you a robot|captcha|unusual traffic|pardon our interruption|access denied[^<]{0,80}(?:bot|automated)|request blocked/i.test(
      sample,
    )
  ) {
    return `bot challenge page (${status})`;
  }
  return null;
}

// ==== Checks on one page and on one host's files ====

/** An address without its query string. /loi?path=interest and /loi are one page. */
export function withoutQuery(address) {
  const u = safeUrl(address);
  return u ? normaliseAddress(`${u.origin}${u.pathname}`) : address;
}

/**
 * The checks every public page gets.
 *
 * page: { url, isHome, noIndex, mayBePrivate, measure } where measure comes
 * from measurePage. home: { description } of the host's home page, or null.
 * limits: { pageNeedsCharacters }.
 *
 * A page asks not to be indexed with a robots meta tag or an X-Robots-Tag
 * header. That mark excuses a page from these checks only where the facts
 * file allows a private screen (mayBePrivate). On any other address the mark
 * is itself a failure, and every other check still runs: the day a site tells
 * crawlers to stay away from its public pages, this count must go up.
 *
 * Titles are compared across a whole host, so they are checked by
 * checkTitles and are not part of this.
 */
export function checkPage(page, home, limits) {
  const out = [];
  if (page.noIndex && page.mayBePrivate) return out;
  const { url, measure } = page;
  const { words, chars } = measure;
  const need = limits.pageNeedsCharacters;
  const same = (a, b) => simplifyQuotes(a).toLowerCase() === simplifyQuotes(b).toLowerCase();

  if (page.noIndex) {
    out.push(
      finding("public-noindex", "fail", url, "The page asks not to be indexed, and the facts file does not list it as a private screen. A crawler that obeys leaves it out."),
    );
  }

  // Test A counts the page's own words: outside noscript and hidden elements,
  // and outside the menu, the footer and dialogs, which every page shares.
  if (chars.own < need) {
    // The same words often sit in noscript and again in a hidden element, so
    // the two are not added up: the larger of them says whether words exist.
    const elsewhere = Math.max(chars.insideNoscript, chars.insideHidden);
    const counts = { words, chars };
    const shared = chars.shared > 0 ? ` (${chars.shared} more sit in the menu, the footer or a dialog, which every page shares)` : "";
    if (elsewhere >= need) {
      out.push(
        finding(
          "hidden-words",
          "fail",
          url,
          `${chars.own} characters of text in the page itself${shared}, fewer than ${need}. Its words sit where some readers drop them: ${plural(words.insideNoscript, "word", "words")} inside noscript and ${plural(words.insideHidden, "word", "words")} inside hidden elements.`,
          counts,
        ),
      );
    } else {
      out.push(
        finding(
          "blank-page",
          "fail",
          url,
          `${chars.own} characters of text in the page itself${shared}, ${chars.insideNoscript} inside noscript and ${chars.insideHidden} inside hidden elements. Fewer than ${need} in each place.`,
          counts,
        ),
      );
    }
  }

  // A description is no part of the plan's tests, so a missing one is a warning.
  const description = measure.head.description;
  if (!description) {
    out.push(finding("own-description", "warn", url, "The page has no description."));
  } else if (!page.isHome && home?.description && same(description, home.description)) {
    out.push(finding("own-description", "warn", url, "The page carries the home page's description."));
  }

  const canonicals = [...new Set(measure.head.canonicals.map((c) => normaliseAddress(c, url) ?? c))];
  if (canonicals.length === 0) {
    out.push(finding("canonical", "fail", url, "The page names no canonical address."));
  } else if (canonicals.length > 1) {
    out.push(finding("canonical", "fail", url, `The page names ${canonicals.length} canonical addresses: ${canonicals.join(", ")}.`));
  } else if (!safeUrl(canonicals[0])) {
    out.push(finding("canonical", "fail", url, "The canonical address the page names is not an address.", { quotes: { Canonical: clip(canonicals[0], 120) } }));
  } else if (!sameHost(canonicals[0], url)) {
    out.push(finding("canonical", "fail", url, `The page names ${canonicals[0]} as its address. That is another host.`, { canonical: canonicals[0] }));
  } else if (withoutQuery(canonicals[0]) !== withoutQuery(url)) {
    out.push(finding("canonical", "fail", url, `The page names ${canonicals[0]} as its address. That is another page.`, { canonical: canonicals[0] }));
  }

  for (const error of measure.jsonLd.errors) {
    out.push(
      finding("json-ld", "fail", url, "A structured data block does not parse.", { quotes: { "Parser said": clip(error.error, 140), "The block starts": error.excerpt } }),
    );
  }
  return out;
}

/**
 * The canonical address a page names, when it is one address on the page's
 * own host that is the page itself reached another way, such as without its
 * query string. The plan asks that this address answers 200, so the runner
 * asks it. Returns null when there is nothing more to ask: the page names
 * its own address exactly, or checkPage has already failed it.
 */
export function canonicalToAsk(url, canonicals) {
  const named = [...new Set((canonicals ?? []).map((c) => normaliseAddress(c, url) ?? c))];
  if (named.length !== 1 || !safeUrl(named[0]) || !sameHost(named[0], url)) return null;
  if (withoutQuery(named[0]) !== withoutQuery(url)) return null;
  return named[0] === normaliseAddress(url) ? null : named[0];
}

/** The canonical address a page names must answer 200 itself. res is the answer to that address. */
export function checkCanonicalAnswer(url, canonical, res) {
  if (res?.challenge || res?.skipped) return [finding("canonical", "unmeasured", url, `Could not measure whether ${canonical} answers: ${res.challenge ?? `${res.skipped} was reached`}.`)];
  if (!res || res.error) return [finding("canonical", "fail", url, `The page names ${canonical} as its address, and that address gave ${res?.error ?? "no answer"}.`, { canonical })];
  if (res.redirects?.length) return [finding("canonical", "fail", url, `The page names ${canonical} as its address, and that address sends the reader on to ${res.finalUrl}.`, { canonical })];
  if (res.status !== 200) return [finding("canonical", "fail", url, `The page names ${canonical} as its address, and that address answers ${res.status}.`, { canonical, status: res.status })];
  return [];
}

/**
 * Every public page has a title no other public page on its host carries.
 *
 * pages: [{ url, title, isHome }], one for each public page that was
 * measured. An address reached with a query string is the same page as the
 * one without. Among pages that share a title, the one with the shortest
 * address keeps it and each of the others fails, so the count is the number
 * of pages that need a title written.
 */
export function checkTitles(pages) {
  const out = [];
  const same = (title) => simplifyQuotes(title).toLowerCase();
  const seen = new Map();
  const groups = new Map();
  for (const page of pages) {
    const key = withoutQuery(page.url);
    if (seen.has(key)) continue;
    seen.set(key, page);
    if (!page.title) {
      out.push(finding("own-title", "fail", page.url, "The page has no title."));
      continue;
    }
    const title = same(page.title);
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(page);
  }
  const pathOf = (page) => safeUrl(page.url)?.pathname ?? page.url;
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const ranked = [...group].sort(
      (a, b) => Number(Boolean(b.isHome)) - Number(Boolean(a.isHome)) || pathOf(a).length - pathOf(b).length || pathOf(a).localeCompare(pathOf(b)),
    );
    const keeper = ranked[0];
    for (const page of ranked.slice(1)) {
      const message = keeper.isHome
        ? "The page carries the home page's title."
        : `The page carries the title of ${pathOf(keeper)}. ${plural(group.length, "page", "pages")} on this host share it.`;
      out.push(finding("own-title", "fail", page.url, message, { quotes: { Title: clip(page.title, 120) }, sharedWith: keeper.url }));
    }
  }
  return out;
}

/**
 * A made-up address must answer 404. res is the final answer after redirects:
 * { status, finalUrl, redirects, error, challenge }.
 */
export function checkUnknownAddress(url, res, what = "A made-up address") {
  if (res?.challenge) return [finding("false-found", "unmeasured", url, `Could not measure: ${res.challenge}.`)];
  if (!res || res.error) return [finding("false-found", "unmeasured", url, `Could not measure: ${res?.error ?? "no answer"}.`)];
  if (res.status === 404 || res.status === 410) return [];
  const moved = res.finalUrl && normaliseAddress(res.finalUrl) !== normaliseAddress(url) ? ` after sending the reader to ${res.finalUrl}` : "";
  if (res.status >= 200 && res.status < 300) {
    return [finding("false-found", "fail", url, `${what} answers ${res.status}${moved}. A reader takes that as "found".`, { status: res.status })];
  }
  return [finding("false-found", "fail", url, `${what} answers ${res.status}${moved}. It should answer 404.`, { status: res.status })];
}

/** Does robots.txt name a sitemap on its own host? */
export function checkRobotsSitemap(robotsUrl, robots) {
  const named = robots.sitemaps ?? [];
  const own = named.filter((s) => sameHost(safeUrl(s, robotsUrl)?.href ?? "", robotsUrl));
  if (own.length) return [];
  const message = named.length
    ? `robots.txt names ${named.join(", ")} as the sitemap. That is another host.`
    : "robots.txt names no sitemap.";
  return [finding("robots-sitemap", "fail", robotsUrl, message)];
}

/** Does the sitemap list its own host's addresses? */
export function checkSitemapHosts(sitemapUrl, entries) {
  const off = entries.filter((entry) => !sameHost(entry.loc, sitemapUrl));
  if (off.length === 0) return [];
  const others = [...new Set(off.map((entry) => safeUrl(entry.loc)?.hostname ?? "an address that does not parse"))];
  return [
    finding("sitemap-other-host", "fail", sitemapUrl, `${off.length} of ${entries.length} addresses in the sitemap are on another host: ${others.join(", ")}.`, {
      count: off.length,
    }),
  ];
}

/**
 * May crawlers read an address the site points them to? by says where it is
 * named. robotsInfo is what robotsFromResponse gave for the address's host.
 * The message says who is kept out and who may still read; "*" is the group
 * for every reader that has no group of its own.
 */
export function checkAdvertisedAccess(url, robotsInfo, by, check = "advertised-blocked") {
  const blocked = blockedAgents(robotsInfo.robots, url);
  if (blocked.length === 0) return [];
  const everyone = ["*", ...CRAWLERS.map((c) => c.token)];
  const names = blocked.map((b) => b.agent);
  let who;
  if (names.length === everyone.length) {
    who = `every reader: all ${CRAWLERS.length} crawlers on the list, and "*", the group for everyone else.`;
  } else {
    const open = everyone.filter((name) => !names.includes(name));
    who = `${names.length} of ${everyone.length} readers: ${names.join(", ")}.${open.length <= 4 ? ` Still open to: ${open.join(", ")}.` : ""}`;
  }
  const why =
    robotsInfo.state === "unreachable"
      ? "it gave a server error, which crawlers read as a block on everything"
      : `rule ${[...new Set(blocked.map((b) => b.rule))].join(", ")}`;
  const host = safeUrl(url)?.hostname ?? "the host";
  return [finding(check, "fail", url, `${by ? `Named in ${by}. ` : ""}robots.txt on ${host} (${why}) keeps it from ${who}`, { agents: names })];
}

/**
 * A page that names an example campaign must say it is an example, beside the
 * name, in each place that names it: the title, the description and the body
 * text (plan row 1.1a asks for the word in the title and in the words).
 *
 * page: { title, description, bodyTexts }. bodyTexts is the page's body text
 * without its structured data, in one or more spellings.
 * titles: the names of the campaigns the public list marks as examples.
 * mustSay: the pattern that counts as saying it. near: how many characters
 * either side of the name it may stand, so the word has to sit in the same
 * block as the name. A stray "for example" elsewhere on the page says nothing
 * about the campaign.
 *
 * The message names the place that lacks the word, and says so when another
 * place does carry it, so a finding never claims more than the page shows.
 */
export function checkExampleCampaigns(url, page, titles, { mustSay, near = 200 } = {}) {
  const says = new RegExp(mustSay, "i");
  const bodies = [].concat(page?.bodyTexts ?? []).filter((text) => typeof text === "string" && text);
  const title = typeof page?.title === "string" ? page.title : "";
  const description = typeof page?.description === "string" ? page.description : "";
  const labelledNearby = (text, name) => {
    for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + name.length)) {
      const around = text.slice(Math.max(0, at - near), at) + " " + text.slice(at + name.length, at + name.length + near);
      if (says.test(around)) return true;
    }
    return false;
  };
  const named = [];
  const places = new Set();
  for (const name of titles ?? []) {
    const inBody = bodies.some((text) => text.includes(name));
    const gaps = [];
    if (title.includes(name) && !says.test(title)) gaps.push("the title");
    if (description.includes(name) && !says.test(description)) gaps.push("the description");
    if (inBody && !bodies.some((text) => labelledNearby(text, name))) gaps.push("the body text");
    if (gaps.length === 0) continue;
    named.push(name);
    for (const gap of gaps) places.add(gap);
  }
  if (named.length === 0) return [];
  const one = named.length === 1;
  const where = [...places];
  const list = where.length === 1 ? where[0] : `${where.slice(0, -1).join(", ")} and ${where[where.length - 1]}`;
  // Say what the page does carry, so the finding matches what a reader sees.
  const elsewhere = [];
  if (!places.has("the title") && says.test(title)) elsewhere.push("title");
  if (!places.has("the description") && says.test(description)) elsewhere.push("description");
  const also = elsewhere.length ? ` The page's ${elsewhere.join(" and ")} does say example.` : "";
  return [
    finding(
      "example-unlabelled",
      "fail",
      url,
      `The page names ${plural(named.length, "campaign", "campaigns")} that the public campaign list marks as ${one ? "an example" : "examples"}, and ${list} never ${where.length === 1 ? "says" : "say"} example beside the name.${also}`,
      { quotes: { Named: named.join(", ") }, places: where },
    ),
  ];
}

/**
 * The example check needs the campaign list. When the list could not be read,
 * or it marks campaigns as examples and gives no title to look for, the check
 * did not run, and the report must say so.
 */
export function checkExamplesReadable(url, read, note) {
  if (!read) {
    return [finding("example-unlabelled", "unmeasured", url, `Could not measure whether pages label example campaigns: the campaign list could not be read (${note ?? "the answer does not have the expected shape"}).`)];
  }
  if (read.unusable > 0) {
    return [
      finding(
        "example-unlabelled",
        "unmeasured",
        url,
        `Could not measure ${plural(read.unusable, "example campaign", "example campaigns")}: the list marks ${read.unusable === 1 ? "it as an example and gives it" : "them as examples and gives them"} no title to look for. The field the facts file names may have changed.`,
      ),
    ];
  }
  return [];
}

/**
 * Whose file is it? When two hosts serve the same bytes as llms.txt, the host
 * the file's first line names keeps it, and the other host is serving a file
 * about someone else. Returns a finding for a host that is not named, or a
 * note for the host that is.
 */
export function checkLlmsCopy({ url, hostName, text, twins }) {
  if (!twins || twins.length === 0) return { findings: [], note: null };
  const firstLine = withoutByteOrderMark(text).split(/\r\n|\r|\n/).find((line) => line.trim()) ?? "";
  const serve = `${twins.join(" and ")} ${twins.length === 1 ? "serves" : "serve"}`;
  const path = safeUrl(url)?.pathname ?? url;
  if (firstLine.toLowerCase().includes(String(hostName).toLowerCase())) {
    return { findings: [], note: `${path} is this host's own file. ${serve} the same bytes.` };
  }
  return {
    findings: [
      // One cause, two faults: the file says untrue things about this host
      // (accurate), and the host has no file of its own (understandable).
      finding("llms-copy", "fail", url, `The file is byte for byte the one ${serve}, and its first line does not name ${hostName}.`, {
        sameAs: twins,
        quotes: { "First line": clip(firstLine, 100) },
      }),
      finding("llms-file", "fail", url, `The host answers with another host's file here, so it has no ${path.slice(1)} of its own.`, { sameAs: twins }),
    ],
    note: null,
  };
}

/** A village's version against the latest release. A village updates when its people choose, so a gap is a warning. */
export function checkVillageVersion({ url, version, latest, note }) {
  if (!version) return [finding("village-version", "unmeasured", url, `Could not read the version this village runs: ${note ?? "no version in the answer"}.`)];
  if (!latest) return [];
  const order = compareVersions(version, latest);
  if (order === 0) return [];
  if (order === null) return [finding("village-version", "unmeasured", url, `Could not compare the version "${version}" with the latest release "${latest}".`)];
  return [finding("village-version", "warn", url, `The village reports version ${version}. The latest release is ${String(latest).replace(/^v/, "")}.`, { version, latest })];
}

/**
 * Did a crawler get the same answer as a plain reader?
 *
 * Each observation is { status, fingerprint, error, challenge, skipped }.
 *   plain        the plain reader's first fetch
 *   answer       the crawler's fetch
 *   plainAgain   a second plain fetch, made only when the first two differ
 *   answerAgain  a second crawler fetch, made only when it still differs
 *
 * Returns { verdict } with "same", "different", "unsteady" or "unmeasured" and
 * a message, or { need } naming the observation to fetch next. Nothing is
 * called different on one fetch: a page that was redeployed between two
 * requests differs for every reader, and that is not the crawler's doing.
 * A status that differs twice is different, whatever the status: a site that
 * sends crawlers an empty 503 while people get the page fails here.
 */
export function judgeCrawler({ token, plain, answer, plainAgain = null, answerAgain = null }) {
  const as = `As ${token}`;
  const same = (a, b) => !a.error && !b.error && a.status === b.status && a.fingerprint === b.fingerprint;
  const blocked = (o) => o.skipped || o.challenge;
  if (answer.skipped) return { verdict: "unmeasured", message: `${as}: not fetched, ${answer.skipped} was reached.` };
  if (answer.challenge) {
    return { verdict: "unmeasured", message: `${as}: could not measure, the answer was a ${answer.challenge}. What the real crawler's own addresses get is not visible from here.` };
  }
  if (same(answer, plain)) return { verdict: "same" };
  if (!plainAgain) return { need: "plainAgain" };
  if (blocked(plainAgain) || plainAgain.error) {
    return { verdict: "unmeasured", message: `${as}: the answer differed, and a second plain fetch to compare with could not be made.` };
  }
  if (same(answer, plainAgain)) return { verdict: "same" };
  if (!answerAgain) return { need: "answerAgain" };
  if (blocked(answerAgain)) return { verdict: "unmeasured", message: `${as}: the answer differed once, and the second try could not be measured.` };
  const steady = same(plain, plainAgain);
  if (same(answerAgain, plainAgain)) {
    if (!steady) return { verdict: "same" };
    const first = answer.error ? answer.error : `status ${answer.status}`;
    return { verdict: "unsteady", message: `${as}: the first try gave ${first}, the second try matched what a plain reader gets.` };
  }
  if (answerAgain.error) return { verdict: "different", message: `${as}: ${answerAgain.error}, on both tries. A plain reader gets ${plainAgain.status}.` };
  if (answerAgain.status !== plainAgain.status) {
    return { verdict: "different", message: `${as} the address answers ${answerAgain.status}. A plain reader gets ${plainAgain.status}.` };
  }
  if (steady) return { verdict: "different", message: `${as} the page is not the page a plain reader gets, on both tries. The status is ${answerAgain.status} for both readers.` };
  return {
    verdict: "unmeasured",
    message: `${as}: could not measure. The page changed between two fetches by the same plain reader, so a difference by crawler cannot be told from a change in the page.`,
  };
}

/** The crawler sample: the home page, then pages spread evenly across the rest, n in all. */
export function pickSample(urls, homeUrl, n) {
  const sorted = [...new Set(urls)].sort();
  const home = sorted.find((url) => normaliseAddress(url) === normaliseAddress(homeUrl));
  const sample = home ? [home] : [];
  const rest = sorted.filter((url) => url !== home);
  const want = Math.max(0, Math.min(n - sample.length, rest.length));
  for (let i = 0; i < want; i++) {
    const pick = rest[Math.floor(((i + 0.5) * rest.length) / want)];
    if (!sample.includes(pick)) sample.push(pick);
  }
  return sample;
}

/**
 * How many releases the pin is behind. tags is the list of release tags the
 * repository has published, newest first, as far as it was read. complete is
 * false when the list was cut short before the pinned release showed up, and
 * the count is then a floor.
 */
export function releasesBehind(pinned, tags, listEnded = true) {
  if (compareVersions(pinned, pinned) === null) return null;
  const newer = tags.filter((tag) => compareVersions(tag, pinned) === 1).length;
  const found = tags.some((tag) => compareVersions(tag, pinned) === 0);
  return { count: newer, complete: found || listEnded };
}

/** What goes in place of a parameter in a made-up address. */
export const MADE_UP_SEGMENT = "zz-llm-audit-not-here";
const MADE_UP_NUMBER = "999999991";

/**
 * One made-up address for each family of routes that take a parameter, such
 * as /blog/:slug. A family is everything that shares the path before the
 * first parameter, so /campaign/:id and /campaign/:id/manage are one family
 * and get one probe. A parameter named like an id gets a number no record
 * has. Families in private areas get none.
 *
 * mayBePrivate lists the routes the facts file allows to be private screens.
 * A family whose probed route is on it is marked private: its made-up address
 * may answer with a page that asks not to be indexed. Every other family is
 * public and must answer 404.
 *
 * neverJudged lists the routes whose addresses answer the same whether or not
 * a record stands behind them (facts.json). They get no probe.
 */
export function madeUpAddresses(patterns, privateMarks = [], mayBePrivate = [], neverJudged = []) {
  const families = new Map();
  for (const pattern of patterns) {
    if (neverJudged.includes(pattern)) continue;
    const segments = pattern.split("/");
    const first = segments.findIndex((segment) => segment.startsWith(":"));
    if (first < 0) continue;
    if (segments.some((segment) => segment.startsWith(":") && segment.endsWith("?"))) continue;
    const family = segments.slice(0, first).join("/") || "/";
    const path = segments
      .map((segment) => {
        if (!segment.startsWith(":")) return segment;
        return /^:(?:id|week)$|Id$/.test(segment) ? MADE_UP_NUMBER : MADE_UP_SEGMENT;
      })
      .join("/");
    if (isPrivatePath(path, privateMarks)) continue;
    const known = families.get(family);
    if (!known || pattern.length < known.pattern.length) {
      families.set(family, { family, pattern, path, private: isPrivatePath(pattern, mayBePrivate) });
    }
  }
  return [...families.values()];
}

/** Does a path fit a route pattern such as /blog/:slug? One segment for each parameter. */
export function matchesRoutePattern(pattern, path) {
  const want = String(pattern).split("/");
  const have = String(path).split("?")[0].split("/");
  if (want.length !== have.length) return false;
  return want.every((segment, i) => (segment.startsWith(":") ? have[i].length > 0 : segment === have[i]));
}

/**
 * The plan's Test A reads one stored example for each public route that takes
 * a parameter. examples maps a route pattern to one real path (facts.json,
 * routeExamples). Returns the examples to fetch and the public patterns that
 * have none, which the report lists as not covered.
 */
export function routeExamples(patterns, examples = {}, privateMarks = [], mayBePrivate = []) {
  const stored = [];
  const missing = [];
  for (const pattern of patterns) {
    if (!pattern.includes(":")) continue;
    if (pattern.split("/").some((segment) => segment.startsWith(":") && segment.endsWith("?"))) continue;
    if (isPrivatePath(pattern, privateMarks) || isPrivatePath(pattern, mayBePrivate)) continue;
    const path = examples[pattern];
    if (typeof path === "string" && matchesRoutePattern(pattern, path)) stored.push({ pattern, path });
    else missing.push(pattern);
  }
  return { stored, missing };
}

/**
 * A page that belongs to another host, asked of this one. It must answer 404,
 * or send the reader to another host. A 200 here means this host serves a
 * second copy of someone else's page.
 */
export function checkForeignPath(url, res) {
  if (res?.challenge) return [finding("false-found", "unmeasured", url, `Could not measure: ${res.challenge}.`)];
  if (!res || res.error) return [finding("false-found", "unmeasured", url, `Could not measure: ${res?.error ?? "no answer"}.`)];
  if (res.status === 404 || res.status === 410) return [];
  // leftTo is where a redirect pointed when the audit did not follow it off our hosts.
  const sentTo = res.leftTo ?? res.finalUrl;
  if (sentTo && !sameHost(sentTo, url)) return [];
  return [
    finding("false-found", "fail", url, `This address belongs to another host, and this host answers ${res.status} for it. It should answer 404 or send the reader to the host the page belongs to.`, {
      status: res.status,
    }),
  ];
}

// ==== Being a polite client ====

/** How the runner waits and when it gives up. Kept here so the rules have tests. */
export const PACE = {
  afterNoAnswerMs: 20_000,
  afterServerErrorMs: 3_000,
  afterRateLimitMs: 3_000,
  // A site that asks for a longer wait than this gets no second request for that address.
  longestRetryAfterSeconds: 5,
  // This many rate limits in a row from one host, and the audit stops asking that host.
  stopAfterRateLimits: 3,
};

/** The wait a Retry-After header asks for, in seconds. It may be a number or a date. Null when it says nothing. */
export function retryAfterSeconds(value, now = Date.now()) {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const text = String(value).trim();
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
  const when = Date.parse(text);
  return Number.isNaN(when) ? null : Math.max(0, Math.ceil((when - now) / 1000));
}

/**
 * How long to wait before the one retry, in milliseconds, or null for no
 * retry. A rate limit is never retried sooner than the site asked, and never
 * at all when it asked for more than a few seconds: a client that keeps
 * asking is the one way this audit could look like an attack.
 */
export function retryWait({ status, error, retryAfter, now = Date.now() }) {
  if (error) return PACE.afterNoAnswerMs;
  if (status === 429) {
    const asked = retryAfterSeconds(retryAfter, now);
    if (asked === null) return PACE.afterRateLimitMs;
    if (asked > PACE.longestRetryAfterSeconds) return null;
    return Math.max(asked * 1000, 1000);
  }
  if (status === 502 || status === 503 || status === 504) return PACE.afterServerErrorMs;
  return null;
}

/** Two host names are one site when they differ only by a leading "www.". */
export function sameSite(a, b) {
  const bare = (name) => String(name ?? "").toLowerCase().replace(/^www\./, "");
  return Boolean(a) && Boolean(b) && bare(a) === bare(b);
}

/**
 * May the audit follow this redirect? It follows one only to a host it was
 * sent to audit, or to the same site the request started on when that site is
 * one of ours or a service the facts file names. A redirect that leaves our
 * hosts is where the audit stops: what another site answers is not ours to
 * ask over and over.
 */
export function mayFollowRedirect(startUrl, nextUrl, trustedHosts) {
  const start = safeUrl(startUrl)?.hostname;
  const next = safeUrl(nextUrl)?.hostname;
  if (!start || !next) return false;
  const trusted = (name) => [...trustedHosts].some((host) => sameSite(host, name));
  if (!trusted(start)) return false;
  return trusted(next);
}

/**
 * What an answer from someone else's site says about a link of ours.
 *   "gone"     the address does not exist: 404, 410, or a name that does not
 *              resolve. That is a dead link in our file.
 *   "refused"  the site would not answer the audit: a sign-in wall, a block,
 *              a rate limit, a server error, or no answer in time. That says
 *              nothing about our link, so it is "could not measure".
 *   "answers"  anything else, a redirect included.
 */
export function outsideVerdict(res) {
  if (!res) return "refused";
  if (res.error) return /ENOTFOUND|EAI_AGAIN/.test(res.error) ? "gone" : "refused";
  if (res.challenge) return "refused";
  if (res.status === 404 || res.status === 410) return "gone";
  if (res.status >= 400 || res.status === 0) return "refused";
  return "answers";
}

// ==== The things we run, row by row ====

/**
 * The plan's Test B, for each thing section 5 of the plan says we run.
 *
 * rows come from the runner, which has already looked each fact up:
 *   { id, name, page, pageFacts: { unmeasured, status, chars, error },
 *     llms: { own, why, links } or null,
 *     description: { kind, address, ok, note, blockedBy } }
 * ok is true, false or null (could not measure). blockedBy is the list of
 * crawlers robots.txt keeps out, or null when there is nothing to open.
 *
 * Each row gets four answers, and each "no" is one failing check under B:
 *   words      the official page has its words in the page itself
 *   linked     the llms.txt of the host that serves the page links it
 *   described  the description for machines is there and parses
 *   open       robots.txt lets crawlers read that description
 *
 * ran counts, for each row's host, the answers that were a yes or a no: the
 * checks that ran and could have failed.
 */
export function evaluateOfferings(rows, { pageNeedsCharacters }) {
  const table = [];
  const findings = [];
  const ran = {};
  const count = (row) => {
    const host = row.host ?? "across services";
    ran[host] = (ran[host] ?? 0) + 1;
  };
  const fail = (check, address, message, row) => findings.push(finding(check, "fail", address, `${row.name}: ${message}`, { offering: row.id }));
  const unmeasured = (check, address, message, row) => findings.push(finding(check, "unmeasured", address, `${row.name}: could not measure. ${message}`, { offering: row.id }));
  for (const row of rows) {
    const cells = { words: "yes", linked: "yes", described: "yes", open: "yes" };
    const p = row.pageFacts ?? { unmeasured: "the page was not fetched" };
    if (p.unmeasured) {
      cells.words = "unmeasured";
      unmeasured("offering-page", row.page, `${p.unmeasured[0].toUpperCase()}${p.unmeasured.slice(1)}.`, row);
    } else {
      count(row);
      if (p.redirectedTo) {
        cells.words = "no";
        fail("offering-page", row.page, `its official page sends the reader on to ${p.redirectedTo}.`, row);
      } else if (p.error || p.status !== 200) {
        cells.words = "no";
        fail("offering-page", row.page, `its official page ${p.error ? `gave ${p.error}` : `answers ${p.status}`}.`, row);
      } else if (p.chars < pageNeedsCharacters) {
        cells.words = "no";
        fail("offering-page", row.page, `its official page has ${p.chars} characters of text in the page itself, fewer than ${pageNeedsCharacters}.`, row);
      }
    }

    if (!row.llms) {
      cells.linked = "unmeasured";
      unmeasured("offering-linked", row.page, "The host's llms.txt could not be read.", row);
    } else {
      count(row);
      if (!row.llms.own) {
        cells.linked = "no";
        fail("offering-linked", row.page, `its host has no llms.txt of its own (${row.llms.why}), so nothing links its official page.`, row);
      } else if (!row.llms.links) {
        cells.linked = "no";
        fail("offering-linked", row.page, "its host's llms.txt does not link its official page.", row);
      }
    }

    const d = row.description ?? { kind: "none", ok: false, note: "no description is named" };
    const at = d.address ?? row.page;
    if (d.ok === null || d.ok === undefined) {
      cells.described = "unmeasured";
      unmeasured("offering-described", at, `${d.note ?? "The description could not be read"}.`, row);
    } else {
      count(row);
      if (!d.ok) {
        cells.described = "no";
        fail("offering-described", at, `${d.note}.`, row);
      }
    }
    if (d.blockedBy === null || d.blockedBy === undefined) {
      cells.open = d.ok === false || d.ok === null || d.ok === undefined ? "none" : "unmeasured";
    } else {
      count(row);
      if (d.blockedBy.length > 0) {
        cells.open = "no";
        fail("offering-blocked", at, `robots.txt keeps ${plural(d.blockedBy.length, "reader", "readers")} out of its description for machines: ${d.blockedBy.join(", ")}.`, row);
      }
    }
    table.push({ id: row.id, name: row.name, page: row.page, description: d.kind, cells });
  }
  return { table, findings, ran };
}

// ==== Days in a row ====

/** The name of the hidden line the workflow keeps in the issue. */
export const HISTORY_MARK = "llm-audit-history";

/** How a kind of failure is named in the history: host, check and rule. Held-back findings share one name. */
export function failureKinds(findings, heldBack = 0) {
  const kinds = {};
  for (const f of findings) {
    if (f.level !== "fail") continue;
    const key = [f.host ?? "across services", f.check, f.detail?.rule].filter(Boolean).join(" | ");
    kinds[key] = (kinds[key] ?? 0) + 1;
  }
  if (heldBack > 0) kinds["held back"] = heldBack;
  return kinds;
}

/**
 * Reads the history the workflow keeps: either the JSON itself, or a text
 * (the issue) that holds it in one hidden comment line. Anything that does
 * not fit is dropped: the text is public, so it is read as data and never
 * trusted. Never throws.
 */
export function parseHistory(text) {
  const empty = { days: [], last: null };
  const source = String(text ?? "");
  const marked = new RegExp(`<!--\\s*${HISTORY_MARK}:\\s*(\\{[\\s\\S]*?\\})\\s*-->`).exec(source);
  let value;
  try {
    value = JSON.parse(marked ? marked[1] : source);
  } catch {
    return empty;
  }
  if (!value || typeof value !== "object" || !Array.isArray(value.days)) return empty;
  const isDay = (day) => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`));
  const count = (n) => Number.isInteger(n) && n >= 0;
  const days = value.days
    .filter((d) => d && isDay(d.day) && count(d.A) && count(d.B) && count(d.D) && typeof d.ok === "boolean")
    .map((d) => ({ day: d.day, A: d.A, B: d.B, D: d.D, ok: d.ok }));
  let last = null;
  if (value.last && isDay(value.last.day) && value.last.kinds && typeof value.last.kinds === "object") {
    const kinds = {};
    for (const [key, n] of Object.entries(value.last.kinds).slice(0, 400)) {
      if (typeof key === "string" && key.length <= 200 && count(n)) kinds[key] = n;
    }
    last = { day: value.last.day, kinds };
  }
  return { days, last };
}

/** The history as the one hidden line the workflow writes into the issue. It can never close the comment early. */
export function historyLine(history) {
  return `<!-- ${HISTORY_MARK}: ${JSON.stringify({ days: history.days, last: history.last }).replace(/>/g, "\\u003e").replace(/</g, "\\u003c")} -->`;
}

/**
 * Adds today's run to the history and counts the days in a row.
 *
 * today: { day, A, B, D, complete, kinds }. A day counts only when A, B and D
 * are all zero and the run measured everything it set out to. Two runs on one
 * day keep the worse of the two, so running again cannot turn a failing day
 * into a passing one. A day with no run breaks the row.
 *
 * Returns the new history, the count, and what changed since the last run:
 * kinds of failure that are new, that grew, and that are gone.
 */
export function updateHistory(previous, today, { target = 14, keep = 30 } = {}) {
  const before = previous && Array.isArray(previous.days) ? previous : { days: [], last: null };
  const byDay = new Map(before.days.map((d) => [d.day, { ...d }]));
  const mine = { day: today.day, A: today.A, B: today.B, D: today.D, ok: Boolean(today.complete) };
  const had = byDay.get(today.day);
  byDay.set(
    today.day,
    had ? { day: today.day, A: Math.max(had.A, mine.A), B: Math.max(had.B, mine.B), D: Math.max(had.D, mine.D), ok: had.ok && mine.ok } : mine,
  );
  const days = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-keep);

  let streak = 0;
  const kept = new Map(days.map((d) => [d.day, d]));
  const cursor = new Date(`${today.day}T00:00:00Z`);
  for (;;) {
    const d = kept.get(cursor.toISOString().slice(0, 10));
    if (!d || !d.ok || d.A + d.B + d.D > 0) break;
    streak++;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  const changes = { comparedWith: before.last?.day ?? null, fresh: [], grown: [], gone: [] };
  if (before.last) {
    const old = before.last.kinds;
    for (const [kind, n] of Object.entries(today.kinds ?? {})) {
      if (!(kind in old)) changes.fresh.push({ kind, n });
      else if (n > old[kind]) changes.grown.push({ kind, from: old[kind], to: n });
    }
    for (const [kind, n] of Object.entries(old)) if (!(kind in (today.kinds ?? {}))) changes.gone.push({ kind, n });
  }
  // A held-back finding reaches nobody by itself, so the workflow makes noise on the day the count goes up.
  const heldBackRose = (today.kinds?.["held back"] ?? 0) > (before.last?.kinds?.["held back"] ?? 0);
  return { days, last: { day: today.day, kinds: today.kinds ?? {} }, streak, target, changes, heldBackRose };
}

// ==== The scoreboard and the reports ====

/** The row a public report files its held-back findings under, so it names no host for them. */
export const HELD_BACK_ROW = "held back";

/**
 * Counts failing checks per host and per test, beside how many checks of that
 * test ran there. Warnings, "could not measure" and findings that are reported
 * and never counted (level "note") are counted beside them and never added in.
 *
 * runs: { [host]: { A, B, C, D } }, the checks that ran and could have failed.
 * A cell with no check run is not a pass, so it is kept apart from a zero.
 */
export function buildScoreboard(findings, hostOrder = [], runs = {}) {
  const rows = new Map();
  const row = (host) => {
    if (!rows.has(host)) rows.set(host, { host, A: 0, B: 0, C: 0, D: 0, ran: { A: 0, B: 0, C: 0, D: 0 }, warnings: 0, unmeasured: 0, notes: 0 });
    return rows.get(host);
  };
  for (const host of hostOrder) row(host);
  for (const f of findings) {
    const r = row(f.host ?? "across services");
    if (f.level === "fail") r[f.test]++;
    else if (f.level === "warn") r.warnings++;
    else if (f.level === "unmeasured") r.unmeasured++;
    else if (f.level === "note") r.notes++;
  }
  for (const [host, counts] of Object.entries(runs ?? {})) {
    const r = row(host);
    for (const t of TESTS) r.ran[t.id] += counts?.[t.id] ?? 0;
  }
  const list = [...rows.values()];
  const total = { host: "total", A: 0, B: 0, C: 0, D: 0, ran: { A: 0, B: 0, C: 0, D: 0 }, warnings: 0, unmeasured: 0, notes: 0 };
  for (const r of list) {
    for (const t of TESTS) {
      // A failing check ran, whatever the tally says.
      r.ran[t.id] = Math.max(r.ran[t.id], r[t.id]);
      total.ran[t.id] += r.ran[t.id];
    }
    for (const key of ["A", "B", "C", "D", "warnings", "unmeasured", "notes"]) total[key] += r[key];
  }
  return { rows: list, total, failing: total.A + total.B + total.C + total.D };
}

/** One cell: failing checks of checks run, or a dash where no check of that test ran. */
export function boardCell(row, test) {
  const ran = row.ran?.[test] ?? 0;
  return ran === 0 && row[test] === 0 ? "-" : `${row[test]}/${ran}`;
}

const BOARD_COLUMNS = [
  { key: "host", head: "host", get: (r) => r.host },
  ...TESTS.map((t) => ({ key: t.id, head: `${t.id} ${t.name}`, get: (r) => boardCell(r, t.id) })),
  { key: "warnings", head: "warnings", get: (r) => r.warnings },
  { key: "unmeasured", head: "unmeasured", get: (r) => r.unmeasured },
  { key: "notes", head: "not counted", get: (r) => r.notes },
];

const BOARD_LEGEND =
  "Each cell is failing checks / checks run. A dash means no check of that test ran there, which is not a pass. Unmeasured: the site sent a rate limit or a bot check, or did not answer. Not counted: found on a village's own pages, which are the village's choice.";

/** The scoreboard as fixed-width text, one row per host. */
export function renderScoreboard(board) {
  const rows = [...board.rows, board.total];
  const width = (c) => Math.max(c.head.length, ...rows.map((r) => String(c.get(r)).length));
  const line = (get) =>
    BOARD_COLUMNS.map((c, i) => (i === 0 ? String(get(c)).padEnd(width(c)) : String(get(c)).padStart(width(c))))
      .join("  ")
      .trimEnd();
  return [line((c) => c.head), ...rows.map((r) => line((c) => c.get(r)))].join("\n");
}

/**
 * Findings of one level, gathered by host and check and ranked: the heaviest
 * check first, then the group with the most addresses.
 */
export function groupFindings(findings, level = "fail") {
  const groups = new Map();
  for (const f of findings) {
    if (f.level !== level) continue;
    const key = `${f.host ?? "across services"}\n${f.check}\n${f.test}`;
    if (!groups.has(key)) {
      groups.set(key, {
        host: f.host ?? "across services",
        check: f.check,
        test: f.test,
        weight: CHECKS[f.check].weight,
        title: CHECKS[f.check].title,
        items: [],
      });
    }
    groups.get(key).items.push(f);
  }
  return [...groups.values()].sort(
    (a, b) => b.weight - a.weight || b.items.length - a.items.length || a.host.localeCompare(b.host),
  );
}

function shortAddress(address) {
  const u = safeUrl(address);
  if (!u) return String(address);
  return `${u.pathname}${u.search}` || "/";
}

/** An address without its scheme, for a line a person reads. */
function hostAndPath(address) {
  const u = safeUrl(address);
  return u ? `${u.host}${u.pathname === "/" ? "" : u.pathname}${u.search}` : String(address);
}

function testLabel(id) {
  const t = TESTS.find((one) => one.id === id);
  return t ? `${t.id} ${t.name}` : id;
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

/** What a page said, kept apart from the message so a public report can leave it out. */
function quoted(f) {
  return Object.entries(f.detail?.quotes ?? {})
    .filter(([, text]) => typeof text === "string" && text)
    .map(([label, text]) => ` ${label}: "${text}".`)
    .join("");
}

/**
 * Where most of a kind's failures sit: the folders that hold three or more of
 * them, largest first. Eighty forum posts on one template are one piece of
 * work, and the summary should say so.
 */
export function routeGroups(items, limit = 3) {
  const folders = new Map();
  for (const f of items) {
    const u = safeUrl(f.address);
    if (!u) continue;
    const folder = u.pathname.slice(0, u.pathname.lastIndexOf("/") + 1);
    if (folder.length <= 1) continue;
    folders.set(folder, (folders.get(folder) ?? 0) + 1);
  }
  return [...folders.entries()]
    .filter(([, n]) => n >= 3)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([folder, n]) => ({ folder, n }));
}

/**
 * The kinds of failure, worst first. One kind is one check, under one test,
 * across every host: how many checks fail, on which hosts, one example, where
 * most of them sit, what the example got wrong and what to do.
 */
export function failureKindsRanked(findings) {
  const kinds = new Map();
  for (const group of groupFindings(findings, "fail")) {
    const key = `${group.check}\n${group.test}`;
    if (!kinds.has(key)) kinds.set(key, { check: group.check, test: group.test, weight: group.weight, hosts: [], count: 0, items: [] });
    const kind = kinds.get(key);
    kind.hosts.push({ host: group.host, n: group.items.length });
    kind.count += group.items.length;
    kind.items.push(...group.items);
  }
  return [...kinds.values()]
    .sort((a, b) => b.weight - a.weight || b.count - a.count)
    .map((kind) => {
      const known = CHECKS[kind.check];
      const first = kind.items[0];
      const headline = kind.count === 1 ? known.one ?? known.title : (known.many ?? `${known.title} ({n})`).replace("{n}", String(kind.count));
      // A kind may hold several rules. The example speaks for its own rule, so
      // the advice is a rule's own only when every failure in the kind shares it.
      const rules = new Map();
      for (const f of kind.items) if (f.detail?.rule) rules.set(f.detail.rule, (rules.get(f.detail.rule) ?? 0) + 1);
      const advice = new Set(kind.items.map((f) => f.detail?.todo ?? null));
      const shared = advice.size === 1 ? [...advice][0] : null;
      return {
        check: kind.check,
        test: kind.test,
        count: kind.count,
        hosts: kind.hosts,
        headline,
        example: first.address,
        fault: first.detail?.fault ?? null,
        rule: first.detail?.rule ?? null,
        rules: [...rules.entries()].map(([id, n]) => ({ id, n })),
        routes: kind.count >= 6 ? routeGroups(kind.items) : [],
        todo: shared ?? known.todo ?? "See the full report.",
      };
    });
}

/**
 * The exit code.
 *   0  nothing fails, and every host on the list was measured
 *   1  at least one check fails, or a warning does under --strict
 *   2  the run could not finish: no host could be measured, or nothing fails
 *      and a host could not be measured, so the run cannot be called a pass
 *
 * unmeasuredHosts: the hosts whose home page gave a bot challenge, a rate
 * limit or no answer, or that the request cap kept the audit from reaching.
 * hosts: how many hosts the run set out to audit.
 */
export function exitCodeFor(board, { strict = false, hosts = 0, unmeasuredHosts = [] } = {}) {
  if (hosts > 0 && unmeasuredHosts.length >= hosts) return 2;
  if (board.failing > 0) return 1;
  if (strict && board.total.warnings > 0) return 1;
  if (unmeasuredHosts.length > 0) return 2;
  return 0;
}

/**
 * Did the run measure everything it set out to? A day counts toward the
 * plan's fourteen days only when this holds: every host answered, nothing was
 * cut by a cap or an option, and no check came back "could not measure".
 */
export function runIsComplete(result) {
  if ((result.unmeasuredHosts ?? []).length > 0) return false;
  if ((result.notCovered ?? []).some((item) => item.kind !== "standing")) return false;
  if (result.args?.hosts?.length || result.args?.max) return false;
  return !(result.findings ?? []).some((f) => f.level === "unmeasured");
}

/**
 * A copy of a result that is safe to publish: it names each check and each
 * address and quotes nothing a page said. Findings from rules marked sensitive
 * (money, the cooperative, a person) are held back: the copy counts them in
 * one row of their own, with no host, no check and no address. The hub's
 * repository is public, so its issue and its build artifacts are public too,
 * and the workflow publishes this copy.
 */
export function publicCopy(result) {
  const copy = JSON.parse(JSON.stringify(result));
  copy.public = true;
  const held = [];
  copy.findings = copy.findings.filter((f) => {
    if (!f.detail?.sensitive) return true;
    held.push({ host: HELD_BACK_ROW, check: f.check, test: f.test, level: f.level });
    return false;
  });
  for (const f of copy.findings) {
    if (!f.detail) continue;
    delete f.detail.quotes;
    delete f.detail.matches;
  }
  copy.heldBack = { total: held.length, failing: held.filter((f) => f.level === "fail").length };
  const order = (result.scoreboard?.rows ?? []).map((r) => r.host);
  copy.scoreboard = buildScoreboard([...copy.findings, ...held], held.length ? [...order, HELD_BACK_ROW] : order, result.runs ?? {});
  for (const host of copy.hosts ?? []) {
    for (const page of host.pages ?? []) {
      delete page.title;
      delete page.description;
    }
  }
  delete copy.exampleCampaigns;
  return copy;
}

const VILLAGE_LINE = "A village's own pages are reported and never counted.";

function pinLine(versions) {
  const v = versions ?? {};
  if (!v.pinned) return "The hub's Village OS pin could not be read.";
  if (!v.latest) return `The hub's Village OS pin is ${v.pinned}. The latest release could not be read${v.latestNote ? ` (${v.latestNote})` : ""}.`;
  const behind = v.releasesBehind;
  let gap = "";
  if (behind && behind.count === 0) gap = "It is level with the latest release.";
  else if (behind) gap = `It is ${behind.complete ? "" : "at least "}${plural(behind.count, "release", "releases")} behind the latest, ${v.latest}.`;
  else gap = `The latest release is ${v.latest}.`;
  return `The hub's Village OS pin is ${v.pinned}. ${gap} The pin is moved by hand, so this is printed and never fails.`;
}

/** One piece of live state as a sentence that is true today, and what it meant for the rules. */
export function stateLine(name, state) {
  if (state.value === null) return `\`${name}\` could not be read, so the rules that wait on it did not run.${state.note ? ` ${state.note}` : ""}`;
  const sentence = state.value ? state.whenTrue : state.whenFalse;
  return `\`${name}\`: ${sentence ?? (state.value ? "holds" : "does not hold")}`;
}

/** The plain words for the days in a row and for what changed since the last run. */
function historyLines(history) {
  if (!history) return [];
  const lines = [`Days in a row with A, B and D at zero and everything measured: ${history.streak} of ${history.target}.`];
  const c = history.changes;
  if (!c.comparedWith) {
    lines.push("New since the last run: there is no earlier run to compare with.");
    return lines;
  }
  const parts = [];
  if (c.fresh.length) parts.push(`${plural(c.fresh.length, "new kind of failure", "new kinds of failure")}: ${c.fresh.slice(0, 6).map((k) => `${k.kind} (${k.n})`).join("; ")}${c.fresh.length > 6 ? `; and ${c.fresh.length - 6} more` : ""}`);
  if (c.grown.length) parts.push(`${plural(c.grown.length, "kind grew", "kinds grew")}: ${c.grown.slice(0, 4).map((k) => `${k.kind} (${k.from} to ${k.to})`).join("; ")}${c.grown.length > 4 ? `; and ${c.grown.length - 4} more` : ""}`);
  if (c.gone.length) parts.push(`${plural(c.gone.length, "kind is gone", "kinds are gone")}`);
  lines.push(`New since the last run (${c.comparedWith}): ${parts.length ? `${parts.join(". ")}.` : "nothing."}`);
  return lines;
}

/**
 * Everything the summary says, as plain data. The screen and the issue are
 * two drawings of this one model, so they can never disagree.
 */
export function summarise(result) {
  const board = result.scoreboard;
  const kinds = failureKindsRanked(result.findings);
  const top = kinds.slice(0, 10);
  const rest = kinds.slice(10);
  const warnings = warningLines(result.findings);
  const unmeasured = result.findings.filter((f) => f.level === "unmeasured");
  const code = result.exitCode;
  const missed = (result.unmeasuredHosts ?? []).map((h) => h.host);
  const warned = plural(board.total.warnings, "warning", "warnings");
  let exit;
  if (code === 2 && board.failing === 0 && missed.length > 0 && missed.length < result.hosts.length) {
    exit = `Exit 2. No check fails, and ${plural(missed.length, "host", "hosts")} could not be measured: ${missed.join(", ")}. That is not a pass.`;
  } else if (code === 2) {
    exit = "Exit 2. No host could be measured, so the run could not finish. Check the network this ran on.";
  } else if (code === 0) {
    exit = result.complete === false
      ? `Exit 0. No check fails. ${warned}. Some things could not be measured or were left out, so this run does not count as a passing day.`
      : `Exit 0. Nothing fails. ${warned}.`;
  } else if (board.failing > 0) {
    exit = `Exit 1. ${plural(board.failing, "check fails", "checks fail")}. ${warned}.${missed.length ? ` Not measured: ${missed.join(", ")}.` : ""}`;
  } else {
    exit = `Exit 1. No check fails, and --strict counts the ${warned}.`;
  }
  return {
    head: `LLM audit of ${plural(result.hosts.length, "host", "hosts")}, ${result.finishedAt}, ${plural(result.requests.total, "request", "requests")}. ${VILLAGE_LINE}`,
    board,
    kinds: top,
    rest,
    failing: board.failing,
    heldBack: result.heldBack?.total ?? 0,
    warnings,
    history: historyLines(result.history),
    pin: pinLine(result.versions),
    unmeasured,
    notCovered: result.notCovered ?? [],
    report: result.public ? "the file audit.md in the artifact llm-audit-report, on the run's page" : result.outFiles?.markdown ?? null,
    exit,
  };
}

/**
 * The warnings as a few lines. A kind with one or two warnings prints each of
 * them. A larger kind prints one line with its count, so thirty pages without
 * a description never push a village that is behind the latest release off
 * the screen. That warning always comes first.
 */
export function warningLines(findings) {
  const kinds = new Map();
  for (const f of findings) {
    if (f.level !== "warn") continue;
    if (!kinds.has(f.check)) kinds.set(f.check, []);
    kinds.get(f.check).push(f);
  }
  const first = ["village-version", "pin-repository"];
  const rank = (check) => (first.includes(check) ? first.indexOf(check) : first.length);
  const lines = [];
  for (const [check, items] of [...kinds.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || CHECKS[b[0]].weight - CHECKS[a[0]].weight)) {
    if (items.length <= 2 || first.includes(check)) {
      for (const f of items) lines.push({ text: `${f.host ?? "across services"} ${shortAddress(f.address)}: ${f.message}`, count: 1 });
    } else {
      lines.push({ text: `${items.length} of one kind: ${CHECKS[check].title}. Each is in the full report.`, count: items.length });
    }
  }
  return { total: [...kinds.values()].reduce((n, items) => n + items.length, 0), lines };
}

/**
 * A few plain facts about a run, one to a line, for the workflow to read.
 * Every value is a word or a number the audit made itself.
 */
export function statusLines(result) {
  const yes = (value) => (value ? "yes" : "no");
  return [
    `exit=${result.exitCode}`,
    `failing=${result.scoreboard.failing}`,
    `complete=${yes(result.complete === true)}`,
    `held_back=${result.heldBack?.total ?? 0}`,
    `held_back_rose=${yes(result.history?.heldBackRose === true)}`,
    `new_kinds=${result.history?.changes?.fresh?.length ?? 0}`,
    "",
  ].join("\n");
}

const HELD_BACK_NOTE =
  "They are about money, the cooperative or a person. Nobody is sent them: someone with the repository runs the audit on their own computer to read them.";

/** Breaks a line at spaces so no line is longer than width. A single word that is longer stays whole. */
export function wrapText(text, width = 100, indent = "") {
  const out = [];
  let line = "";
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : `${indent}${word}`;
    if (line && next.length > width) {
      out.push(line);
      line = `${indent}${word}`;
    } else {
      line = next;
    }
  }
  if (line) out.push(line);
  return out;
}

/** One line for the kinds of failure below the ten: how many, how many checks, and under which tests. */
function moreKinds(rest) {
  const checks = rest.reduce((n, kind) => n + kind.count, 0);
  const byTest = TESTS.map((t) => [t.id, rest.filter((kind) => kind.test === t.id).reduce((n, kind) => n + kind.count, 0)]).filter(([, n]) => n > 0);
  return `And ${plural(rest.length, "more kind", "more kinds")} of failure, ${plural(checks, "failing check", "failing checks")} in all: ${byTest.map(([id, n]) => `${n} under ${id}`).join(", ")}. The full report lists each.`;
}

/** When a kind of failure holds more than one rule, the rules by name, so the one example is not read as the whole. */
function rulesBroken(kind) {
  if ((kind.rules ?? []).length < 2) return "";
  const shown = kind.rules.slice(0, 5).map((rule) => `${rule.id} (${rule.n})`).join(", ");
  return ` ${kind.rules.length} rules are broken: ${shown}${kind.rules.length > 5 ? `, and ${kind.rules.length - 5} more` : ""}.`;
}

function kindLines(kind) {
  const where = kind.hosts.length === 1 ? ` on ${kind.hosts[0].host}` : `, on ${kind.hosts.length} hosts`;
  const routes = kind.routes.length ? ` Most are under ${kind.routes.map((r) => `${r.folder} (${r.n})`).join(", ")}.` : "";
  return {
    title: `[${kind.test}] ${kind.headline}${where}.`,
    example: `${hostAndPath(kind.example)}.${kind.fault ? ` ${kind.fault}` : ""}${routes}${rulesBroken(kind)}`,
    todo: kind.todo,
  };
}

/** The summary printed at the end of a run. No line is cut, and none but the scoreboard is longer than 100 characters. */
export function renderSummary(result) {
  const s = summarise(result);
  const lines = [];
  const say = (text, indent = "") => lines.push(...wrapText(text, 100, indent));
  say(s.head);
  lines.push("");
  lines.push("Failing checks / checks run, by host and by test of the plan");
  lines.push(renderScoreboard(s.board));
  say(BOARD_LEGEND, "  ");
  lines.push("");
  lines.push("What each test does not measure yet");
  for (const t of TESTS) say(`${t.id}: ${NOT_MEASURED_YET[t.id]}`, "  ");
  lines.push("");
  if (s.kinds.length) {
    lines.push(s.kinds.length === 1 ? "The one kind of failure" : `The ${s.kinds.length < 10 ? s.kinds.length : "ten"} worst kinds of failure`);
    s.kinds.forEach((kind, i) => {
      const k = kindLines(kind);
      const n = `${String(i + 1).padStart(2)}. `;
      const title = wrapText(k.title, 100 - n.length);
      lines.push(`${n}${title[0]}`, ...title.slice(1).map((l) => `    ${l}`));
      say(`Example: ${k.example}`, "    ");
      say(`To do: ${k.todo}`, "    ");
    });
    if (s.rest.length) say(moreKinds(s.rest));
  } else if (s.failing === 0) {
    lines.push("No check fails.");
  } else {
    lines.push("Every failing check is held back from this public report.");
  }
  if (s.heldBack) {
    lines.push("");
    say(`${plural(s.heldBack, "finding is", "findings are")} held back from this public report. ${HELD_BACK_NOTE}`);
  }
  if (s.warnings.total) {
    lines.push("");
    lines.push(`Warnings (${s.warnings.total})`);
    for (const line of s.warnings.lines) say(line.text, "  ");
  }
  lines.push("");
  for (const line of s.history) say(line);
  say(s.pin);
  if (s.unmeasured.length) {
    lines.push("");
    lines.push(`Could not measure (${s.unmeasured.length}). These are not failures and they are not passes.`);
    for (const f of s.unmeasured.slice(0, 4)) say(`${f.host ?? "across services"} ${shortAddress(f.address)}: ${f.message}`, "  ");
    if (s.unmeasured.length > 4) lines.push(`  and ${s.unmeasured.length - 4} more in the full report`);
  }
  if (s.notCovered.length) {
    lines.push("");
    lines.push("Not covered by this run");
    for (const item of s.notCovered.slice(0, 8)) say(`${item.host}: ${item.what}`, "  ");
    if (s.notCovered.length > 8) lines.push(`  and ${s.notCovered.length - 8} more in the full report`);
  }
  lines.push("");
  if (s.report) say(`Full report: ${s.report}`);
  say(s.exit);
  return lines.join("\n");
}

/** Text from a site, made safe to sit in Markdown outside a code block: it becomes one code span. */
function code(text) {
  return `\`${String(text ?? "").replace(/`/g, "'").replace(/[\r\n]+/g, " ")}\``;
}

/**
 * The same summary as Markdown, for the issue and the run's page. Only the
 * scoreboard sits in a code block, so the rest wraps to the reader's screen.
 * Every address and every sentence that carries one is a code span: an address
 * can never be read as a link, a mention or a heading.
 */
export function renderSummaryMarkdown(result) {
  const s = summarise(result);
  const out = [];
  out.push(s.head);
  out.push("");
  out.push("**Failing checks / checks run, by host and by test of the plan**");
  out.push("");
  out.push("```text");
  out.push(renderScoreboard(s.board).replace(/`/g, "'"));
  out.push("```");
  out.push("");
  out.push(BOARD_LEGEND);
  out.push("");
  out.push("**What each test does not measure yet**");
  out.push("");
  for (const t of TESTS) out.push(`- ${t.id}: ${NOT_MEASURED_YET[t.id]}`);
  out.push("");
  if (s.kinds.length) {
    out.push(`**${s.kinds.length === 1 ? "The one kind of failure" : `The ${s.kinds.length < 10 ? s.kinds.length : "ten"} worst kinds of failure`}**`);
    out.push("");
    s.kinds.forEach((kind, i) => {
      const k = kindLines(kind);
      out.push(`${i + 1}. ${k.title}`);
      out.push(`   - Example: ${code(hostAndPath(kind.example))}.${kind.fault ? ` ${kind.fault}` : ""}${kind.routes.length ? ` Most are under ${kind.routes.map((r) => `${code(r.folder)} (${r.n})`).join(", ")}.` : ""}${rulesBroken(kind)}`);
      out.push(`   - To do: ${k.todo}`);
    });
    if (s.rest.length) {
      out.push("");
      out.push(moreKinds(s.rest));
    }
  } else if (s.failing === 0) {
    out.push("No check fails.");
  } else {
    out.push("Every failing check is held back from this public report.");
  }
  if (s.heldBack) {
    out.push("");
    out.push(`${plural(s.heldBack, "finding is", "findings are")} held back from this public report. ${HELD_BACK_NOTE}`);
  }
  if (s.warnings.total) {
    out.push("");
    out.push(`**Warnings (${s.warnings.total})**`);
    out.push("");
    for (const line of s.warnings.lines) out.push(`- ${code(line.text)}`);
  }
  out.push("");
  for (const line of s.history) out.push(`- ${code(line)}`);
  out.push(`- ${s.pin}`);
  if (s.unmeasured.length) {
    out.push("");
    out.push(`**Could not measure (${s.unmeasured.length}).** These are not failures and they are not passes.`);
    out.push("");
    for (const f of s.unmeasured.slice(0, 4)) out.push(`- ${code(`${f.host ?? "across services"} ${shortAddress(f.address)}: ${f.message}`)}`);
    if (s.unmeasured.length > 4) out.push(`- and ${s.unmeasured.length - 4} more in the full report`);
  }
  if (s.notCovered.length) {
    out.push("");
    out.push("**Not covered by this run**");
    out.push("");
    for (const item of s.notCovered.slice(0, 8)) out.push(`- ${code(`${item.host}: ${item.what}`)}`);
    if (s.notCovered.length > 8) out.push(`- and ${s.notCovered.length - 8} more in the full report`);
  }
  out.push("");
  if (s.report) out.push(`Full report: ${result.public ? s.report : code(s.report)}.`);
  out.push("");
  out.push(s.exit);
  out.push("");
  return out.join("\n");
}

function mdEscape(text) {
  return String(text ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function findingLine(f) {
  const rule = f.detail?.rule ? ` Rule: \`${f.detail.rule}\`.` : "";
  const why = f.detail?.reason ? ` Why: ${f.detail.reason}` : "";
  return `- ${f.address}: ${f.message}${rule}${why}${quoted(f)}`;
}

const CELL_WORDS = { yes: "yes", no: "NO", unmeasured: "could not measure", none: "-" };

/**
 * The full report for people, as Markdown. Every failure names its check, its
 * rule and its address. A report made by hand also quotes what the page said.
 * A public copy (publicCopy) quotes nothing.
 */
export function renderMarkdown(result) {
  const out = [];
  const board = result.scoreboard;
  out.push("# LLM audit");
  out.push("");
  out.push(`${VILLAGE_LINE} On a village's address the audit counts what the platform publishes for every village: its discovery document and its documents for assistants.`);
  out.push("");
  out.push(`Run finished ${result.finishedAt}. Started ${result.startedAt}. ${plural(result.requests.total, "request", "requests")} in all.`);
  out.push("");
  out.push("This report says what our public sites give a reader that runs no JavaScript, read the way AI crawlers read them. The checks and the facts they use are in `scripts/llm-audit/`. The four tests are A to D of `docs/planning/LLM_DISCOVERABILITY_PLAN.md` (version 2), section 1.");
  if (result.public) {
    out.push("");
    out.push("This is the public copy. It names each check and each address and quotes nothing a page said. To read the words, run the audit by hand.");
  }
  out.push("");
  out.push("## Scoreboard");
  out.push("");
  out.push(BOARD_LEGEND);
  out.push("");
  out.push(`| ${BOARD_COLUMNS.map((c) => c.head).join(" | ")} |`);
  out.push(`|---|${BOARD_COLUMNS.slice(1).map(() => "---:").join("|")}|`);
  for (const r of [...board.rows, board.total]) out.push(`| ${BOARD_COLUMNS.map((c) => mdEscape(c.get(r))).join(" | ")} |`);
  out.push("");
  out.push("What each test does not measure yet:");
  out.push("");
  for (const t of TESTS) out.push(`- ${testLabel(t.id)}: ${NOT_MEASURED_YET[t.id]}`);
  out.push("");
  for (const line of historyLines(result.history)) out.push(`- ${line}`);
  if (result.history) out.push("");

  out.push("## What we run, row by row");
  out.push("");
  if (!result.offerings?.length) out.push("No row of the plan's section 5 was read in this run.");
  else {
    out.push("One row for each thing the plan's section 5 says we run. Each NO is one failing check under B.");
    out.push("");
    out.push("| what we run | official page | words in the page itself | linked from its host's llms.txt | description for machines | open to crawlers |");
    out.push("|---|---|---|---|---|---|");
    for (const row of result.offerings) {
      const c = row.cells;
      out.push(`| ${mdEscape(row.name)} | ${mdEscape(hostAndPath(row.page))} | ${CELL_WORDS[c.words]} | ${CELL_WORDS[c.linked]} | ${CELL_WORDS[c.described]} (${mdEscape(row.description)}) | ${CELL_WORDS[c.open]} |`);
    }
  }
  out.push("");

  out.push("## The worst kinds of failure");
  out.push("");
  const kinds = failureKindsRanked(result.findings);
  if (kinds.length === 0) out.push(board.failing === 0 ? "No check fails." : "Every failing check is held back from this public copy.");
  kinds.forEach((kind, i) => {
    const k = kindLines(kind);
    out.push(`${i + 1}. ${k.title} Hosts: ${kind.hosts.map((h) => `${h.host} ${h.n}`).join(", ")}.`);
    out.push(`   - Example: ${k.example}${kind.rule && kind.rules.length < 2 ? ` Rule: \`${kind.rule}\`.` : ""}`);
    out.push(`   - To do: ${k.todo}`);
  });
  if (result.heldBack?.total) {
    out.push("");
    out.push(`${plural(result.heldBack.total, "finding is", "findings are")} counted in the scoreboard's "${HELD_BACK_ROW}" row and left out of this public copy. ${HELD_BACK_NOTE}`);
  }
  out.push("");

  out.push("## What this run did not cover");
  out.push("");
  const lost = result.notCovered.filter((item) => item.kind !== "standing");
  const standing = result.notCovered.filter((item) => item.kind === "standing");
  const coverLine = (item) => {
    out.push(`- ${item.host}: ${item.what}`);
    if (item.addresses?.length) out.push(`  - ${item.addresses.slice(0, 40).join(", ")}${item.addresses.length > 40 ? `, and ${item.addresses.length - 40} more (all in audit.json)` : ""}`);
  };
  out.push("Lost in this run:");
  out.push("");
  if (lost.length === 0) out.push("- Nothing. Every address on the list was asked for.");
  for (const item of lost) coverLine(item);
  out.push("");
  out.push("Left out by the way the audit is set up:");
  out.push("");
  if (standing.length === 0) out.push("- Nothing.");
  for (const item of standing) coverLine(item);
  out.push("");
  out.push("The audit sends plain requests. It does not see what a browser draws after scripts run, what a crawler's own addresses receive through a CDN, or anything behind sign-in. It does not yet build generated files again to compare them with what is served.");
  out.push("");

  const unmeasured = result.findings.filter((f) => f.level === "unmeasured");
  out.push("## Could not measure");
  out.push("");
  if (unmeasured.length === 0) out.push("Nothing. Every request got a real answer.");
  else {
    out.push("These got a bot challenge, a rate limit or no usable answer. They are not failures and they are not passes.");
    out.push("");
    for (const f of unmeasured) out.push(`- ${f.host ?? "across services"}, ${CHECKS[f.check].title}: ${f.address}: ${f.message}`);
  }
  out.push("");

  out.push("## Live state the rules depend on");
  out.push("");
  const states = Object.entries(result.states ?? {});
  if (states.length === 0) out.push("No rule in this run depends on live state.");
  for (const [name, state] of states) out.push(`- ${stateLine(name, state)}`);
  out.push("");

  out.push("## Village OS versions");
  out.push("");
  const v = result.versions ?? {};
  out.push(`- ${pinLine(v)}`);
  if (v.pinnedRepository) out.push(`- The pin names the repository as ${v.pinnedRepository}.`);
  for (const village of v.villages ?? []) out.push(`- ${village.host} reports: ${village.version ?? "could not be read"}`);
  out.push("");

  for (const host of result.hosts) {
    const mine = result.findings.filter((f) => f.host === host.row);
    out.push(`## ${host.row}`);
    out.push("");
    out.push(`${host.label}. ${plural(host.requests, "request", "requests")}.`);
    if (host.description) out.push(`The facts file describes it as: "${host.description}"`);
    if (host.kind === "village") out.push(`${VILLAGE_LINE} They are listed under "Reported, not counted".`);
    out.push("");
    if (host.unreachable) {
      out.push(`The host could not be measured: ${host.unreachable}`);
      out.push("");
    }
    if (host.files?.length) {
      out.push("| file | state | note |");
      out.push("|---|---|---|");
      for (const file of host.files) {
        out.push(`| ${mdEscape(file.path)} | ${mdEscape(file.state)}${file.expected ? "" : " (not expected)"} | ${mdEscape(file.note ?? "")} |`);
      }
      out.push("");
    }
    if (host.sitemap) {
      out.push(`Sitemap: ${plural(host.sitemap.total, "address", "addresses")}, ${host.sitemap.onHost} on this host, ${host.sitemap.dated} with a date, ${plural(host.sitemap.days, "different day", "different days")}.`);
    }
    if (host.pageCounts) {
      const c = host.pageCounts;
      out.push(`Addresses fetched: ${c.fetched}. Pages with their words in the page itself: ${c.inPage}. With words only in noscript or hidden elements: ${c.hiddenWords}. With no words: ${c.blank}. Private screens that ask not to be indexed: ${c.private}. Public pages that ask not to be indexed: ${c.publicNoIndex}. Redirecting: ${c.redirected}. No answer: ${c.failed}.`);
    }
    if (host.probes) {
      out.push(`Made-up addresses asked: ${host.probes.asked}. Answered as if they exist: ${host.probes.found}.`);
    }
    for (const note of host.notes ?? []) out.push(`Note: ${note}`);
    out.push("");

    const sections = [
      ["fail", "### Failing checks"],
      ["warn", "### Warnings"],
      ["note", "### Reported, not counted"],
    ];
    for (const [level, heading] of sections) {
      const groups = groupFindings(mine, level);
      if (level === "note" && groups.length === 0) continue;
      out.push(heading);
      out.push("");
      if (groups.length === 0) out.push("None.");
      for (const g of groups) {
        out.push(`**${g.title}** (${testLabel(g.test)}, check \`${g.check}\`, ${plural(g.items.length, "finding", "findings")})`);
        out.push("");
        for (const f of g.items) out.push(findingLine(f));
        out.push("");
      }
      out.push("");
    }

    if (host.matrix) {
      out.push("### The same page as each crawler");
      out.push("");
      if (host.matrix.skipped) out.push(host.matrix.skipped);
      else {
        out.push(`${host.matrix.crawlers} crawler user agents fetched ${plural(host.matrix.addresses.length, "address", "addresses")}. Same means the same status and the same page once scripts and per-request codes are removed.`);
        out.push("");
        out.push("| address | same | different | could not measure |");
        out.push("|---|---:|---:|---:|");
        for (const a of host.matrix.addresses) out.push(`| ${mdEscape(a.url)} | ${a.same} | ${a.different} | ${a.unmeasured} |`);
      }
      out.push("");
    }

    if (host.kind === "files" && host.pages?.length) {
      out.push("### Every file read");
      out.push("");
      out.push("| file | status |");
      out.push("|---|---|");
      for (const p of host.pages) out.push(`| ${mdEscape(p.url)} | ${mdEscape(p.error ?? String(p.status))} |`);
      out.push("");
    } else if (host.pages?.length) {
      out.push("### Every address fetched");
      out.push("");
      out.push("Words are counted where they sit. The first number is the page's own words, the ones Test A counts. Then the words in the menu, the footer and dialogs, which every page shares, then inside noscript, then inside hidden elements. The last column of numbers gives all body text, and the text left once script, style, template and noscript are taken out.");
      out.push("");
      out.push("| address | status | words: own / shared / noscript / hidden | all / outside noscript | title | structured data | listed in |");
      out.push("|---|---:|---|---|---|---|---|");
      for (const p of host.pages) {
        const w = p.words;
        const where = w ? `${w.own} / ${w.shared} / ${w.insideNoscript} / ${w.insideHidden}` : "";
        const all = w ? `${w.all} / ${w.outsideNoscript}` : "";
        const status = p.redirectedTo ? `${p.status} to ${p.redirectedTo}` : p.error ? p.error : String(p.status);
        let title = "";
        if (p.noIndex) title = p.mayBePrivate ? "(a private screen, asks not to be indexed)" : "(asks not to be indexed)";
        else if (result.public) title = p.titleIs ?? "";
        else title = p.title ?? (p.titleIs === "none" ? "(none)" : "");
        out.push(`| ${mdEscape(shortAddress(p.url))} | ${mdEscape(status)} | ${where} | ${all} | ${mdEscape(clip(title, 70))} | ${mdEscape((p.jsonLdTypes ?? []).join(", "))} | ${mdEscape((p.sources ?? []).join(", "))} |`);
      }
      out.push("");
    }
  }

  const across = result.findings.filter((f) => !f.host);
  if (across.length) {
    out.push("## Across services");
    out.push("");
    for (const f of across) out.push(`${findingLine(f)} (${f.level}, check \`${f.check}\`)`);
    out.push("");
  }

  out.push("## Run it again");
  out.push("");
  out.push("```bash");
  out.push("node scripts/llm-audit/audit.mjs --out llm-audit-out");
  out.push("```");
  out.push("");
  return out.join("\n");
}
