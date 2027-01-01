#!/usr/bin/env node
/**
 * LLM audit: the runner.
 *
 * Fetches our own public sites the way AI crawlers do, with plain GET requests
 * and no browser, and reports per host whether tests A to D of the LLM truth
 * plan hold (version 2 of docs/planning/LLM_DISCOVERABILITY_PLAN.md, sections
 * 1 and 8).
 *
 *   node scripts/llm-audit/audit.mjs [--host <name>] [--max <n>] [--out <dir>]
 *                                    [--no-matrix] [--strict] [--public]
 *                                    [--history <file>]
 *
 * Exit 0: nothing fails and every host was measured. Exit 1: a check fails.
 * Exit 2: the run itself could not finish, or a host could not be measured.
 *
 * It only reads: GET requests to public pages and public JSON. It writes its
 * report files into the --out folder and nothing else. README.md beside this
 * file says what each check means and what the audit cannot see.
 *
 * The rules live in lib.mjs, where each has a unit test. This file fetches,
 * calls them and writes the report. audit.test.mjs runs it whole against a
 * made-up site, with no request leaving the machine.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as lib from "./lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../..");

const TIMEOUT_MS = 20_000;
// Two requests a second at most, across every host, and never more than four in flight.
const MIN_GAP_MS = 500;
const CONCURRENCY = 4;
// Every request says it is the audit, so a server log can leave the audit out when it counts crawlers.
const MARKER_HEADER = "x-regen-llm-audit";
const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 5_000_000;
const PAGE_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
const KEEP_HEADERS = [
  "content-type", "content-length", "location", "server", "x-robots-tag", "cf-mitigated", "retry-after",
  "x-ratelimit-remaining", "last-modified", "etag",
];

const USAGE = `LLM audit: what our public sites give a reader that runs no JavaScript.

  node scripts/llm-audit/audit.mjs [options]

  --host <name>     Audit one host. A name from facts.json (hub, up, core,
                    multiplayer, village-os-repository), a host name, or a
                    village's host name. May be given more than once.
  --max <n>         Fetch at most n addresses per host.
  --out <dir>       Where the report files go. Default: llm-audit-out
  --no-matrix       Skip fetching the sample pages as each crawler.
  --strict          Warnings fail the run too.
  --public          Write a report that is safe to publish: it names checks and
                    addresses and quotes nothing a page said. The daily
                    workflow uses this.
  --history <file>  A file that holds the history line of earlier runs. The
                    audit adds this run to it, counts the days in a row with
                    tests A, B and D at zero, and says what is new since the
                    last run. The daily workflow keeps that line in its issue.
  --help            Show this.

  Exit 0: nothing fails and every host was measured.
  Exit 1: a check fails.
  Exit 2: the run could not finish, or a host could not be measured.`;

class UsageError extends Error {}

function parseArgs(argv) {
  const args = { hosts: [], max: null, out: "llm-audit-out", matrix: true, strict: false, public: false, history: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const value = () => {
      const next = argv[++i];
      if (next === undefined || next.startsWith("--")) throw new UsageError(`${flag} needs a value.`);
      return next;
    };
    if (flag === "--host") args.hosts.push(value());
    else if (flag === "--max") {
      const n = Number(value());
      if (!Number.isInteger(n) || n < 1) throw new UsageError("--max needs a whole number above 0.");
      args.max = n;
    } else if (flag === "--out") args.out = value();
    else if (flag === "--history") args.history = value();
    else if (flag === "--no-matrix") args.matrix = false;
    else if (flag === "--strict") args.strict = true;
    else if (flag === "--public") args.public = true;
    else if (flag === "--help" || flag === "-h") args.help = true;
    else throw new UsageError(`Unknown option: ${flag}`);
  }
  return args;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const capital = (text) => `${text[0].toUpperCase()}${text.slice(1)}`;

function describeError(err) {
  if (err?.name === "TimeoutError" || err?.name === "AbortError") return `no answer within ${TIMEOUT_MS / 1000} seconds`;
  const code = err?.cause?.code ?? err?.code;
  const message = String(err?.cause?.message ?? err?.message ?? err).replace(/\s+/g, " ").slice(0, 160);
  return code ? `no answer (${code})` : `no answer (${message})`;
}

function isHtml(res) {
  return /html/i.test(res.contentType) || lib.looksLikeHtml(res.text);
}

/** Everything the runner takes from the outside world, so a test can stand in for all of it. */
function worldOf(io = {}) {
  return {
    fetch: io.fetch ?? ((...args) => globalThis.fetch(...args)),
    sleep: io.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms))),
    now: io.now ?? (() => Date.now()),
    env: io.env ?? process.env,
    print: io.print ?? ((text) => console.log(text)),
    note: io.note ?? ((text) => console.error(text)),
    repo: io.repo ?? REPO,
    facts: io.facts ?? null,
    gate: io.gate,
  };
}

/**
 * The one door every request goes through: at most four at a time and two a
 * second, a 20 second limit, one retry, redirects followed by hand so each hop
 * is counted, and a cap per host and per run. A plain reader's answer is kept,
 * so each address is fetched once however many checks ask.
 *
 * It is a polite client by construction:
 *   - a redirect is followed only to a host the audit was sent to;
 *   - an address on anyone else's site is asked once, and only so many a run;
 *   - a rate limit is never retried sooner than the site asked, and after
 *     three in a row from one host the audit stops asking that host.
 */
export function createClient(limits, io = {}) {
  const world = worldOf(io);
  const counts = { total: 0, byOwner: new Map() };
  const capsHit = new Set();
  const cache = new Map();
  const waiting = [];
  const known = new Set(); // hosts the audit was sent to: ours, and the services the facts file names
  const outside = new Set(); // addresses on anyone else's site that were asked
  const rateLimits = new Map(); // host name -> rate limits in a row
  const stopped = new Set(); // hosts the audit stopped asking
  let active = 0;
  let owner = "across services";

  const acquire = () =>
    new Promise((go) => {
      if (active < CONCURRENCY) {
        active++;
        go();
      } else {
        waiting.push(go);
      }
    });
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else active--;
  };
  const isKnown = (hostname) => [...known].some((host) => lib.sameSite(host, hostname));
  const stoppedReason = (hostname) => `rate limit: ${hostname} answered 429 ${lib.PACE.stopAfterRateLimits} times in a row, so the audit stopped asking it`;

  function charge(who, url) {
    if (counts.total >= limits.requestsPerRun) {
      capsHit.add("run");
      return `the cap of ${limits.requestsPerRun} requests for one run`;
    }
    const used = counts.byOwner.get(who) ?? 0;
    if (used >= limits.requestsPerHost) {
      capsHit.add(who);
      return `the cap of ${limits.requestsPerHost} requests for one host`;
    }
    const hostname = lib.safeUrl(url)?.hostname ?? "";
    if (!isKnown(hostname) && !outside.has(url)) {
      if (outside.size >= limits.outsideAddresses) {
        capsHit.add("outside");
        return `the cap of ${limits.outsideAddresses} addresses on other sites for one run`;
      }
      outside.add(url);
    }
    counts.byOwner.set(who, used + 1);
    counts.total++;
    return null;
  }

  // Each request waits its turn: starts are at least MIN_GAP_MS apart.
  let nextStart = 0;
  async function takeTurn() {
    const now = world.now();
    const at = Math.max(now, nextStart);
    nextStart = at + MIN_GAP_MS;
    if (at > now) await world.sleep(at - now);
  }

  async function once(url, headers, keepBody, hostname) {
    await acquire();
    await takeTurn();
    // The host may have asked the audit to stop while this request waited its turn.
    if (stopped.has(hostname)) {
      release();
      return null;
    }
    const started = world.now();
    try {
      const res = await world.fetch(url, { method: "GET", redirect: "manual", headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
      const picked = {};
      for (const name of KEEP_HEADERS) {
        const value = res.headers.get(name);
        if (value !== null) picked[name] = value;
      }
      let body = Buffer.alloc(0);
      if (keepBody && Number(picked["content-length"] ?? 0) <= MAX_BODY_BYTES) {
        body = Buffer.from(await res.arrayBuffer());
      } else {
        try {
          await res.body?.cancel();
        } catch {
          // Nothing to do: the body was not wanted.
        }
      }
      return { status: res.status, headers: picked, body, ms: world.now() - started };
    } catch (err) {
      return { status: 0, error: describeError(err), headers: {}, body: Buffer.alloc(0), ms: world.now() - started };
    } finally {
      release();
    }
  }

  function fill(record, res, url) {
    record.status = res.status;
    record.finalUrl = url;
    record.headers = res.headers;
    record.contentType = res.headers["content-type"] ?? "";
    record.bytes = res.body.length;
    record.sha256 = lib.sha256(res.body);
    record.text = res.body.toString("utf8");
    record.challenge = lib.challengeReason({ status: res.status, headers: res.headers, body: record.text });
  }

  async function request(startUrl, opts, who) {
    const record = {
      url: startUrl, finalUrl: startUrl, status: 0, redirects: [], leftTo: null, error: null, challenge: null, skipped: null,
      requests: 0, headers: {}, contentType: "", bytes: 0, sha256: null, text: "", ms: 0,
    };
    const startHost = lib.safeUrl(startUrl)?.host;
    let url = startUrl;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const hostname = lib.safeUrl(url)?.hostname ?? "";
      if (stopped.has(hostname)) {
        record.finalUrl = url;
        record.challenge = stoppedReason(hostname);
        return record;
      }
      const headers = {
        "user-agent": opts.userAgent ?? lib.READER_USER_AGENT,
        accept: opts.accept ?? PAGE_ACCEPT,
        "accept-language": "en",
      };
      headers[MARKER_HEADER] = "1";
      // Extra headers go to the host they were meant for and no further.
      if (opts.headers && lib.safeUrl(url)?.host === startHost) Object.assign(headers, opts.headers);

      let res = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const refused = charge(who, url);
        if (refused) {
          record.skipped = refused;
          return record;
        }
        res = await once(url, headers, opts.keepBody !== false, hostname);
        if (res === null) {
          // Not sent, so it is not counted against the caps.
          counts.total--;
          counts.byOwner.set(who, (counts.byOwner.get(who) ?? 1) - 1);
          record.finalUrl = url;
          record.challenge = stoppedReason(hostname);
          return record;
        }
        record.requests++;
        record.ms += res.ms;
        if (res.status === 429) {
          const inARow = (rateLimits.get(hostname) ?? 0) + 1;
          rateLimits.set(hostname, inARow);
          if (inARow >= lib.PACE.stopAfterRateLimits) stopped.add(hostname);
        } else if (!res.error) {
          rateLimits.set(hostname, 0);
        }
        // One retry at most, and none at all once the host has asked the audit to slow down for long.
        const wait = lib.retryWait({ status: res.status, error: res.error, retryAfter: res.headers["retry-after"], now: world.now() });
        if (wait === null || attempt === 1 || stopped.has(hostname)) break;
        await world.sleep(wait);
      }
      if (res.error) {
        record.error = `${res.error}, on two tries ${lib.PACE.afterNoAnswerMs / 1000} seconds apart`;
        record.finalUrl = url;
        return record;
      }
      const location = res.headers.location;
      if (res.status >= 300 && res.status < 400 && location) {
        const next = lib.safeUrl(location, url);
        if (!next || !/^https?:$/.test(next.protocol)) {
          fill(record, res, url);
          record.error = "a redirect to something that is not an address";
          return record;
        }
        // A redirect that leaves the hosts the audit was sent to is where it stops.
        if (!lib.mayFollowRedirect(startUrl, next.href, known)) {
          fill(record, res, url);
          record.leftTo = next.href;
          return record;
        }
        record.redirects.push({ status: res.status, from: url, to: next.href });
        url = next.href;
        continue;
      }
      fill(record, res, url);
      return record;
    }
    record.error = `more than ${MAX_REDIRECTS} redirects`;
    record.finalUrl = url;
    return record;
  }

  return {
    /** GET one address. opts: userAgent, accept, headers, keepBody, fresh. */
    get(url, opts = {}) {
      const who = opts.owner ?? owner;
      const key = String(url).split("#")[0];
      const plain = !opts.userAgent && !opts.headers;
      if (plain && !opts.fresh && cache.has(key)) return cache.get(key);
      const promise = request(key, opts, who);
      if (plain) {
        cache.set(key, promise);
        promise.then((record) => {
          if (record.skipped && cache.get(key) === promise) cache.delete(key);
        });
      }
      return promise;
    },
    setOwner(name) {
      owner = name;
    },
    /** Names a host the audit was sent to. Anything else is someone else's site. */
    know(hostname) {
      if (hostname) known.add(String(hostname).toLowerCase());
    },
    isKnown,
    used: (who) => counts.byOwner.get(who) ?? 0,
    room: (who) =>
      Math.max(0, Math.min(limits.requestsPerHost - (counts.byOwner.get(who) ?? 0), limits.requestsPerRun - counts.total)),
    total: () => counts.total,
    byOwner: () => Object.fromEntries(counts.byOwner),
    capsHit: () => [...capsHit],
    stoppedHosts: () => [...stopped],
  };
}

/** Reads a public JSON answer. Gives { json } or { note } saying why not. */
async function getJson(client, url, opts = {}) {
  const res = await client.get(url, { accept: "application/json", ...opts });
  if (res.skipped) return { res, note: `not fetched: ${res.skipped} was reached`, unmeasured: true };
  if (res.challenge) return { res, note: res.challenge, unmeasured: true };
  if (res.error) return { res, note: res.error, noAnswer: true };
  if (res.status !== 200) return { res, note: `it answers ${res.status}` };
  if (lib.looksLikeHtml(res.text)) return { res, note: "it answers 200 with a web page where JSON should be" };
  try {
    return { res, json: JSON.parse(res.text) };
  } catch {
    return { res, note: "it answers 200 with something that is not JSON" };
  }
}

/** The live state the rules depend on: which series are paused, and which campaigns are examples. */
async function readStates(facts, client) {
  const states = {};
  for (const [name, def] of Object.entries(facts.states ?? {})) {
    const { json, note } = await getJson(client, def.url);
    const value = json ? lib.readState(def, json) : null;
    states[name] = { value, about: def.about, url: def.url, whenTrue: def.whenTrue, whenFalse: def.whenFalse };
    if (value === null) states[name].note = `Reason: ${note ?? "the answer does not have the expected shape"}.`;
  }
  let examples = null;
  if (facts.exampleCampaigns) {
    const { json, note } = await getJson(client, facts.exampleCampaigns.url);
    examples = { read: json ? lib.readExamples(facts.exampleCampaigns, json) : null, note: note ?? null };
  }
  return { states, examples };
}

/**
 * The villages running Village OS, read from the hub's public list. Never from
 * this repository. A game the list does not mark as live is still being built:
 * it is named in the report and not audited.
 */
async function listVillages(facts, client) {
  const cfg = facts.villages;
  if (!cfg) return { villages: [], building: [], note: null };
  const { json, note } = await getJson(client, cfg.list);
  if (!json) return { villages: [], building: [], note: `The list of villages at ${cfg.list} could not be read: ${note}.` };
  const rows = String(cfg.listPath).split(".").reduce((at, key) => (at && typeof at === "object" ? at[key] : undefined), json);
  if (!Array.isArray(rows)) return { villages: [], building: [], note: `The list of villages at ${cfg.list} does not have the expected shape.` };
  const villages = [];
  const building = [];
  const audited = cfg.audit ?? ["live"];
  for (const row of rows) {
    const u = lib.safeUrl(row?.[cfg.urlField]);
    if (!u || !/^https?:$/.test(u.protocol)) continue;
    if (villages.some((v) => v.hostname === u.hostname) || building.some((v) => v.hostname === u.hostname)) continue;
    const status = cfg.statusField ? row[cfg.statusField] : undefined;
    const entry = { id: typeof row.id === "string" ? row.id : u.hostname, hostname: u.hostname, home: u.origin, status: typeof status === "string" ? status : null };
    if (cfg.statusField && !audited.includes(status)) building.push(entry);
    else villages.push(entry);
  }
  return { villages, building, note: null };
}

function buildHosts(facts, villages) {
  const hosts = facts.hosts.map((host) => {
    const kind = host.kind ?? "site";
    const hostname = new URL(host.home).hostname;
    return {
      ...host,
      kind,
      hostname,
      // A host that only holds files is shown by its name: its host name belongs to someone else.
      row: kind === "files" ? host.name : hostname,
      label: kind === "files" ? "Files read as plain text" : host.name,
      privateAreas: host.privateAreas ?? [],
      mayBePrivate: host.mayBePrivate ?? [],
      mustContain: host.mustContain ?? [],
      neverSay: host.neverSay ?? [],
    };
  });
  for (const village of villages) {
    if (hosts.some((host) => host.hostname === village.hostname)) continue;
    const cfg = facts.villages;
    hosts.push({
      id: village.id,
      name: village.hostname,
      kind: "village",
      hostname: village.hostname,
      row: village.hostname,
      home: village.home,
      label: cfg.label,
      description: cfg.description,
      expects: cfg.expects,
      extraAddresses: cfg.extraAddresses ?? [],
      privateAreas: [],
      mayBePrivate: [],
      mustContain: cfg.mustContain ?? [],
      neverSay: cfg.neverSay ?? [],
    });
  }
  return hosts;
}

function selectHosts(hosts, wanted) {
  if (wanted.length === 0) return hosts;
  const picked = [];
  for (const name of wanted) {
    const want = name.toLowerCase();
    const host = hosts.find((h) => [h.id, h.hostname, h.name].some((v) => String(v).toLowerCase() === want));
    if (!host) {
      throw new UsageError(`No host is called "${name}". Known: ${hosts.map((h) => `${h.id} (${h.hostname})`).join(", ")}.`);
    }
    if (!picked.includes(host)) picked.push(host);
  }
  return picked;
}

/** What one host's audit gathers, and the few moves every step makes on it. */
function hostBook(host, ctx) {
  const findings = [];
  const notCovered = [];
  const runs = { A: 0, B: 0, C: 0, D: 0 };
  const report = {
    id: host.id, hostname: host.hostname, row: host.row, kind: host.kind, name: host.name, label: host.label, home: host.home,
    description: host.description, requests: 0, unreachable: null, files: [], sitemap: null, pageCounts: null,
    probes: null, matrix: null, pages: [], notes: [],
  };
  return {
    host,
    report,
    findings,
    notCovered,
    runs,
    origin: new URL(host.home).origin,
    /** Records findings under this host. */
    add(found) {
      for (const one of [].concat(found ?? [])) findings.push({ host: host.row, ...one });
    },
    /** Counts a check that ran and could have failed, under the test it belongs to. */
    ran(check, n = 1, test) {
      runs[test ?? lib.CHECKS[check].test] += n;
    },
    /** Coverage this run lost: a cap, a host that did not answer, a list that could not be read. */
    lost(what, addresses) {
      notCovered.push({ host: host.row, kind: "lost", what, ...(addresses ? { addresses } : {}) });
    },
    /** Coverage the audit leaves out by the way it is set up. */
    standing(what, addresses) {
      notCovered.push({ host: host.row, kind: "standing", what, ...(addresses ? { addresses } : {}) });
    },
    /** The host could not be measured at all. It keeps the run from being a pass. */
    unmeasured(why) {
      report.unreachable = why;
      ctx.unmeasuredHosts.push({ host: host.row, why });
    },
  };
}

/** What a rule reads on one address. */
function resourceOfPage(url, measure) {
  return {
    url,
    html: true,
    texts: measure.texts,
    bodyTexts: measure.bodyTexts,
    title: measure.head.title,
    description: measure.head.description,
    blocks: measure.jsonLd.blocks.filter((b) => b.ok),
    page: { texts: measure.texts, pageTexts: measure.pageTexts, headTexts: measure.headTexts, hrefs: measure.hrefs, jsonLdIds: measure.jsonLd.ids, raw: "" },
  };
}

/** A text file is its own page: all of it is in the page itself. */
function resourceOfText(url, text, base) {
  return {
    url,
    html: false,
    texts: [text],
    bodyTexts: [text],
    title: null,
    description: null,
    blocks: [],
    page: { texts: [text], pageTexts: [text], headTexts: [], hrefs: lib.extractAddresses(text, base).map((a) => a.url), jsonLdIds: [], raw: text },
  };
}

/** The facts rules, run over everything a host gave: must contain, named with, never say, example campaigns. */
async function runRules(book, ctx, resources, pageOf) {
  const { host } = book;
  const { client, facts } = ctx;

  // What must be on a given address.
  for (const rule of host.mustContain) {
    const url = new URL(rule.at, book.origin).href;
    const detail = { rule: rule.id, ...(rule.test ? { test: rule.test } : {}), ...(rule.sensitive ? { sensitive: true } : {}) };
    const res = await client.get(url);
    if (res.skipped) {
      book.lost(`Rule ${rule.id} was not checked: ${res.skipped} was reached.`);
    } else if (res.challenge) {
      book.add(lib.finding("must-contain", "unmeasured", url, `Could not measure: ${res.challenge}.`, detail));
    } else if (res.error || res.status >= 400) {
      book.ran("must-contain", 1, rule.test);
      book.add(lib.finding("must-contain", "fail", url, `The address ${res.error ? `gave ${res.error}` : `answers ${res.status}`}, so nothing on it could be found. ${rule.reason}`, detail));
    } else {
      book.ran("must-contain", 1, rule.test);
      const page = pageOf(url) ?? (isHtml(res) ? resourceOfPage(url, lib.measurePage(res.text, url)).page : resourceOfText(url, res.text, book.origin).page);
      const missing = lib.missingMustContain(rule, page);
      if (missing) book.add(lib.finding("must-contain", "fail", url, `${capital(missing)}. ${rule.reason}`, detail));
    }
  }

  // Where a page names a thing of ours, it gives the full name or links the official page.
  for (const rule of facts.everywhere?.namedWith ?? []) {
    for (const resource of resources) {
      if (!lib.addressMatches(rule.at, resource.url, host.home)) continue;
      book.ran("named-with");
      const why = lib.namedWithout(rule, resource.page);
      if (why) book.add(lib.finding("named-with", "fail", resource.url, `The address names ${rule.name}, and ${why}. ${rule.reason}`, { rule: rule.id }));
    }
  }

  // What no address may say.
  const blocks = new Map(); // each different structured data block once per host
  for (const resource of resources) {
    for (const block of resource.blocks) {
      if (!blocks.has(block.hash)) blocks.set(block.hash, { text: block.strings.join("\n"), urls: [] });
      blocks.get(block.hash).urls.push(resource.url);
    }
  }
  const gate = ctx.gateRulesFor(host);
  for (const rule of [...(facts.everywhere?.neverSay ?? []), ...host.neverSay, ...gate]) {
    // A rule tied to live state runs only while that state says so. A state
    // that could not be read is reported once for the run, in main.
    if (!lib.ruleRuns(rule, ctx.states).run) continue;
    const check = rule.test === "D" ? "stale-words" : "never-say";
    const detail = (hits) => ({
      rule: rule.id,
      fault: rule.fault,
      reason: rule.reason,
      ...(rule.todo ? { todo: rule.todo } : {}),
      ...(rule.test && rule.test !== lib.CHECKS[check].test ? { test: rule.test } : {}),
      quotes: { "Matched text": hits[0].matched, "In context": hits[0].context === hits[0].matched ? "" : hits[0].context },
      matches: hits.map((h) => h.matched),
      ...(rule.sensitive ? { sensitive: true } : {}),
    });
    const blocksAt = rule.jsonLdAt ?? rule.at;
    for (const resource of resources) {
      const readsText = lib.addressMatches(rule.at, resource.url, host.home);
      const readsBlocks = lib.addressMatches(blocksAt, resource.url, host.home);
      // A structured data block that only this address carries is read with it.
      const own = readsBlocks ? resource.blocks.filter((block) => blocks.get(block.hash).urls.length === 1).map((block) => block.strings.join("\n")) : [];
      const texts = [...(readsText ? resource.texts : []), ...own];
      if (texts.length === 0) continue;
      book.ran(check, 1, rule.test);
      const hits = lib.findNeverSay(rule, texts);
      if (hits.length) book.add(lib.finding(check, "fail", resource.url, rule.fault, detail(hits)));
    }
    // A block that several addresses share is reported once, on the first of them.
    for (const block of blocks.values()) {
      if (block.urls.length < 2) continue;
      const where = block.urls.filter((url) => lib.addressMatches(blocksAt, url, host.home));
      if (where.length === 0) continue;
      book.ran(check, 1, rule.test);
      const hits = lib.findNeverSay(rule, [block.text]);
      if (!hits.length) continue;
      const shared = ` The words are in a structured data block that ${where.length === 1 ? "this address carries, along with others the rule does not cover" : `${where.length} addresses on this host carry`}.`;
      book.add(lib.finding(check, "fail", where[0], `${rule.fault}${shared}`, { ...detail(hits), addresses: where.length }));
    }
  }

  // A page that names an example campaign says it is an example.
  const examples = ctx.examples?.read?.examples ?? [];
  if (examples.length && facts.exampleCampaigns?.mustSay) {
    const titles = examples.map((example) => example.title);
    for (const resource of resources) {
      if (!resource.html) continue;
      book.ran("example-unlabelled");
      book.add(lib.checkExampleCampaigns(resource.url, resource, titles, { mustSay: facts.exampleCampaigns.mustSay, near: facts.exampleCampaigns.near }));
    }
  }
}

/**
 * A host that only holds files, such as the Village OS repository: each file
 * is read as plain text and held to the facts rules. No page checks apply.
 */
async function auditFiles(host, ctx) {
  const { client } = ctx;
  const book = hostBook(host, ctx);
  client.setOwner(host.row);
  const resources = [];
  let answered = 0;
  for (const path of host.files) {
    const url = host.home.replace(/\/+$/, "") + path;
    const res = await client.get(url, { accept: "text/plain,*/*" });
    const page = { url, sources: ["facts"], status: res.status, ms: res.ms, bytes: res.bytes, kind: "file" };
    if (res.skipped) {
      book.lost(`${path} was not fetched: ${res.skipped} was reached.`);
      continue;
    }
    book.report.pages.push(page);
    if (res.challenge) {
      page.error = "could not measure";
      book.add(lib.finding("page-status", "unmeasured", url, `Could not measure: ${res.challenge}.`));
      continue;
    }
    if (res.error) {
      page.error = res.error;
      book.add(lib.finding("page-status", "unmeasured", url, `Could not measure: the address gave ${res.error}.`));
      continue;
    }
    answered++;
    book.ran("page-status");
    if (res.status >= 400 || res.redirects.length || res.leftTo) {
      book.add(lib.finding("page-status", "fail", url, `The facts file names this file, and the address ${res.status >= 400 ? `answers ${res.status}` : `sends the reader to ${res.leftTo ?? res.finalUrl}`}.`, { status: res.status }));
      continue;
    }
    resources.push(resourceOfText(url, res.text, url));
  }
  if (host.files.length > 0 && answered === 0) {
    book.unmeasured("none of its files answered");
    book.lost("None of its files answered, so none of its checks ran.");
  }
  const pages = new Map(resources.map((r) => [lib.normaliseAddress(r.url), r.page]));
  await runRules(book, ctx, resources, (url) => pages.get(lib.normaliseAddress(url)) ?? null);
  book.report.requests = client.used(host.row);
  return book;
}

/**
 * What the platform publishes for every village, asked before anything else
 * on the village and once a run: its discovery document and its documents for
 * assistants. These are the only things that count on a village's address.
 * Returns false when the host should not be audited any further.
 */
async function villageDocuments(book, ctx) {
  const { host, origin } = book;
  const { client, facts } = ctx;
  const docs = facts.villages.documents;
  if (!docs) return true;
  client.setOwner(host.row);
  const countedUrls = docs.counted.map((path) => origin + path);
  const couldNot = (why) => {
    for (const url of countedUrls) book.add(lib.finding("agent-docs", "unmeasured", url, `Could not measure: ${why}.`));
  };

  // Is this a village running Village OS? The platform's own answer says so.
  const infoUrl = origin + docs.info;
  const info = await getJson(client, infoUrl);
  if (!info.json) {
    const why = info.res.skipped ? `${info.res.skipped} was reached before the village was asked` : `the village's ${docs.info} gave no usable answer (${info.note})`;
    couldNot(why);
    book.unmeasured(why);
    book.lost(`The village could not be measured: ${why}. None of its checks ran.`);
    return false;
  }
  if (docs.product && info.json[docs.productField] !== docs.product) {
    book.report.notes.push(`${docs.info} does not say this host runs ${docs.product}, so it was not audited as a village.`);
    book.standing(`The hub lists this host as a live game, and its ${docs.info} does not say it runs ${docs.product}. It was not audited as a village.`);
    return false;
  }
  const version = typeof info.json[docs.versionField] === "string" ? info.json[docs.versionField] : null;
  ctx.villageVersions.push({ host: host.row, url: infoUrl, version, note: version ? null : `the answer has no "${docs.versionField}"` });

  const robotsRes = await client.get(`${origin}/robots.txt`, { accept: "*/*" });
  const robotsInfo = robotsRes.skipped || robotsRes.challenge ? null : lib.robotsFromResponse(robotsRes.error ? 0 : robotsRes.status, robotsRes.text);
  if (robotsInfo) ctx.robotsByHost.set(host.hostname, robotsInfo);

  const record = { host: host.row, documents: [] };
  const advertised = new Map(countedUrls.map((url) => [url, null]));
  for (const url of countedUrls) {
    const { res, json, note, unmeasured, noAnswer } = await getJson(client, url);
    const entry = { url, ok: null, blockedBy: null };
    if (res.skipped) book.lost(`${new URL(url).pathname} was not fetched: ${res.skipped} was reached.`);
    else if (unmeasured || noAnswer) book.add(lib.finding("agent-docs", "unmeasured", url, `Could not measure: ${note}.`));
    else {
      book.ran("agent-docs");
      entry.ok = Boolean(json);
      if (!json) book.add(lib.finding("agent-docs", "fail", url, `The document should answer as JSON, and ${note}.`));
    }
    // The discovery document names more addresses. Each is held to robots.txt too.
    if (json && url === origin + docs.discovery && docs.discoveryLinks) {
      const links = json[docs.discoveryLinks];
      for (const [name, value] of Object.entries(links && typeof links === "object" ? links : {})) {
        const linked = typeof value === "string" ? lib.safeUrl(value, origin) : null;
        if (!linked || !lib.sameHost(linked.href, origin) || linked.pathname === "/") continue;
        if (!advertised.has(linked.href)) advertised.set(linked.href, `the discovery document (${docs.discoveryLinks}.${name})`);
      }
    }
    record.documents.push(entry);
  }
  for (const [url, by] of advertised) {
    if (!robotsInfo) {
      book.add(lib.finding("agent-docs-blocked", "unmeasured", url, "Could not measure: the village's robots.txt could not be read."));
      continue;
    }
    book.ran("agent-docs-blocked");
    const found = lib.checkAdvertisedAccess(url, robotsInfo, by, "agent-docs-blocked");
    book.add(found);
    const entry = record.documents.find((d) => d.url === url);
    if (entry) entry.blockedBy = found.flatMap((f) => f.detail?.agents ?? []);
  }
  ctx.villageDocuments.push(record);
  return true;
}

/** One site: its files, its made-up addresses, every page once, the crawler sample and the facts rules. */
async function auditSite(book, ctx) {
  const { host, origin, report } = book;
  const { client, facts, limits, args } = ctx;
  const homeUrl = `${origin}/`;
  const homeKey = lib.normaliseAddress(homeUrl);
  const village = host.kind === "village";
  const add = (found) => book.add(found);
  report.probes = { asked: 0, found: 0 };
  client.setOwner(host.row);
  // A village's own pages are that village's choice: what the audit finds on
  // them is reported and never counted. What the platform publishes for every
  // village still counts: made-up addresses, and the documents for assistants.
  const PLATFORM_CHECKS = new Set(["false-found", "agent-docs", "agent-docs-blocked"]);
  const finish = () => {
    report.requests = client.used(host.row);
    if (village) {
      for (const found of book.findings) {
        if ((found.level === "fail" || found.level === "warn") && !PLATFORM_CHECKS.has(found.check)) found.level = "note";
      }
      // Only the platform's checks count on a village, so only they are counted as run.
      for (const key of ["C", "D"]) book.runs[key] = 0;
      book.runs.A = book.villageRuns?.A ?? 0;
      book.runs.B = book.villageRuns?.B ?? 0;
    }
    return book;
  };
  const platformRan = (check) => {
    if (!village) return;
    book.villageRuns ??= { A: 0, B: 0 };
    book.villageRuns[lib.CHECKS[check].test]++;
  };

  // Is the host there at all? A host that does not answer fails. A host that
  // answers with a bot challenge could not be measured, which is another
  // thing. Either way the rest of its checks did not run, and the report says so.
  const homeRes = await client.get(homeUrl);
  if (homeRes.skipped) {
    book.unmeasured(`${homeRes.skipped} was reached before it`);
    book.lost(`The host was not audited: ${homeRes.skipped} was reached before it.`);
    return finish();
  }
  if (homeRes.challenge) {
    book.unmeasured(homeRes.challenge);
    add(lib.finding("page-status", "unmeasured", homeUrl, `Could not measure this host: its home page answers with a ${homeRes.challenge}.`));
    book.lost(`The host could not be measured (${homeRes.challenge}), so none of its checks ran.`);
    return finish();
  }
  if (homeRes.error) {
    book.unmeasured(homeRes.error);
    book.ran("page-status");
    add(lib.finding("page-status", "fail", homeUrl, `The home page gave ${homeRes.error}. Nothing else on this host was fetched.`));
    book.lost(`The host did not answer (${homeRes.error}), so none of its other checks ran.`);
    return finish();
  }

  // The standard files.
  const wanted = [
    { key: "robots", path: "/robots.txt", kind: "robots", check: "robots-file", expected: host.expects.robots },
    { key: "sitemap", path: "/sitemap.xml", kind: "sitemap", check: "sitemap-file", expected: host.expects.sitemap },
    { key: "llms", path: "/llms.txt", kind: "llms", check: "llms-file", expected: host.expects.llms },
    { key: "llmsFull", path: "/llms-full.txt", kind: "llms", check: "llms-file", expected: host.expects.llmsFull },
  ];
  if (host.expects.feed) wanted.push({ key: "feed", path: host.expects.feed, kind: "feed", check: "feed-file", expected: true });
  const files = {};
  await Promise.all(
    wanted.map(async (file) => {
      const url = origin + file.path;
      const res = await client.get(url, { accept: "*/*" });
      const state = res.skipped ? { state: "unmeasured", note: `not fetched: ${res.skipped} was reached` } : lib.classifyFile(file.kind, res);
      files[file.key] = { ...file, url, res, ...state };
    }),
  );
  for (const file of wanted.map((w) => files[w.key])) {
    report.files.push({ path: file.path, state: file.state, expected: file.expected, note: file.note, bytes: file.res.bytes, sha256: file.res.sha256 });
    if (!file.expected) continue;
    if (file.state === "unmeasured") {
      add(lib.finding(file.check, "unmeasured", file.url, `Could not measure: ${file.note}.`));
      continue;
    }
    book.ran(file.check);
    if (file.state !== "present") add(lib.finding(file.check, "fail", file.url, `The facts file expects this host to serve ${file.path}. It ${file.note}.`));
  }

  // Made-up addresses must answer 404. A page that asks not to be indexed is
  // excused only under a route the facts file allows to be a private screen.
  const excused = [];
  const probe = async (url, check, { family = null } = {}) => {
    const res = await client.get(url);
    if (res.skipped) return;
    report.probes.asked++;
    if (family?.private && !res.error && isHtml(res) && lib.asksNoIndex(lib.parseHead(res.text).robots, res.headers["x-robots-tag"])) {
      excused.push(family.pattern);
      return;
    }
    const found = check(res);
    if (!found.some((one) => one.level === "unmeasured")) {
      book.ran("false-found");
      platformRan("false-found");
    }
    if (found.some((one) => one.level === "fail")) report.probes.found++;
    add(found);
  };
  for (const path of lib.UNKNOWN_PATHS) {
    const url = origin + path;
    await probe(url, (res) => lib.checkUnknownAddress(url, res));
  }
  for (const path of host.mustAnswer404 ?? []) {
    const url = origin + path;
    await probe(url, (res) => lib.checkUnknownAddress(url, res, "The address that says a page is missing"));
  }
  // A page that belongs to another host must answer 404 here, or send the reader there.
  for (const path of host.notHere ?? []) {
    const url = origin + path;
    await probe(url, (res) => lib.checkForeignPath(url, res));
  }

  // robots.txt: what it lets each crawler read, and whether it names this host's sitemap.
  const robotsFile = files.robots;
  const robotsInfo = lib.robotsFromResponse(robotsFile.res.error ? 0 : robotsFile.res.status, robotsFile.res.text);
  ctx.robotsByHost.set(host.hostname, robotsInfo);
  if (robotsInfo.state === "present") {
    book.ran("robots-sitemap");
    add(lib.checkRobotsSitemap(robotsFile.url, robotsInfo.robots));
  } else if (robotsInfo.state === "unreachable") {
    report.notes.push("robots.txt gave a server error or no answer. Crawlers read that as: nothing on this host may be read.");
  }

  // The sitemap.
  let sitemapEntries = [];
  if (files.sitemap.state === "present") {
    const getText = async (url) => {
      const res = await client.get(url, { accept: "*/*" });
      return { status: res.error || res.skipped ? 0 : res.status, text: res.text };
    };
    const map = await lib.collectSitemap(files.sitemap.url, getText);
    sitemapEntries = map.urls;
    for (const problem of map.problems) report.notes.push(`Sitemap: ${problem}.`);
    const onHost = sitemapEntries.filter((e) => lib.sameHost(e.loc, origin));
    const coverage = lib.checkSitemapCoverage(files.sitemap.url, map);
    if (host.expects.sitemap) {
      add(coverage);
      // Whatever the cause, a sitemap that gives no address of this host leaves the audit without its list.
      if (coverage.length || onHost.length === 0) {
        book.lost(
          onHost.length === 0
            ? "The sitemap gave no address on this host, so only the home page, the facts file and the llms files said which addresses to fetch."
            : `Part of the sitemap could not be read (${plural(map.broken.length, "part", "parts")}), so the addresses it held were not fetched.`,
        );
      }
    }
    book.ran("sitemap-other-host");
    add(lib.checkSitemapHosts(files.sitemap.url, sitemapEntries));
    book.ran("sitemap-lastmod");
    add(lib.checkLastmod(files.sitemap.url, sitemapEntries));
    const days = new Set(sitemapEntries.filter((e) => e.lastmod).map((e) => String(e.lastmod).slice(0, 10)));
    report.sitemap = {
      total: sitemapEntries.length,
      onHost: onHost.length,
      dated: sitemapEntries.filter((e) => e.lastmod).length,
      days: days.size,
    };
  }
  const sitemapOnHost = sitemapEntries.filter((e) => lib.sameHost(e.loc, origin));

  // The feed and the sitemap list the same posts.
  if (files.feed?.state === "present" && files.sitemap.state === "present") {
    const posts = lib.parseFeedLinks(files.feed.res.text, origin);
    if (posts.length) {
      book.ran("feed-sitemap");
      add(lib.checkFeedSitemap(files.feed.url, posts, sitemapEntries));
    }
  }

  // The llms files: their heading, and every address they name. Addresses are
  // read only out of a file the facts expect this host to serve. A file nobody
  // expects cannot send the audit anywhere.
  const advertised = new Map();
  const advertise = (url, by) => {
    const key = lib.normaliseAddress(url);
    if (!key) return;
    if (!advertised.has(key)) advertised.set(key, { url: key, by: [] });
    advertised.get(key).by.push(by);
  };
  for (const file of [files.llms, files.llmsFull]) {
    if (file.state !== "present") continue;
    if (file.key === "llms" && file.expected) {
      book.ran("llms-heading");
      add(lib.checkLlmsHeading(file.url, file.res.text));
    }
    if (!file.expected) {
      report.notes.push(`${file.path} is served and the facts file does not expect it here, so the addresses it names were not followed.`);
      continue;
    }
    file.addresses = lib.extractAddresses(file.res.text, origin);
    for (const address of file.addresses) advertise(address.url, `${file.path.slice(1)} line ${address.line}`);
  }
  for (const entry of sitemapOnHost) advertise(entry.loc, "the sitemap");

  // Which addresses to fetch.
  const list = new Map();
  const want = (url, source) => {
    const u = lib.safeUrl(url, origin);
    if (!u || !lib.sameHost(u.href, origin)) return;
    u.hash = "";
    const key = lib.normaliseAddress(u.href);
    if (!list.has(key)) list.set(key, { url: u.href, key, sources: [] });
    if (!list.get(key).sources.includes(source)) list.get(key).sources.push(source);
  };
  want(homeUrl, "home");
  for (const extra of host.extraAddresses) want(extra, "facts");
  for (const rule of host.mustContain) want(rule.at, "facts");
  for (const row of facts.offerings ?? []) {
    if (row.host === host.id) want(row.pages[0], "offering");
  }
  for (const file of [files.llms, files.llmsFull]) {
    for (const address of file.addresses ?? []) want(address.url, file.path.slice(1));
  }
  const examplePatterns = new Map(); // address -> the route it is the stored example of
  if (host.routes) {
    const path = join(ctx.repo, host.routes.file);
    if (!existsSync(path)) {
      book.lost(`The route list ${host.routes.file} was not found, so only the sitemap and the facts file gave addresses.`);
    } else {
      const source = readFileSync(path, "utf8");
      const routes = lib.readRoutePatterns(source, host.routes.constant);
      if (!routes.found) {
        book.lost(`${host.routes.constant} was not found in ${host.routes.file}, so only the sitemap and the facts file gave addresses.`);
      } else {
        const marks = [...routes.privateMarks, ...host.privateAreas];
        const notPages = new Set(host.mustAnswer404 ?? []);
        const closed = routes.staticPaths.filter((p) => lib.isPrivatePath(p, marks));
        const open = routes.staticPaths.filter((p) => !lib.isPrivatePath(p, marks) && !notPages.has(p));
        for (const p of open) want(p, "routes");
        // One stored example for each public route that takes a parameter.
        const examples = lib.routeExamples(routes.patterns, host.routeExamples ?? {}, marks, host.mayBePrivate);
        for (const example of examples.stored) {
          want(example.path, "example");
          examplePatterns.set(lib.normaliseAddress(example.path, origin), example.pattern);
        }
        if (examples.missing.length) {
          book.standing(
            `${plural(examples.missing.length, "public route that takes a parameter has", "public routes that take a parameter have")} no stored example in facts.json, so no real page of ${examples.missing.length === 1 ? "that kind" : "those kinds"} was read unless a sitemap or an llms file named one: ${examples.missing.join(", ")}.`,
          );
        }
        // One made-up record in each family of routes that take a parameter, except where an address is never judged.
        const neverJudged = Object.keys(host.neverJudged ?? {}).filter((pattern) => routes.patterns.includes(pattern));
        if (neverJudged.length) {
          report.notes.push(`No made-up address was asked under ${plural(neverJudged.length, "route", "routes")} that facts.json lists as never judged, each with its reason: ${neverJudged.join(", ")}.`);
        }
        await Promise.all(
          lib.madeUpAddresses(routes.patterns, marks, host.mayBePrivate, neverJudged).map((made) => {
            const url = origin + made.path;
            return probe(url, (res) => lib.checkUnknownAddress(url, res, `A made-up address under ${made.family}/ (the route ${made.pattern})`), { family: made });
          }),
        );
        // And one under each prefix the server answers itself, such as /embed.
        const prefixes = lib.readRoutePatterns(source, "SERVER_RENDERED_PREFIXES").patterns;
        for (const prefix of prefixes) {
          const url = `${origin}${prefix}/${lib.MADE_UP_SEGMENT}`;
          if (lib.UNKNOWN_PATHS.some((known) => origin + known === url)) continue;
          await probe(url, (res) => lib.checkUnknownAddress(url, res, `A made-up address under ${prefix}/`));
        }
        report.notes.push(
          `${host.routes.file}: ${routes.patterns.length} route patterns. ${open.length} have no parameter and went on the list of addresses. ${examples.stored.length} that take a parameter were read through a stored example. ${closed.length} are in private areas and were left alone: ${closed.join(", ") || "none"}.`,
        );
      }
    }
  }
  if (excused.length) {
    report.notes.push(`Made-up addresses under ${plural(excused.length, "private route", "private routes")} answered with a page that asks not to be indexed, which is allowed there: ${excused.join(", ")}.`);
  }
  for (const entry of sitemapOnHost) want(entry.loc, "sitemap");

  let addresses = [...list.values()];
  if (args.max && addresses.length > args.max) {
    const left = addresses.slice(args.max);
    addresses = addresses.slice(0, args.max);
    book.lost(`${plural(left.length, "address was", "addresses were")} not fetched: --max ${args.max} was given.`, left.map((a) => a.url));
  }
  const matrix = args.matrix && !village;
  const sampleSize = Math.max(1, limits.sampleForCrawlers ?? 5);
  const reserve = matrix ? sampleSize * lib.CRAWLERS.length + 15 : 5;
  const room = client.room(host.row) - reserve;
  if (addresses.length > Math.max(room, 1)) {
    const keep = Math.max(room, 1);
    const left = addresses.slice(keep);
    addresses = addresses.slice(0, keep);
    book.lost(
      `${plural(left.length, "address was", "addresses were")} not fetched: the request cap was reached (${limits.requestsPerHost} for one host, ${limits.requestsPerRun} for one run).`,
      left.map((a) => a.url),
    );
  }

  // Fetch every address once, as a plain reader.
  const fetched = await Promise.all(addresses.map(async (address) => ({ address, res: await client.get(address.url) })));

  const homeFetched = fetched.find((f) => f.address.key === homeKey);
  const homeMeasure = homeFetched && !homeFetched.res.error && homeFetched.res.status === 200 && isHtml(homeFetched.res)
    ? lib.measurePage(homeFetched.res.text, homeUrl)
    : null;
  const home = homeMeasure ? { title: homeMeasure.head.title, description: homeMeasure.head.description } : null;

  const resources = []; // every text a rule can be run over
  const measured = new Map();
  const look = new Map(); // what the rows of things we run need to know about each address
  const titled = []; // the public pages whose titles are compared with each other
  const pageByKey = new Map();
  const capSkipped = [];
  const counts = { fetched: 0, inPage: 0, hiddenWords: 0, blank: 0, private: 0, publicNoIndex: 0, redirected: 0, failed: 0 };
  const listedIn = (address) => address.sources.filter((s) => s === "sitemap" || s.startsWith("llms"));
  const examplesRead = ctx.examples?.read?.examples ?? [];

  for (const { address, res } of fetched) {
    const page = { url: address.url, sources: address.sources, status: res.status, ms: res.ms, bytes: res.bytes };
    if (res.skipped) {
      capSkipped.push(address.url);
      look.set(address.key, { unmeasured: "the page was not fetched, because the request cap was reached" });
      continue;
    }
    report.pages.push(page);
    counts.fetched++;
    const named = listedIn(address).some((s) => s.startsWith("llms"));
    const failCheck = named ? "advertised-dead" : "page-status";
    const where = `Listed in: ${address.sources.join(", ")}.`;
    const exampleOf = examplePatterns.get(address.key);
    const onlyExample = exampleOf && address.sources.every((s) => s === "example");
    if (res.challenge) {
      page.error = "could not measure";
      look.set(address.key, { unmeasured: `the page answered with a ${res.challenge}` });
      add(lib.finding(failCheck, "unmeasured", address.url, `Could not measure: ${res.challenge}.`));
      continue;
    }
    book.ran(failCheck);
    if (res.error) {
      page.error = res.error;
      counts.failed++;
      look.set(address.key, { error: res.error });
      add(lib.finding(failCheck, "fail", address.url, `The address gave ${res.error}. ${where}`));
      continue;
    }
    if (res.redirects.length || res.leftTo) {
      const to = res.leftTo ?? res.finalUrl;
      page.redirectedTo = to;
      counts.redirected++;
      look.set(address.key, { status: res.status, chars: 0, redirectedTo: to });
      if (!res.leftTo && res.status >= 400) {
        counts.failed++;
        add(lib.finding(failCheck, "fail", address.url, `The address sends the reader to ${res.finalUrl}, which answers ${res.status}. ${where}`, { status: res.status }));
      } else if (listedIn(address).length) {
        add(lib.finding("listed-redirect", "warn", address.url, `Listed in ${listedIn(address).join(" and ")}, and it sends the reader to ${to}.`));
      }
      // The page it leads to is checked under its own address.
      continue;
    }
    if (res.status >= 400) {
      look.set(address.key, { status: res.status, chars: 0 });
      // The audit's own stored example is gone. That is a fact to refresh, not a fault of the site.
      if (onlyExample && (res.status === 404 || res.status === 410)) {
        book.runs.A--;
        add(lib.finding("page-status", "unmeasured", address.url, `Could not measure the route ${exampleOf}: its stored example answers ${res.status}. Store another one in facts.json.`));
        continue;
      }
      // An official page that is still to be written is on no list but ours. Its row of things we run reports it.
      if (address.sources.every((s) => s === "offering") && (res.status === 404 || res.status === 410)) {
        book.runs.A--;
        continue;
      }
      counts.failed++;
      add(lib.finding(failCheck, "fail", address.url, `The address answers ${res.status}. ${where}`, { status: res.status }));
      continue;
    }
    if (!isHtml(res)) {
      page.kind = "file";
      look.set(address.key, { status: res.status, chars: 0, file: true });
      continue;
    }
    const measure = lib.measurePage(res.text, address.url);
    measured.set(address.key, { measure, res });
    const noIndex = lib.asksNoIndex(measure.head.robots, res.headers["x-robots-tag"]);
    const path = new URL(address.url).pathname;
    const mayBePrivate = lib.isPrivatePath(path, host.mayBePrivate) || lib.isExamplePage(address.url, examplesRead, facts.exampleCampaigns?.pages);
    const isHome = address.key === homeKey;
    const found = lib.checkPage({ url: address.url, isHome, noIndex, mayBePrivate, measure }, home, limits);
    add(found);
    const excusedPage = noIndex && mayBePrivate;
    if (!excusedPage) {
      book.ran("blank-page");
      book.ran("canonical");
      book.ran("public-noindex");
      book.ran("json-ld", Math.max(1, measure.jsonLd.blocks.length));
      titled.push({ url: address.url, title: measure.head.title, isHome });
      // The canonical address the page names answers 200 itself.
      const ask = lib.canonicalToAsk(address.url, measure.head.canonicals);
      if (ask) add(lib.checkCanonicalAnswer(address.url, ask, await client.get(ask)));
    }
    Object.assign(page, {
      title: measure.head.title, description: measure.head.description, canonicals: measure.head.canonicals,
      robots: measure.head.robots, ogType: measure.head.ogType, words: measure.words, chars: measure.chars, noIndex, mayBePrivate,
      jsonLdTypes: measure.jsonLd.types, jsonLdIds: measure.jsonLd.ids, jsonLdErrors: measure.jsonLd.errors.length,
    });
    pageByKey.set(address.key, page);
    look.set(address.key, { status: res.status, chars: measure.chars.own, jsonLdIds: measure.jsonLd.ids, jsonLdTypes: measure.jsonLd.types, excused: excusedPage });
    if (noIndex && mayBePrivate) {
      counts.private++;
      // A private screen has no place on a list handed to crawlers.
      if (listedIn(address).length) {
        book.ran("listed-noindex");
        add(lib.finding("listed-noindex", "fail", address.url, `Listed in ${listedIn(address).join(" and ")}, and the page is a private screen that asks not to be indexed.`));
      }
    } else if (noIndex) {
      counts.publicNoIndex++;
    }
    if (found.some((f) => f.check === "blank-page")) counts.blank++;
    else if (found.some((f) => f.check === "hidden-words")) counts.hiddenWords++;
    else if (!excusedPage) counts.inPage++;
    resources.push(resourceOfPage(address.url, measure));
  }
  if (capSkipped.length) {
    book.lost(`${plural(capSkipped.length, "address was", "addresses were")} not fetched: the request cap was reached.`, capSkipped);
  }

  // Every public page has a title no other public page on the host carries.
  const titleFindings = lib.checkTitles(titled);
  book.ran("own-title", new Set(titled.map((p) => lib.withoutQuery(p.url))).size);
  add(titleFindings);
  for (const page of pageByKey.values()) {
    const mine = titleFindings.find((f) => lib.withoutQuery(f.address) === lib.withoutQuery(page.url));
    page.titleIs = !page.title ? "none" : mine ? (/home page/.test(mine.message) ? "the home page's" : "another page's") : "its own";
  }

  report.pageCounts = counts;
  for (const file of [files.llms, files.llmsFull]) {
    if (file.state === "present") resources.push(resourceOfText(file.url, file.res.text, origin));
  }
  if (files.feed?.state === "present") {
    const feed = resourceOfText(files.feed.url, lib.xmlToText(files.feed.res.text), origin);
    feed.page.hrefs = lib.parseFeedLinks(files.feed.res.text, origin);
    resources.push(feed);
  }

  // Addresses the site points crawlers to: do they answer, and does robots.txt let crawlers in?
  const robotsFor = async (hostname) => {
    if (ctx.robotsByHost.has(hostname)) return ctx.robotsByHost.get(hostname);
    if (!ctx.ourHostnames.has(hostname)) return null;
    const res = await client.get(`https://${hostname}/robots.txt`, { accept: "*/*" });
    if (res.skipped || res.challenge) return null;
    const info = lib.robotsFromResponse(res.error ? 0 : res.status, res.text);
    ctx.robotsByHost.set(hostname, info);
    return info;
  };
  const unresolved = [];
  const outsideLeft = [];
  await Promise.all(
    [...advertised.values()].map(async (item) => {
      const u = lib.safeUrl(item.url);
      const by = [...new Set(item.by)].slice(0, 3).join(", ");
      const fromLlms = item.by.some((b) => b.startsWith("llms"));
      const ours = ctx.ourHostnames.has(u.hostname);
      // An address on this host is already on the page list. The rest are fetched here.
      if (fromLlms && !list.has(item.url) && ours) {
        const res = await client.get(item.url, { accept: PAGE_ACCEPT });
        if (res.skipped) unresolved.push(item.url);
        else if (res.challenge) add(lib.finding("advertised-dead", "unmeasured", item.url, `Could not measure: ${res.challenge}. Named in ${by}.`));
        else {
          book.ran("advertised-dead");
          if (res.error) add(lib.finding("advertised-dead", "fail", item.url, `Named in ${by}. The address gave ${res.error}.`));
          else if (!res.leftTo && res.status >= 400) add(lib.finding("advertised-dead", "fail", item.url, `Named in ${by}. The address answers ${res.status}${res.redirects.length ? ` after a redirect to ${res.finalUrl}` : ""}.`, { status: res.status }));
          else if (res.redirects.length || res.leftTo) add(lib.finding("listed-redirect", "warn", item.url, `Named in ${by}, and it sends the reader to ${res.leftTo ?? res.finalUrl}.`));
        }
      } else if (fromLlms && !ours) {
        // Someone else's site: asked once, never followed past a redirect, and a
        // refusal there says nothing about our link.
        const res = await client.get(item.url, { accept: "*/*", keepBody: false });
        if (res.skipped) outsideLeft.push(item.url);
        else {
          const verdict = lib.outsideVerdict(res);
          if (verdict === "refused") {
            add(lib.finding("advertised-dead", "unmeasured", item.url, `Could not measure: another site ${res.error ? `gave ${res.error}` : `answered ${res.status}`}. Named in ${by}.`));
          } else {
            book.ran("advertised-dead");
            if (verdict === "gone") add(lib.finding("advertised-dead", "fail", item.url, `Named in ${by}. The address ${res.error ? `gave ${res.error}` : `answers ${res.status}`}.`, { status: res.status }));
          }
        }
      }
      const info = ours ? await robotsFor(u.hostname) : null;
      if (info) {
        book.ran("advertised-blocked");
        add(lib.checkAdvertisedAccess(item.url, info, by));
      }
    }),
  );
  if (unresolved.length) {
    book.lost(`${plural(unresolved.length, "address", "addresses")} named in an llms file ${unresolved.length === 1 ? "was" : "were"} not fetched: the request cap was reached.`, unresolved);
  }
  if (outsideLeft.length) {
    book.standing(`${plural(outsideLeft.length, "address", "addresses")} on other sites, named in an llms file, ${outsideLeft.length === 1 ? "was" : "were"} not asked: the audit asks at most ${limits.outsideAddresses} such addresses a run.`, outsideLeft);
  }

  // The same page as each crawler. lib.judgeCrawler decides; this part only fetches what it asks for.
  if (village) {
    report.matrix = { skipped: "A village's pages are not fetched again as each crawler: they are never counted, and a village limits how often it may be asked." };
  } else if (!args.matrix) {
    report.matrix = { skipped: "Skipped: --no-matrix was given." };
  } else {
    const byUrl = new Map();
    for (const { address, res } of fetched) {
      if (measured.has(address.key) && res.status === 200 && !res.redirects.length) byUrl.set(address.url, res);
    }
    // The sample is fixed in the facts file where it can be. Gaps are filled by spreading across the rest.
    const fixed = (host.crawlerSample ?? [])
      .map((path) => [...byUrl.keys()].find((url) => lib.normaliseAddress(url) === lib.normaliseAddress(path, origin)))
      .filter(Boolean);
    const filler = lib.pickSample([...byUrl.keys()].filter((url) => !fixed.includes(url)), homeUrl, sampleSize);
    const sample = [...new Set([...fixed, ...filler])].slice(0, sampleSize);
    const observe = (res) => ({
      status: res.status,
      fingerprint: res.error || res.skipped ? null : lib.pageFingerprint(res.text),
      error: res.error,
      challenge: res.challenge,
      skipped: res.skipped,
    });
    report.matrix = { crawlers: lib.CRAWLERS.length, addresses: [] };
    for (const url of sample) {
      const tally = { url, same: 0, different: 0, unmeasured: 0 };
      const plain = observe(byUrl.get(url));
      const answers = await Promise.all(
        lib.CRAWLERS.map(async (crawler) => ({ crawler, answer: observe(await client.get(url, { userAgent: crawler.userAgent })) })),
      );
      let plainAgain = null; // fetched once, and only when a crawler's answer differs
      for (const { crawler, answer } of answers) {
        const seen = { token: crawler.token, plain, answer };
        let judged = lib.judgeCrawler(seen);
        if (judged.need === "plainAgain") {
          plainAgain ??= observe(await client.get(url, { fresh: true }));
          judged = lib.judgeCrawler({ ...seen, plainAgain });
        }
        if (judged.need === "answerAgain") {
          const answerAgain = observe(await client.get(url, { userAgent: crawler.userAgent }));
          judged = lib.judgeCrawler({ ...seen, plainAgain, answerAgain });
        }
        const detail = { crawler: crawler.token };
        if (judged.verdict === "same") {
          tally.same++;
          book.ran("crawler-differs");
        } else if (judged.verdict === "unsteady") {
          tally.same++;
          book.ran("crawler-differs");
          add(lib.finding("crawler-unsteady", "warn", url, judged.message, detail));
        } else if (judged.verdict === "different") {
          tally.different++;
          book.ran("crawler-differs");
          add(lib.finding("crawler-differs", "fail", url, judged.message, detail));
        } else {
          tally.unmeasured++;
          add(lib.finding("crawler-differs", "unmeasured", url, judged.message, detail));
        }
      }
      report.matrix.addresses.push(tally);
    }
  }

  await runRules(book, ctx, resources, (url) => {
    const key = lib.normaliseAddress(url);
    return resources.find((r) => lib.normaliseAddress(r.url) === key)?.page ?? null;
  });

  // What the rows of things we run read from this host.
  ctx.looks.set(host.id, {
    origin,
    pages: look,
    robotsInfo,
    llms: { state: files.llms.state, note: files.llms.note, sha256: files.llms.res.sha256, text: files.llms.state === "present" ? files.llms.res.text : "", addresses: new Set((files.llms.addresses ?? []).map((a) => a.url)) },
  });
  return finish();
}

/** The Village OS releases, read before any host so the request cap can never cost them. */
async function readReleases(ctx) {
  const { client, facts, world } = ctx;
  const findings = [];
  client.setOwner("across services");
  const versions = { pinned: null, pinnedRepository: null, latest: null, latestNote: null, releasesBehind: null, villages: [] };
  const cfg = facts.villageOs;
  if (!cfg) return { findings, versions };
  const pinPath = join(ctx.repo, cfg.pin.file);
  if (existsSync(pinPath)) {
    const source = readFileSync(pinPath, "utf8");
    versions.pinned = lib.readTsString(source, cfg.pin.release);
    versions.pinnedRepository = lib.readTsString(source, cfg.pin.repository);
  }
  if (!versions.pinned) {
    findings.push(lib.finding("source-unread", "unmeasured", cfg.pin.file, `Could not read ${cfg.pin.release} from ${cfg.pin.file}.`));
  }
  // The token only raises GitHub's limit on these public calls. lib.githubHeaders attaches it for GitHub's API host and for no other address.
  const github = (url) => ({ accept: "application/vnd.github+json", headers: lib.githubHeaders(url, world.env.GITHUB_TOKEN) });
  const latest = await getJson(client, cfg.latestRelease, github(cfg.latestRelease));
  if (latest.json && typeof latest.json.tag_name === "string") {
    versions.latest = latest.json.tag_name.replace(/^v/, "");
  } else {
    versions.latestNote = latest.note ?? "the answer names no release";
    findings.push(lib.finding("source-unread", "unmeasured", cfg.latestRelease, `Could not read the latest Village OS release: ${versions.latestNote}. The pin and the villages could not be compared with it.`));
  }
  // How far behind the pin is. Printed, never a failure: the pin is moved by hand on purpose.
  if (versions.pinned && versions.latest && cfg.releases) {
    const tags = [];
    let listEnded = false;
    let listed = true;
    for (let page = 1; page <= 6; page++) {
      const url = `${cfg.releases}?per_page=100&page=${page}`;
      const list = await getJson(client, url, github(url));
      if (!Array.isArray(list.json)) {
        listed = false;
        break;
      }
      tags.push(...list.json.map((release) => release?.tag_name).filter((tag) => typeof tag === "string"));
      if (list.json.length < 100) listEnded = true;
      if (listEnded || tags.some((tag) => lib.compareVersions(tag, versions.pinned) === 0)) break;
    }
    if (listed) versions.releasesBehind = lib.releasesBehind(versions.pinned, tags, listEnded);
  }
  findings.push(...lib.checkPin({ pinnedRepository: versions.pinnedRepository, repository: cfg.repository, address: cfg.pin.file }));
  return { findings, versions };
}

/** Checks that span services, made once every host is read: village versions, copied llms files, and the rows of things we run. */
async function acrossServices(ctx, books, versions) {
  const { client, facts, limits } = ctx;
  const findings = [];
  client.setOwner("across services");
  versions.villages = ctx.villageVersions.map((v) => ({ host: v.host, version: v.version }));
  for (const village of ctx.villageVersions) {
    for (const found of lib.checkVillageVersion({ url: village.url, version: village.version, latest: versions.latest, note: village.note })) {
      findings.push({ host: village.host, ...found });
    }
  }

  // An llms file that is byte for byte another host's file describes the wrong service.
  const known = new Map(); // host name -> { name, files: { path: sha256 } }
  for (const { report } of books) {
    if (report.kind === "files") continue;
    const entry = { name: report.name, files: {} };
    for (const file of report.files) {
      if ((file.path === "/llms.txt" || file.path === "/llms-full.txt") && file.state === "present") entry.files[file.path] = file.sha256;
    }
    known.set(report.hostname, entry);
  }
  for (const host of ctx.allHosts) {
    if (known.has(host.hostname) || host.kind !== "site") continue;
    const entry = { name: host.name, files: {} };
    for (const path of ["/llms.txt", "/llms-full.txt"]) {
      const res = await client.get(new URL(host.home).origin + path, { accept: "*/*" });
      if (!res.skipped && lib.classifyFile("llms", res).state === "present") entry.files[path] = res.sha256;
    }
    known.set(host.hostname, entry);
  }
  const copies = new Set(); // host ids that serve another host's llms.txt
  for (const book of books) {
    const { report } = book;
    if (report.kind === "files") continue;
    for (const path of ["/llms.txt", "/llms-full.txt"]) {
      const mine = known.get(report.hostname).files[path];
      if (!mine) continue;
      if (report.kind !== "village" && known.size > 1) book.runs.C++;
      const twins = [...known.entries()].filter(([hostname, entry]) => hostname !== report.hostname && entry.files[path] === mine).map(([hostname]) => hostname);
      if (twins.length === 0) continue;
      const url = new URL(report.home).origin + path;
      const res = await client.get(url, { accept: "*/*" });
      const copy = lib.checkLlmsCopy({ url, hostName: report.name, text: res.text, twins });
      if (copy.note) report.notes.push(copy.note);
      if (copy.findings.length && path === "/llms.txt") copies.add(report.id);
      const expects = ctx.allHosts.find((h) => h.id === report.id)?.expects ?? {};
      const expected = path === "/llms.txt" ? expects.llms : expects.llmsFull;
      for (const found of copy.findings) {
        if (found.check === "llms-file" && !expected) continue;
        if (report.kind === "village") found.level = "note";
        findings.push({ host: report.row, ...found });
      }
    }
  }

  // The plan's section 5: each thing we run, its official page and its description for machines.
  const rows = [];
  for (const row of facts.offerings ?? []) {
    const seen = ctx.looks.get(row.host);
    if (!seen) continue; // its host was not audited in this run
    const page = lib.normaliseAddress(row.pages[0], seen.origin);
    const own = seen.llms.state === "present" && !copies.has(row.host);
    const llms = seen.llms.state === "unmeasured"
      ? null
      : { own, why: seen.llms.state !== "present" ? `llms.txt ${seen.llms.note}` : "it serves another host's file", links: seen.llms.addresses.has(page) };
    const blocked = (address) => lib.blockedAgents(seen.robotsInfo.robots, address).map((b) => b.agent);
    const d = row.description;
    const description = { kind: d.kind, address: null, ok: null, note: null, blockedBy: null };
    if (d.kind === "llms") {
      description.address = `${seen.origin}/llms.txt`;
      if (seen.llms.state === "unmeasured") description.note = "The host's llms.txt could not be read";
      else if (!own) Object.assign(description, { ok: false, note: `its description for machines is its host's llms.txt, and the host has none of its own (${llms.why})` });
      else if (lib.checkLlmsHeading(description.address, seen.llms.text).length) Object.assign(description, { ok: false, note: "its description for machines is its host's llms.txt, which does not start with a heading" });
      else Object.assign(description, { ok: true, blockedBy: blocked(description.address) });
    } else if (d.kind === "jsonLdId" || d.kind === "jsonLdType") {
      const want = d.kind === "jsonLdId" ? d.id : d.type;
      const has = (facts) => (d.kind === "jsonLdId" ? facts.jsonLdIds : facts.jsonLdTypes)?.includes(want);
      const targets = d.at
        ? [...seen.pages.entries()].filter(([key, facts]) => lib.addressMatches(d.at, key, seen.origin) && facts.status === 200 && !facts.file && !facts.redirectedTo)
        : [[page, seen.pages.get(page)]].filter(([, facts]) => facts && facts.status === 200);
      description.address = targets[0]?.[0] ?? page;
      const label = d.kind === "jsonLdId" ? `the @id ${want}` : `a thing of the type ${want}`;
      if (targets.length === 0) {
        const facts = seen.pages.get(page);
        if (!d.at && facts && !facts.unmeasured) Object.assign(description, { ok: false, note: `its description for machines is structured data with ${label}, and its page does not answer` });
        else description.note = d.at ? `No page under ${d.at} was read, so its structured data could not be checked` : "Its page was not read, so its structured data could not be checked";
      } else {
        const without = targets.filter(([, facts]) => !has(facts)).map(([key]) => key);
        if (without.length) {
          description.address = without[0];
          Object.assign(description, { ok: false, note: `its description for machines is structured data with ${label}, and ${without.length === 1 && targets.length === 1 ? "the page does not carry it" : `${without.length} of ${targets.length} pages do not carry it`}` });
        } else {
          Object.assign(description, { ok: true, blockedBy: [...new Set(targets.flatMap(([key]) => blocked(key)))] });
        }
      }
    } else if (d.kind === "file") {
      description.address = lib.normaliseAddress(d.address, seen.origin);
      client.setOwner(ctx.allHosts.find((h) => h.id === row.host)?.row ?? "across services");
      const res = await client.get(description.address, { accept: "application/json,*/*" });
      client.setOwner("across services");
      const state = res.skipped ? { state: "unmeasured", note: `not fetched: ${res.skipped} was reached` } : lib.classifyFile("description", res);
      if (state.state === "unmeasured") description.note = `Its description for machines could not be read: ${state.note}`;
      else if (state.state !== "present") Object.assign(description, { ok: false, note: `its description for machines is the file at ${description.address}, which ${state.note}` });
      else {
        let parses = true;
        if (/json/i.test(res.contentType) || /^\s*[[{]/.test(res.text)) {
          try {
            JSON.parse(res.text);
          } catch {
            parses = false;
          }
        }
        if (!parses) Object.assign(description, { ok: false, note: `its description for machines is the file at ${description.address}, which does not parse as JSON` });
        else Object.assign(description, { ok: true, blockedBy: blocked(description.address) });
      }
    } else if (d.kind === "villageDocuments") {
      const all = ctx.villageDocuments.flatMap((v) => v.documents.map((doc) => ({ ...doc, host: v.host })));
      description.address = all[0]?.url ?? page;
      if (all.length === 0) description.note = "No village was audited in this run, so the documents for assistants could not be checked";
      else if (all.some((doc) => doc.ok === false)) {
        const bad = all.find((doc) => doc.ok === false);
        description.address = bad.url;
        Object.assign(description, { ok: false, note: `its description for machines is each village's documents for assistants, and ${bad.url} does not answer as JSON` });
      } else if (all.some((doc) => doc.ok === null)) description.note = "A village's documents for assistants could not be read";
      else {
        const closed = all.filter((doc) => (doc.blockedBy ?? []).length > 0);
        if (closed.length) description.address = closed[0].url;
        Object.assign(description, { ok: true, blockedBy: [...new Set(all.flatMap((doc) => doc.blockedBy ?? []))] });
      }
    } else if (d.kind === "none") {
      Object.assign(description, { ok: false, note: `no description machines can read exists yet. It waits on ${d.waitsOn}` });
    } else if (d.kind === "notNeeded") {
      description.ok = true;
    }
    rows.push({ id: row.id, name: row.name, host: ctx.allHosts.find((h) => h.id === row.host)?.row, page, pageFacts: seen.pages.get(page), llms, description });
  }
  const offerings = lib.evaluateOfferings(rows, limits);
  for (const found of offerings.findings) {
    const row = rows.find((r) => r.id === found.detail?.offering);
    findings.push({ host: row?.host, ...found });
  }
  return { findings, offerings: offerings.table, offeringRuns: offerings.ran };
}

export async function main(argv, io = {}) {
  const world = worldOf(io);
  let args;
  try {
    args = parseArgs(argv);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    world.note(`${err.message}\n\n${USAGE}`);
    return 2;
  }
  if (args.help) {
    world.print(USAGE);
    return 0;
  }

  let facts = world.facts;
  if (!facts) {
    try {
      facts = JSON.parse(readFileSync(join(HERE, "facts.json"), "utf8"));
    } catch (err) {
      world.note(`facts.json could not be read: ${err.message}`);
      return 2;
    }
  }
  const problems = lib.validateFacts(facts);
  if (problems.length) {
    world.note(`facts.json has ${plural(problems.length, "problem", "problems")}. Nothing was fetched.\n${problems.map((p) => `  ${p}`).join("\n")}`);
    return 2;
  }
  const limits = { ...facts.limits };
  const startedAt = new Date(world.now()).toISOString();
  const client = createClient(limits, io);
  // The hosts the audit was sent to. Anything else is someone else's site.
  for (const host of facts.hosts) client.know(new URL(host.home).hostname);
  for (const def of Object.values(facts.states ?? {})) client.know(lib.safeUrl(def.url)?.hostname);
  for (const url of [facts.exampleCampaigns?.url, facts.villages?.list, facts.villageOs?.latestRelease, facts.villageOs?.releases]) {
    client.know(lib.safeUrl(url)?.hostname);
  }

  const findings = [];
  const notCovered = [];
  const runs = {};

  // The fund-claims gate's own lists, read from this repository.
  let gate = world.gate ?? null;
  if (gate === null && world.gate === undefined && facts.fundClaimsGate) {
    const gatePath = join(world.repo, facts.fundClaimsGate.file);
    try {
      gate = await import(pathToFileURL(gatePath).href);
    } catch (err) {
      findings.push(lib.finding("source-unread", "unmeasured", facts.fundClaimsGate.file, `Could not read the fund-claims gate's lists (${String(err?.message ?? err).split("\n")[0]}), so its rules were not run.`));
      notCovered.push({ host: "every host", kind: "lost", what: `The fund-claims gate's lists in ${facts.fundClaimsGate.file} could not be read, so the rules built from them did not run.` });
    }
  }

  const { states, examples } = await readStates(facts, client);
  const { villages, building, note: villagesNote } = await listVillages(facts, client);
  for (const village of villages) client.know(village.hostname);
  const allHosts = buildHosts(facts, villages);
  let hosts;
  try {
    hosts = selectHosts(allHosts, args.hosts);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    world.note(err.message);
    return 2;
  }

  const ctx = {
    client, facts, limits, args, states, examples, allHosts, world, repo: world.repo,
    ourHostnames: new Set(allHosts.filter((h) => h.kind !== "files").map((h) => h.hostname)),
    robotsByHost: new Map(),
    villageVersions: [],
    villageDocuments: [],
    unmeasuredHosts: [],
    looks: new Map(),
    gateRulesFor: (host) => (gate && facts.fundClaimsGate ? lib.gateRules(gate, facts.fundClaimsGate, facts.fundClaimsGate.hosts?.[host.id]) : []),
  };
  if (villagesNote) {
    findings.push(lib.finding("source-unread", "unmeasured", facts.villages.list, `${villagesNote} No village was audited.`));
    notCovered.push({ host: "villages", kind: "lost", what: villagesNote });
  }
  if (!args.matrix) {
    notCovered.push({ host: "every host", kind: "standing", what: "The sample pages were not fetched again as each crawler: --no-matrix was given." });
  }
  for (const village of building) {
    notCovered.push({ host: village.hostname, kind: "standing", what: `The hub's list marks this game "${village.status ?? "not live"}". It is listed, still being built, and was not audited.` });
  }
  // A rule that depends on live state nobody could read was not run. Say so once.
  const everyRule = [...(facts.everywhere?.neverSay ?? []), ...allHosts.flatMap((h) => h.neverSay)];
  for (const [name, state] of Object.entries(states)) {
    if (state.value !== null) continue;
    const waiting = [...new Set(everyRule.filter((rule) => [].concat(rule.onlyWhile ?? [], rule.onlyWhileNot ?? []).includes(name)).map((rule) => rule.id))];
    if (waiting.length === 0) continue;
    findings.push(lib.finding("stale-words", "unmeasured", state.url, `"${name}" could not be read, so ${plural(waiting.length, "rule that depends on it was", "rules that depend on it were")} not run: ${waiting.join(", ")}.`));
  }
  // The example check needs the campaign list. Say so when it could not run.
  if (facts.exampleCampaigns) findings.push(...lib.checkExamplesReadable(facts.exampleCampaigns.url, examples?.read, examples?.note));

  // Before any host: the releases, then what the platform publishes on each
  // village. They are few requests and they count, so no cap may cost them.
  const releases = await readReleases(ctx);
  findings.push(...releases.findings);
  const books = [];
  const villageBooks = new Map();
  for (const host of hosts.filter((h) => h.kind === "village")) {
    const book = hostBook(host, ctx);
    const goOn = await villageDocuments(book, ctx);
    book.villageRuns = { A: book.runs.A, B: book.runs.B };
    villageBooks.set(host, { book, goOn });
  }
  for (const host of hosts) {
    world.note(`Auditing ${host.row} ...`);
    let book;
    if (host.kind === "files") book = await auditFiles(host, ctx);
    else if (host.kind === "village") {
      const started = villageBooks.get(host);
      book = started.goOn ? await auditSite(started.book, ctx) : started.book;
      book.report.requests = client.used(host.row);
    } else book = await auditSite(hostBook(host, ctx), ctx);
    books.push(book);
  }
  const across = await acrossServices(ctx, books, releases.versions);
  for (const book of books) {
    findings.push(...book.findings);
    notCovered.push(...book.notCovered);
    runs[book.host.row] = { ...book.runs };
    runs[book.host.row].B += across.offeringRuns[book.host.row] ?? 0;
  }
  findings.push(...across.findings);
  if (client.stoppedHosts().length) {
    notCovered.push({ host: "every host", kind: "lost", what: `The audit stopped asking ${client.stoppedHosts().join(", ")} after ${lib.PACE.stopAfterRateLimits} rate limits in a row. Every address left on ${client.stoppedHosts().length === 1 ? "that host" : "those hosts"} is listed as could not measure.` });
    // A host the audit had to stop asking was not measured, however far it got first.
    for (const book of books) {
      if (!client.stoppedHosts().includes(book.host.hostname) || ctx.unmeasuredHosts.some((h) => h.host === book.host.row)) continue;
      book.report.unreachable = `the audit stopped asking it after ${lib.PACE.stopAfterRateLimits} rate limits in a row`;
      ctx.unmeasuredHosts.push({ host: book.host.row, why: book.report.unreachable });
    }
  }

  const scoreboard = lib.buildScoreboard(findings, books.map((b) => b.host.row), runs);
  const exitCode = lib.exitCodeFor(scoreboard, { strict: args.strict, hosts: books.length, unmeasuredHosts: ctx.unmeasuredHosts });
  const outDir = resolve(args.out);
  const result = {
    tool: "regen-llm-audit/1.1",
    reader: lib.READER_USER_AGENT,
    crawlers: lib.CRAWLERS.map((c) => c.token),
    startedAt,
    finishedAt: new Date(world.now()).toISOString(),
    args: { hosts: args.hosts, max: args.max, matrix: args.matrix, strict: args.strict, public: args.public },
    public: false,
    limits,
    requests: { total: client.total(), byHost: client.byOwner(), capsReached: client.capsHit() },
    states,
    exampleCampaigns: examples?.read?.examples.map((example) => example.title) ?? null,
    versions: releases.versions,
    runs,
    scoreboard,
    exitCode,
    unmeasuredHosts: ctx.unmeasuredHosts,
    notCovered,
    offerings: across.offerings,
    hosts: books.map((b) => b.report),
    findings,
    outFiles: {
      json: join(outDir, "audit.json"), markdown: join(outDir, "audit.md"), summary: join(outDir, "summary.md"),
      history: join(outDir, "history.txt"), status: join(outDir, "status.txt"),
    },
  };
  result.complete = lib.runIsComplete(result);

  // With --public every file and the screen get the copy that quotes nothing a page said.
  const shown = args.public ? lib.publicCopy(result) : result;
  if (args.history) {
    let earlier = "";
    try {
      earlier = readFileSync(resolve(args.history), "utf8");
    } catch {
      // No earlier run is on record. The count starts today.
    }
    const board = shown.scoreboard.total;
    shown.history = lib.updateHistory(lib.parseHistory(earlier), {
      day: shown.finishedAt.slice(0, 10),
      A: board.A,
      B: board.B,
      D: board.D,
      complete: shown.complete,
      kinds: lib.failureKinds(shown.findings, shown.heldBack?.total ?? 0),
    });
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(result.outFiles.json, `${JSON.stringify(shown, null, 2)}\n`);
  writeFileSync(result.outFiles.markdown, lib.renderMarkdown(shown));
  writeFileSync(result.outFiles.summary, lib.renderSummaryMarkdown(shown));
  if (shown.history) writeFileSync(result.outFiles.history, `${lib.historyLine(shown.history)}\n`);
  writeFileSync(result.outFiles.status, lib.statusLines(shown));
  world.print(lib.renderSummary(shown));
  return exitCode;
}

/** True when this file was started from the command line, and false when another file imports it. */
function startedDirectly() {
  if (!process.argv[1]) return false;
  const norm = (p) => {
    let full = resolve(p);
    try {
      full = realpathSync(full);
    } catch {
      // Keep the path as given.
    }
    return process.platform === "win32" ? full.toLowerCase() : full;
  };
  return norm(process.argv[1]) === norm(fileURLToPath(import.meta.url));
}

if (startedDirectly()) {
  let code;
  try {
    code = await main(process.argv.slice(2));
  } catch (err) {
    console.error(`The audit could not finish: ${err?.stack ?? err}`);
    code = 2;
  }
  // Open connections would keep the process alive for a while. The work is done.
  process.stdout.write("", () => process.exit(code));
}
