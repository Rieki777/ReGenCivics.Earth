/**
 * The structured data in every page's code (client/index.html), held to the
 * modules that own its facts.
 *
 * The file is static and cannot import anything, so this test reads it the way
 * a crawler does, block by block, and compares: who ReGen Civics is with
 * shared/entities.ts, every sentence on the cooperative and on the three bodies
 * with shared/fund.ts, and every community link with shared/communityLinks.ts.
 *
 * One organisation and one website, each under its own address. Another entry
 * in the file names them by address, so no reader of it has to guess whether two
 * entries are the same thing. The daily audit looks for the same two addresses
 * (scripts/llm-audit/facts.json).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as communityLinks from "../shared/communityLinks";
import { CROWDPOOLING_WORDING } from "../shared/crowdpoolCopy";
import { ORG, ORG_ACCOUNTS, ORG_ID, ORG_MARKUP_NAMES, ORG_REF, WEBSITE_ID, WEBSITE_REF } from "../shared/entities";
import { COOP } from "../shared/fund";
import { SITE_DESCRIPTION } from "../shared/siteCopy";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const html = read("client/index.html");

type Node = Record<string, unknown>;

/** The text of every block, by the exact tag United Planet's shell looks for (HUB_ONLY in server/_core/up-crawler.ts). */
const blocks = Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g), (m) => m[1]);

/** Every object in a value, at any depth. */
function nodesIn(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodesIn);
  if (!value || typeof value !== "object") return [];
  return [value as Node, ...Object.values(value).flatMap(nodesIn)];
}

/** A block that does not parse holds nothing here, and the first case below names it. */
function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const nodes = blocks.flatMap((text) => nodesIn(parsed(text)));
const ofType = (type: string) => nodes.filter((n) => ([] as unknown[]).concat(n["@type"]).includes(type));
const [organization] = ofType("Organization");
const [website] = ofType("WebSite");

/** The answers and descriptions: the sentences a reader quotes. */
const sentences = nodes.flatMap((n) => [n.text, n.description]).filter((t): t is string => typeof t === "string");
const answerTo = (question: string) =>
  (ofType("Question").find((q) => q.name === question)?.acceptedAnswer as { text: string } | undefined)?.text;

describe("the blocks", () => {
  it("each one parses, and none is written with another tag", () => {
    expect(blocks).toHaveLength(2);
    for (const text of blocks) expect(() => JSON.parse(text)).not.toThrow();
    expect(html.match(/ld\+json/g)).toHaveLength(blocks.length);
  });

  it("every address an entry points at is described here", () => {
    const described = new Set(nodes.filter((n) => n["@type"]).map((n) => n["@id"]).filter(Boolean));
    const pointers = nodes.filter((n) => n["@id"] && !n["@type"]);
    expect(pointers.length).toBeGreaterThanOrEqual(3);
    for (const pointer of pointers) expect(described).toContain(pointer["@id"]);
  });
});

describe("one organisation and one website", () => {
  it("each is described once, under its own address", () => {
    expect(ofType("Organization").map((n) => n["@id"])).toEqual([ORG_ID]);
    expect(ofType("WebSite").map((n) => n["@id"])).toEqual([WEBSITE_ID]);
    expect(ORG_ID).toBe("https://regencivics.earth/#organization");
    expect(WEBSITE_ID).toBe("https://regencivics.earth/#website");
  });

  it("they point at each other, and the incubator points at the organisation", () => {
    expect(organization.subjectOf).toEqual(WEBSITE_REF);
    expect(website.publisher).toEqual(ORG_REF);
    expect(ofType("Course").map((n) => n.provider)).toEqual([ORG_REF]);
  });

  it("the daily audit looks for the same two addresses", () => {
    const audit = nodesIn(JSON.parse(read("scripts/llm-audit/facts.json")));
    const address = (id: string) => audit.find((n) => n.id === id)?.jsonLdId;
    expect(address("hub-organization-id")).toBe(ORG_ID);
    expect(address("hub-website-id")).toBe(WEBSITE_ID);
  });

  it("both carry the names and the home shared/entities.ts gives, and the organisation the site's own sentence", () => {
    expect(organization).toMatchObject({ ...ORG_MARKUP_NAMES, url: ORG.home });
    expect(website).toMatchObject({ name: ORG.name, url: ORG.home });
    expect(organization.description).toBe(SITE_DESCRIPTION);
  });

  it("gives no year, legal name, person or parent: shared/entities.ts has none to give", () => {
    const keys = nodes.flatMap((n) => Object.keys(n));
    for (const key of ["foundingDate", "legalName", "founder", "parentOrganization", "employee"]) {
      expect(keys, key).not.toContain(key);
    }
    expect(ofType("Person")).toEqual([]);
  });
});

describe("community links", () => {
  const held = (Object.values(communityLinks) as unknown[]).filter((v): v is string => typeof v === "string");
  const COMMUNITY_HOST = /^https?:\/\/(?:[a-z0-9-]+\.)*(?:discord\.gg|discord\.com|t\.me|hylo\.com|enterholos\.com|youtube\.com|whatsapp\.com)\//;

  it("the organisation's accounts are the ones shared/entities.ts lists, each a place a machine-read file may name", () => {
    expect(organization.sameAs).toEqual(ORG_ACCOUNTS);
    for (const url of ORG_ACCOUNTS) expect(communityLinks.COMMUNITY_PLACES).toContain(url);
  });

  it("every community link anywhere in the page code is one shared/communityLinks.ts holds", () => {
    const urls = (html.match(/https?:\/\/[^\s"'<>)]+/g) ?? []).filter((url) => COMMUNITY_HOST.test(url));
    expect(urls.length).toBeGreaterThanOrEqual(4);
    expect(urls.filter((url) => !held.includes(url))).toEqual([]);
  });
});

describe("the sentences another module owns", () => {
  it("the answers quote shared/fund.ts word for word", () => {
    expect(answerTo("What is ReGen Civics?")).toContain(COOP.entities);
    const cooperative = answerTo(`What is the ${COOP.name}?`);
    expect(cooperative).toContain(COOP.statement);
    expect(cooperative).toContain(COOP.loiPromise);
    const tokens = answerTo("What are ReGen Civics tokens?");
    for (const line of [COOP.tokensNote, COOP.coopTokens.rcivics, COOP.coopTokens.rcvoice]) expect(tokens).toContain(line);
    expect(sentences).toContain(COOP.statementShort);
  });

  it("nothing else is said about the cooperative, the church or who operates what", () => {
    const owned = [COOP.entities, COOP.statement, COOP.statementShort, COOP.loiPromise, COOP.tokensNote, COOP.coopTokens.rcivics, COOP.coopTokens.rcvoice];
    const rest = sentences.map((text) => owned.reduce((left, line) => left.replace(line, ""), text));
    expect(rest.filter((text) => /\bcooperative\b|\btreasury\b|\bchurch\b|\bCORE\b|\boperat(?:es|ing|or)\b|\bentity\b/i.test(text))).toEqual([]);
  });

  it("crowdpooling is described in its binding wording", () => {
    const about = sentences.filter((text) => /Crowdpooling coordinates/.test(text));
    expect(about).toHaveLength(2);
    for (const text of about) expect(text).toContain(CROWDPOOLING_WORDING);
  });
});
