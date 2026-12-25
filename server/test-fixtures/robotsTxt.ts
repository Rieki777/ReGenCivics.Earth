/**
 * A small reader for robots.txt that follows RFC 9309, for tests.
 *
 * A test that looks for a sentence in client/public/robots.txt proves the
 * sentence is there. It says nothing about which crawler the rules under it
 * reach. So the tests ask this reader the question a crawler asks: may this
 * agent fetch this path?
 *
 * The rules it follows (RFC 9309, sections 2.2.1 to 2.2.3):
 *   - A group starts at a User-agent line and takes every Allow and Disallow
 *     line up to the next group. User-agent lines in a row share one group.
 *     Blank lines, comments and other records do not end a group.
 *   - A crawler takes the groups that name its product token, compared without
 *     regard to case, and joins their rules. Only a crawler that no group
 *     names takes the "*" groups.
 *   - Among the rules that match a path, the longest pattern wins and Allow
 *     wins a tie. No match means allowed. /robots.txt is always allowed.
 *   - A pattern matches from the start of the path. "*" stands for any run of
 *     characters, and a "$" at the end ties the pattern to the end of the path.
 *
 * Paths are compared as written, with no percent-decoding.
 * server/robots.test.ts holds the real file to plain ASCII patterns, where
 * that makes no difference.
 */

export type RobotsRule = {
  allow: boolean;
  pattern: string;
  /** The line in the file, counted from 1. */
  line: number;
};

export type RobotsGroup = {
  /** The product tokens the group names, in lower case and file order. "*" is every crawler. */
  agents: string[];
  rules: RobotsRule[];
  /** The group's first User-agent line and its last line, counted from 1. */
  firstLine: number;
  lastLine: number;
};

export type RobotsRecord = { key: string; value: string; line: number };

export type RobotsFile = {
  groups: RobotsGroup[];
  sitemaps: string[];
  /** Allow and Disallow lines ahead of any User-agent line. They reach no crawler. */
  strayRules: RobotsRule[];
  /** Records this reader does not act on, such as Crawl-delay. */
  otherRecords: RobotsRecord[];
  /** The file's lines as written, for checks on its layout. */
  lines: string[];
};

/** A line with its comment and outer spaces taken off. */
function withoutComment(raw: string): string {
  const hash = raw.indexOf("#");
  return (hash === -1 ? raw : raw.slice(0, hash)).trim();
}

export function parseRobotsTxt(text: string): RobotsFile {
  // A byte order mark ahead of the first line is not part of it.
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = body.split(/\r\n|\r|\n/);
  const file: RobotsFile = { groups: [], sitemaps: [], strayRules: [], otherRecords: [], lines };

  let current: RobotsGroup | null = null;
  for (let index = 0; index < lines.length; index++) {
    const line = index + 1;
    const record = withoutComment(lines[index]);
    const colon = record.indexOf(":");
    if (record === "" || colon === -1) continue;
    const key = record.slice(0, colon).trim().toLowerCase();
    const value = record.slice(colon + 1).trim();

    if (key === "user-agent") {
      // A User-agent line opens a new group once the group before it has a
      // rule. Until then it adds one more name to the same group.
      if (current === null || current.rules.length > 0) {
        current = { agents: [], rules: [], firstLine: line, lastLine: line };
        file.groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      current.lastLine = line;
    } else if (key === "allow" || key === "disallow") {
      const rule: RobotsRule = { allow: key === "allow", pattern: value, line };
      if (current === null) {
        file.strayRules.push(rule);
      } else {
        current.rules.push(rule);
        current.lastLine = line;
      }
    } else if (key === "sitemap") {
      file.sitemaps.push(value);
    } else {
      file.otherRecords.push({ key, value, line });
    }
  }
  return file;
}

/**
 * The rules a crawler follows: those of every group that names it, or of the
 * "*" groups when none does. Null when the file has neither.
 */
export function rulesFor(file: RobotsFile, agent: string): RobotsRule[] | null {
  const token = agent.toLowerCase();
  const named = file.groups.filter((group) => group.agents.includes(token));
  const chosen = named.length > 0 ? named : file.groups.filter((group) => group.agents.includes("*"));
  if (chosen.length === 0) return null;
  return chosen.flatMap((group) => group.rules);
}

function escapeForRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Does a rule's pattern match this path? An empty pattern matches nothing. */
export function patternMatches(pattern: string, path: string): boolean {
  if (pattern === "") return false;
  const tiedToEnd = pattern.endsWith("$");
  const body = tiedToEnd ? pattern.slice(0, -1) : pattern;
  const source = body.split("*").map(escapeForRegExp).join(".*");
  return new RegExp("^" + source + (tiedToEnd ? "$" : "")).test(path);
}

/** The rule that decides a path: the longest pattern that matches, Allow on a tie. Null when none matches. */
export function decidingRule(rules: readonly RobotsRule[], path: string): RobotsRule | null {
  let best: RobotsRule | null = null;
  for (const rule of rules) {
    if (!patternMatches(rule.pattern, path)) continue;
    if (
      best === null ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow && !best.allow)
    ) {
      best = rule;
    }
  }
  return best;
}

/** May this crawler fetch this path? */
export function isAllowed(file: RobotsFile, agent: string, path: string): boolean {
  if (path === "/robots.txt") return true;
  const rules = rulesFor(file, agent);
  if (rules === null) return true;
  const rule = decidingRule(rules, path);
  return rule === null ? true : rule.allow;
}

export type UsagePreference = "allowed" | "disallowed" | "none";

/**
 * What the file says about one use of its pages, such as AI training, under a
 * policy token (IETF draft-kelley-aipref-training-preference-signal). The
 * token is looked up the way a product token is, with one difference: the "*"
 * groups never answer for it. When no group names the token the site has said
 * nothing, and the answer is "none".
 */
export function usagePreference(file: RobotsFile, policyToken: string, path: string): UsagePreference {
  const token = policyToken.toLowerCase();
  const named = file.groups.filter((group) => group.agents.includes(token));
  if (named.length === 0) return "none";
  const rule = decidingRule(named.flatMap((group) => group.rules), path);
  return rule === null || rule.allow ? "allowed" : "disallowed";
}

/**
 * Groups whose lines do not sit in one unbroken run: a blank line or a comment
 * stands between the first User-agent line and the last rule.
 *
 * Crawlers do not mind. People do. A block set apart under its own heading
 * reads as a new group, while every rule in it still belongs to the group
 * above, and reaches only the crawlers that group names.
 */
export function groupsWithGaps(file: RobotsFile): RobotsGroup[] {
  return file.groups.filter((group) => {
    for (let line = group.firstLine; line <= group.lastLine; line++) {
      if (withoutComment(file.lines[line - 1]) === "") return true;
    }
    return false;
  });
}
