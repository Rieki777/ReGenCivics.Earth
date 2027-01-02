/**
 * What a plain fetch of the home page and of /fund carries, over HTTP.
 *
 * The server draws both pages for a visitor without a session
 * (server/_core/hub-first-paint.tsx).
 *
 * /fund is drawn whole, so it has no words of its own in crawler-content.ts:
 * each sentence of COOP reaches a program once, and so do the door for land,
 * skills and time and the link to the disclaimers. They stand on the page or
 * nowhere.
 *
 * The home page is drawn in part. What opens on a tap and the footer are not
 * in the drawing, so a summary stands beside it, and it says only what is true
 * today.
 *
 * This file brings its own small shell, so it runs where no build exists.
 */
import fs from "node:fs";
import { get as httpGet, type Server } from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { COHORT_SIZE } from "@shared/applicationWindow";
import { CROWDPOOLING_WORDING } from "@shared/crowdpoolCopy";
import { COOP } from "@shared/fund";
import { NEEDS_SECTION, SITE_TAGLINE } from "@shared/siteCopy";
// @ts-expect-error plain .mjs module, typed loosely on purpose
import { findG5, findRetired } from "../scripts/check-fund-claims.mjs";
import { PAGE_WORDS } from "./_core/page-quotes";
import { serveStatic } from "./_core/vite";

const SHELL = `<!doctype html>
<html lang="en">
  <head>
    <title>Fixture shell</title>
    <meta name="description" content="Fixture shell." />
    <link rel="canonical" href="https://regencivics.earth/" />
  </head>
  <body><div id="root"></div></body>
</html>`;

let server: Server;
let port = 0;
let buildDir = "";

function get(pathname: string): Promise<{ status: number; body: string }> {
  return new Promise((done, fail) => {
    httpGet({ host: "127.0.0.1", port, path: pathname, agent: false }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (body += chunk));
      res.on("end", () => done({ status: res.statusCode ?? 0, body }));
    }).on("error", fail);
  });
}

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, "..", rel), "utf8");

const decode = (s: string) =>
  s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** What stands in <body>, without scripts and styles. */
const bodyOf = (html: string) =>
  (html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "").replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ");
/** Its words. A tag inside a sentence leaves no gap before a full stop or a comma. */
const textOf = (html: string) => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").replace(/ ([.,:;])/g, "$1");
const linksOf = (html: string) =>
  Array.from(html.matchAll(/<a\b[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g), (m) => ({ href: decode(m[1]), label: textOf(m[2]).trim() }));
const times = (text: string, part: string) => text.split(part).length - 1;

let fundHtml = "";
let fund = "";
let homeHtml = "";
/** The summary beside the drawn home page: the copy an HTML-fetching program reads. */
let summaryHtml = "";
let summary = "";

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "");
  buildDir = fs.mkdtempSync(path.join(os.tmpdir(), "home-and-fund-words-"));
  fs.writeFileSync(path.join(buildDir, "index.html"), SHELL);
  const app = express();
  serveStatic(app, buildDir);
  await new Promise<void>((done) => {
    server = app.listen(0, "127.0.0.1", () => done());
  });
  const addr = server.address();
  port = typeof addr === "object" && addr ? addr.port : 0;
  const [a, b] = [await get("/fund"), await get("/")];
  expect([a.status, b.status]).toEqual([200, 200]);
  fundHtml = a.body;
  fund = textOf(bodyOf(fundHtml));
  homeHtml = b.body;
  summaryHtml = homeHtml.match(/<div id="__crawler_content__"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
  summary = textOf(summaryHtml);
}, 120_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  if (server) await new Promise<void>((done) => server.close(() => done()));
  if (buildDir) fs.rmSync(buildDir, { recursive: true, force: true });
});

describe("a plain fetch of /fund", () => {
  const SENTENCES: [string, string][] = [
    ["statement", COOP.statement],
    ["designPrinciplesNote", COOP.designPrinciplesNote],
    ...COOP.designPrinciples.map((p): [string, string] => [p.title, p.body]),
    ["whereItStands", COOP.whereItStands],
    ["entities", COOP.entities],
    ["loiPromise", COOP.loiPromise],
    ["interestPromise", COOP.interestPromise],
    ["notAnOffer", COOP.notAnOffer],
  ];

  it.each(SENTENCES)("carries %s once", (_name, sentence) => {
    expect(times(fund, sentence)).toBe(1);
  });

  it("is the page itself, with no second copy beside it", () => {
    expect(fundHtml).toContain('id="hub-first-paint"');
    expect(fundHtml).not.toContain("__crawler_content__");
    expect(bodyOf(fundHtml)).not.toContain("<noscript");
    expect(fundHtml.match(/<h1\b/g)).toHaveLength(1);
  });

  it("has the second door: who it is for and its name as /loi gives them, with what it means right under it", () => {
    const doors = linksOf(bodyOf(fundHtml)).filter((link) => link.href === "/loi?path=interest");
    expect(doors).toEqual([{ href: "/loi?path=interest", label: "Tell us you're interested" }]);
    const loi = read("client/src/pages/LOI.tsx");
    expect(loi).toMatch(/id="interest-heading"[^>]*>\s*Tell us you're interested\s*</);
    expect(loi).toMatch(/value: "interest",\s*title: "Bring land, skills or time",/);
    expect(fund).toContain(`Bring land, skills or time Tell us you're interested ${COOP.interestPromise}`);
  });

  it("links the letter, the full picture, the nine forms and the disclaimers", () => {
    const hrefs = linksOf(bodyOf(fundHtml)).map((link) => link.href);
    for (const href of ["/loi", "/opportunity", "/learn/nine-forms-of-capital"]) expect(hrefs, href).toContain(href);
    expect(hrefs.filter((href) => href === "/disclaimers")).toHaveLength(1);
  });

  it("names no token", () => {
    expect(fund).not.toMatch(/\$RCivics|RCVoice|RGVoice|\$ReGen\b|\btokens?\b/i);
  });
});

describe("the summary beside the home page", () => {
  it("says it is a summary, and who it is for", () => {
    expect(homeHtml).toContain('id="hub-first-paint"');
    expect(summary).toContain("This is a summary of the home page, for readers without JavaScript.");
  });

  it("carries the site's own sentences whole", () => {
    for (const sentence of [SITE_TAGLINE, NEEDS_SECTION.body, COOP.statement, COOP.loiPromise, COOP.notAnOffer, CROWDPOOLING_WORDING]) {
      expect(times(summary, sentence), sentence.slice(0, 50)).toBe(1);
    }
    expect(summary).toContain(`A cohort of ${COHORT_SIZE} ${PAGE_WORDS["/"].season.text}`);
  });

  it("links every page that only it links", () => {
    const hrefs = linksOf(summaryHtml).map((link) => link.href);
    for (const href of ["/apply", "/crowd-pooling", "/ally", "/quest", "/loi", "/fund", "/game", "/community", "/glossary"]) {
      expect(hrefs, href).toContain(href);
    }
  });

  it("gives no year, and says where ReGen Civics comes from in one sentence that stops there", () => {
    expect(summaryHtml).toContain("<p>ReGen Civics grew out of the SEEDS regenerative economy movement.</p>");
    expect(summary).not.toMatch(/\b(?:19|20)\d\d\b|\bfounded\b/i);
  });

  it("says nothing runs that is on pause or not open yet", () => {
    for (const old of [/we run a/i, /13-week incubator/i, /coordinate crowdpooling/i, /back land projects through/i, /restoration projects/i, /sessions?\b/i, /verified work/i]) {
      expect(summary, String(old)).not.toMatch(old);
    }
    // The only word on campaigns is the binding wording, which says they are examples.
    expect(summary.replace(CROWDPOOLING_WORDING, "")).not.toMatch(/campaign/i);
  });

  it("keeps to the fund claims rules and the writing rules", () => {
    expect(findRetired("/.html", summaryHtml)).toEqual([]);
    expect(findG5("/.html", summaryHtml)).toEqual([]);
    expect(summary).not.toMatch(/[\u2013\u2014]/);
  });
});

describe("no founding year where a program reads about ReGen Civics", () => {
  // The Church (core-crawler.ts) is another organisation and states its own.
  const FILES = [
    "client/index.html",
    "client/src/components/StructuredData.tsx",
    "client/src/components/JsonLD.tsx",
    "client/src/components/SEO.tsx",
    "client/src/data/blogPosts.ts",
    "client/src/data/pageCopy.ts",
    "server/_core/crawler-content.ts",
    "server/_core/crawler-season.ts",
    "server/_core/oauth.ts",
    "server/_core/page-quotes.ts",
    "server/_core/vite.ts",
    "server/lib/llmsHub.ts",
    "shared/entities.ts",
    "shared/machinePages.ts",
    "shared/siteContext.ts",
    ...fs.readdirSync(path.resolve(__dirname, "../shared/learn")).map((name) => `shared/learn/${name}`),
  ];
  const YEAR = /\b(?:founded|formed|established|started|launched|born|began|created)\s+(?:in\s+)?(?:early\s+|late\s+)?20(?:1\d|2[0-5])\b|\bsince\s+20(?:1\d|2[0-5])\b|foundingDate/i;

  it("the pattern catches the sentence that was there", () => {
    expect("Founded in 2023, ReGen Civics grew out of the SEEDS regenerative economy movement.").toMatch(YEAR);
    expect("ReGen Civics was formed in 2022.").toMatch(YEAR);
    expect("Founded 2023").toMatch(YEAR);
    expect('foundingDate: "2023",').toMatch(YEAR);
  });

  it.each(FILES)("%s", (file) => {
    // A line of comment is for us, not for a program that reads the site.
    const said = read(file).split("\n").filter((line) => !/^\s*(?:\/\/|\*|\/\*)/.test(line) && YEAR.test(line)).map((line) => line.trim().slice(0, 200));
    expect(said).toEqual([]);
  });
});
