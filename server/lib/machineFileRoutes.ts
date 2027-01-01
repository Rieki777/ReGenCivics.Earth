/**
 * The files a machine reads, answered by host.
 *
 * Which host is asked decides which file answers:
 * - United Planet's host (a host name that starts "up."): United Planet's own
 *   llms.txt, robots.txt and sitemap.xml (server/lib/upMachineFiles.ts). The
 *   blog feed and /llms-full.txt are no files of United Planet's, and answer
 *   404 there.
 * - The church's host (a host name that starts "core."): the hub's llms.txt
 *   without the link to a person's own site, and the church's own robots.txt
 *   and sitemap.xml (server/lib/coreMachineFiles.ts). The church has no blog,
 *   so the feed's address leads to the hub's feed, as /blog there leads to
 *   the hub's blog.
 * - Every other host: the hub's llms.txt (server/lib/llmsHub.ts). robots.txt,
 *   the sitemap and the blog feed pass on to the handlers registered after
 *   this one.
 * On the last two, /llms-full.txt answers a redirect to /llms.txt.
 *
 * The host is read from the Host header with the two helpers the page shell
 * uses (server/_core/vite.ts), so a page and the file it points at agree. The
 * header chooses among fixed answers and is never printed: every
 * address in a file comes from a constant.
 *
 * Every llms.txt answers 200. A part of the live state that was not read
 * gives a shorter true file. A render that throws falls back step by step,
 * and the last step is a text built from constants when the server started.
 *
 * How long an answer is kept:
 * - The hub's llms.txt is written from live state on each request, from
 *   readings the server keeps for a few minutes at the most
 *   (server/lib/liveFacts.ts). A reader may keep the answer four minutes, or
 *   half a minute when a part was not read or a render fell back. A cache in
 *   front of the site is asked to store no copy: the answer comes from memory,
 *   and a stored copy would only be older.
 * - United Planet's three files change at a deploy, or when an editor changes
 *   a page's words, and may be kept five minutes. The church's two change at a
 *   deploy, and may be kept as long.
 */
import type { Express, Response } from "express";
import { SITE_ORIGIN } from "@shared/siteContext";
import { isUpHostname } from "@shared/upRoutes";
import { NO_UP_WORDS, type UpWords } from "@shared/upWords";
import { isCoreHost } from "../_core/core-crawler";
import { logger } from "../_core/logger";
import { CORE_ROBOTS, CORE_SITEMAP } from "./coreMachineFiles";
import { isFullyKnown, readLiveFacts, unknownFacts, type LiveFacts } from "./liveFacts";
import { HUB_LLMS_LAST_RESORT, renderHubLlms } from "./llmsHub";
import { UP_LLMS_LAST_RESORT, UP_SITEMAP_LAST_RESORT, renderUpLlms, renderUpRobots, renderUpSitemap } from "./upMachineFiles";

export type HostKind = "hub" | "up" | "core";

/** Which of the three sites a Host header names. Anything that is neither United Planet's nor the church's is the hub. */
export function hostKindOf(hostHeader: string | null | undefined): HostKind {
  if (isUpHostname(hostHeader)) return "up";
  if (isCoreHost(hostHeader)) return "core";
  return "hub";
}

/** The hub's llms.txt, with every part of the live state read. */
export const HUB_LLMS_CACHE = "public, max-age=240, must-revalidate";
/** The hub's llms.txt with a part not read, or from a render that fell back. */
export const SHORT_HOLD_CACHE = "public, max-age=30, must-revalidate";
/** United Planet's llms.txt, robots.txt and sitemap.xml. */
export const UP_FILES_CACHE = "public, max-age=300, must-revalidate";
/** The church's robots.txt and sitemap.xml. */
export const CORE_FILES_CACHE = UP_FILES_CACHE;
/** Sent as CDN-Cache-Control with every hub llms.txt: a cache in front of the site stores no copy. */
export const EDGE_HOLD = "no-store";
/** The two redirects, and the two addresses that are no files of United Planet's. */
const MOVED_OR_ABSENT_CACHE = "public, max-age=300";

const LLMS_PATH = "/llms.txt";
const PLAIN_TEXT = "text/plain; charset=utf-8";
const XML = "application/xml; charset=utf-8";

export type MachineFileDeps = {
  /** The live state behind the hub's file. The server's own reader keeps its answers, and never rejects. */
  readFacts?: () => Promise<LiveFacts>;
  /** The clock. The hub's file prints its UTC day. */
  now?: () => Date;
  /** The words United Planet's editors changed, as its pages read them. Null before they were first read. */
  readUpWords?: () => Promise<UpWords | null>;
};

const log = logger("machine-files");
const LOG_EVERY_MS = 60_000;
let lastLogged = Number.NEGATIVE_INFINITY;

/** One line when a render throws, at most once a minute. The answer never depends on it. */
function noteFallBack(err: unknown): void {
  const at = Date.now();
  if (at - lastLogged < LOG_EVERY_MS) return;
  lastLogged = at;
  try {
    log.error("a render threw, and the next step answered", err);
  } catch {
    // A log that cannot be written changes nothing about the answer.
  }
}

/**
 * The text of the first render that works, and which one it was. Each render
 * has its own try: the router does not catch a handler that throws inside a
 * promise, so nothing here may throw. `builtAtStart` is the text to send when
 * every render has thrown, and its step is one past the last render.
 */
export function firstThatRenders(renders: ReadonlyArray<() => string>, builtAtStart: string): { text: string; step: number } {
  for (let step = 0; step < renders.length; step += 1) {
    try {
      const text = renders[step]();
      if (typeof text === "string" && text) return { text, step };
    } catch (err) {
      noteFallBack(err);
    }
  }
  return { text: builtAtStart, step: renders.length };
}

type HubAnswer = { text: string; cache: string };

/**
 * The hub's file, for the facts as read, then without the numbers, then with
 * nothing read, then the text built at the start. The long hold is for the
 * first of these with every part read, and the short one for any other.
 */
async function hubLlms(readFacts: () => Promise<LiveFacts>, now: () => Date, namesPeople: boolean): Promise<HubAnswer> {
  let facts: LiveFacts;
  try {
    facts = await readFacts();
  } catch {
    facts = unknownFacts();
  }
  const opts = { namesPeople };
  const { text, step } = firstThatRenders(
    [
      () => renderHubLlms(facts, now(), opts),
      // The numbers are the one part somebody types. Without them the rest still stands.
      () => renderHubLlms({ ...facts, numbers: [] }, now(), opts),
      () => renderHubLlms(unknownFacts(), now(), opts),
    ],
    HUB_LLMS_LAST_RESORT,
  );
  return { text, cache: step === 0 && isFullyKnown(facts) ? HUB_LLMS_CACHE : SHORT_HOLD_CACHE };
}

/** United Planet's file in the words its pages show, then in the words in the code, then the text built at the start. */
async function upLlms(readUpWords: () => Promise<UpWords | null>): Promise<string> {
  let words: UpWords = NO_UP_WORDS;
  try {
    words = (await readUpWords()) ?? NO_UP_WORDS;
  } catch {
    // The words in the code.
  }
  return firstThatRenders([() => renderUpLlms(words), () => renderUpLlms()], UP_LLMS_LAST_RESORT).text;
}

/** A whole file. Express adds a strong ETag from the text and answers 304 to a reader that still holds it. */
function sendFile(res: Response, type: string, cache: string, text: string, edgeHold?: string): void {
  res.status(200);
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", cache);
  if (edgeHold) res.setHeader("CDN-Cache-Control", edgeHold);
  res.send(text);
}

function sendMoved(res: Response, to: string): void {
  res.status(301);
  res.setHeader("Location", to);
  res.setHeader("Content-Type", PLAIN_TEXT);
  res.setHeader("Cache-Control", MOVED_OR_ABSENT_CACHE);
  res.send(`Moved to ${to}`);
}

function sendAbsent(res: Response): void {
  res.status(404);
  res.setHeader("Content-Type", PLAIN_TEXT);
  res.setHeader("Cache-Control", MOVED_OR_ABSENT_CACHE);
  res.send("Not found");
}

/**
 * Registers the five addresses. It goes ahead of the handlers for the hub's
 * own sitemap, robots.txt and feed, because the router gives a path to the
 * first handler registered for it: on United Planet's host every one of the
 * five is answered here, and so they are on the church's. On the other hosts
 * three of them pass on.
 * Each answers GET and HEAD.
 */
export function registerMachineFileRoutes(app: Express, deps: MachineFileDeps = {}): void {
  const readFacts = deps.readFacts ?? (() => readLiveFacts());
  const now = deps.now ?? (() => new Date());
  // The reader the page shell asks, loaded on first use: its module reaches the database.
  const readUpWords = deps.readUpWords ?? (async () => (await import("./upWords")).upWordsForPage());

  // Each path is written out where it is registered, so the checks that read
  // the server's source for its handlers find all five.
  app.get("/llms.txt", (req, res) => {
    const kind = hostKindOf(req.headers.host);
    const lastResort = kind === "up" ? UP_LLMS_LAST_RESORT : HUB_LLMS_LAST_RESORT;
    const answer: Promise<void> =
      kind === "up"
        ? upLlms(readUpWords).then((text) => sendFile(res, PLAIN_TEXT, UP_FILES_CACHE, text))
        : hubLlms(readFacts, now, kind === "hub").then(({ text, cache }) => sendFile(res, PLAIN_TEXT, cache, text, EDGE_HOLD));
    answer.catch(() => {
      // Nothing above is expected to throw. If something did before an answer left, the text built at the start goes out.
      try {
        if (res.headersSent) res.end();
        else if (kind === "up") sendFile(res, PLAIN_TEXT, UP_FILES_CACHE, lastResort);
        else sendFile(res, PLAIN_TEXT, SHORT_HOLD_CACHE, lastResort, EDGE_HOLD);
      } catch {
        // The connection is gone, and with it the reader.
      }
    });
  });

  app.get("/llms-full.txt", (req, res) => {
    if (hostKindOf(req.headers.host) === "up") sendAbsent(res);
    // Relative, so the reader stays on the host it asked.
    else sendMoved(res, LLMS_PATH);
  });

  app.get("/robots.txt", (req, res, next) => {
    const kind = hostKindOf(req.headers.host);
    if (kind === "up") sendFile(res, PLAIN_TEXT, UP_FILES_CACHE, renderUpRobots());
    else if (kind === "core") sendFile(res, PLAIN_TEXT, CORE_FILES_CACHE, CORE_ROBOTS);
    else next();
  });

  app.get("/sitemap.xml", (req, res, next) => {
    const kind = hostKindOf(req.headers.host);
    if (kind === "up") sendFile(res, XML, UP_FILES_CACHE, firstThatRenders([renderUpSitemap], UP_SITEMAP_LAST_RESORT).text);
    else if (kind === "core") sendFile(res, XML, CORE_FILES_CACHE, CORE_SITEMAP);
    else next();
  });

  app.get("/feed.xml", (req, res, next) => {
    const kind = hostKindOf(req.headers.host);
    if (kind === "up") sendAbsent(res);
    else if (kind === "core") sendMoved(res, `${SITE_ORIGIN}/feed.xml`);
    else next();
  });
}
