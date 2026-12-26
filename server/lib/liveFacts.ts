/**
 * Live state for the files a machine reads: which session series are on
 * pause, what kind of campaigns are public, the numbers marked public, and the
 * Village OS addresses the offer page's own switch opens.
 *
 * Each part is known or unknown, and never guessed. A part that was not read
 * comes back unknown, and whoever writes text from these facts writes no
 * sentence that depends on it.
 *
 * Where each part comes from:
 * - Season 2 and the Open Access calls come from the shared reading of the
 *   live sessions, the one every page that speaks of them asks
 *   (readLiveSessions in server/_core/crawler-content.ts). It is asked on
 *   every call and it keeps its own answer, so a file and a page say the same
 *   thing about a series at the same moment. Nothing here reads those two
 *   switches itself, and no call here answers from an earlier call's reading
 *   of them.
 * - The Interoperability Circle's switch, the public campaigns counted by
 *   example flag and status, and the numbers the metrics table has published
 *   are read here, side by side, so a read with nothing held waits for one
 *   round trip to the database. A fully known answer is held in memory for a
 *   minute, and one with an unknown part for ten seconds.
 * - The Village OS addresses come from the call the /village-os page makes.
 *   No query.
 *
 * The modules that touch the database load on first use, so the generators
 * that import this file for its types stay free of them.
 */
import { INTEROP_PAUSED_SETTING, isPausedValue } from "@shared/interopCircle";
import type { LiveSessions } from "../_core/crawler-content";
import { logger } from "../_core/logger";
import type { PublicMetric } from "../funding/metrics";
import { oneLine } from "./llmsShape";

/** Season 2 and the Open Access calls, as the shared reading of the live sessions has them. */
export type SeriesFacts =
  | { known: false }
  | { known: true; season2Paused: boolean; openAccessPaused: boolean };

/** The Interoperability Circle's own switch. */
export type CircleFacts = { known: false } | { known: true; paused: boolean };

export type CampaignFacts =
  | { known: false }
  | {
      known: true;
      /** At least one public campaign carries the example flag. */
      examples: boolean;
      /** At least one public campaign is real, in any public status. */
      real: boolean;
      /** At least one real campaign has status "active". */
      realOpen: boolean;
    };

export type VillageOsLinks = {
  repoUrl: string | null;
  setupPromptUrl: string | null;
  guideUrl: string | null;
  starterKitUrl: string | null;
};

/** A public, confirmed metric that has a value. Label and display have been through oneLine(). */
export type PublishedNumber = { key: string; label: string; display: string; asOf: string | null };

export type LiveFacts = {
  series: SeriesFacts;
  circle: CircleFacts;
  campaigns: CampaignFacts;
  /** Sorted by key. Empty when there are none or they were not read. */
  numbers: readonly PublishedNumber[];
  villageOs: VillageOsLinks;
};

/** How long a fully known answer of this reader's own parts is used. */
export const KNOWN_HOLD_MS = 60_000;
/** How long an answer with an unknown part is used. */
export const UNKNOWN_HOLD_MS = 10_000;
/** The longest a caller waits for this reader's own parts. */
export const READ_CAP_MS = 1_500;
/**
 * The longest a caller waits for the shared reading. That reading has a limit
 * of its own, shorter than this one. This is the net under it, so a call here
 * always answers.
 */
export const SHARED_WAIT_MS = 3_000;
/** The state of the read is logged when it changes, at most this often. */
const LOG_EVERY_MS = 60_000;

const NO_VILLAGE_OS_LINKS: VillageOsLinks = Object.freeze({
  repoUrl: null,
  setupPromptUrl: null,
  guideUrl: null,
  starterKitUrl: null,
});

export function unknownFacts(villageOs: VillageOsLinks = NO_VILLAGE_OS_LINKS): LiveFacts {
  return { series: { known: false }, circle: { known: false }, campaigns: { known: false }, numbers: [], villageOs };
}

/** True when both series, the Circle's switch and the campaigns were all read. The numbers do not count. */
export function isFullyKnown(facts: LiveFacts): boolean {
  return facts?.series?.known === true && facts?.circle?.known === true && facts?.campaigns?.known === true;
}

/** The campaigns' state in one word: "unknown" | "none" | "examples" | "real" | "real-and-examples". */
export function campaignState(c: CampaignFacts): string {
  if (!c.known) return "unknown";
  if (c.real) return c.examples ? "real-and-examples" : "real";
  return c.examples ? "examples" : "none";
}

/** What this reader takes from the shared reading of the live sessions: which series are paused. */
export type SharedSessions = Pick<LiveSessions, "pause">;

export type LiveFactsDeps = {
  /** The shared reading. It keeps its own answer and gives up by itself, so it is asked on every call. */
  readLiveSessions: () => Promise<SharedSessions>;
  getDb: () => Promise<unknown | null>;
  /** The Circle's switch: the stored value in one row, or no row when it was never set. */
  readCircleSwitch: (db: unknown) => Promise<{ value: string | null }[]>;
  readCampaignCounts: (db: unknown) => Promise<{ isDemo: number; status: string; n: number | string }[]>;
  readMetrics: () => Promise<Record<string, PublicMetric>>;
  /** No query. The production one loads the offer's router on first use, so it may answer with a promise. */
  villageOsLinks: () => VillageOsLinks | Promise<VillageOsLinks>;
  log: (line: string) => void;
};

// ── Reading each part ────────────────────────────────────────────────────────

const SERIES_UNKNOWN: SeriesFacts = { known: false };

/** The two series, from the shared reading. No answer there is unknown here. */
function seriesFrom(live: SharedSessions | null | undefined): SeriesFacts {
  const pause = live?.pause;
  if (!pause || typeof pause.season2 !== "boolean" || typeof pause.open_access !== "boolean") return SERIES_UNKNOWN;
  return { known: true, season2Paused: pause.season2, openAccessPaused: pause.open_access };
}

const sameSeries = (a: SeriesFacts, b: SeriesFacts): boolean =>
  a.known && b.known ? a.season2Paused === b.season2Paused && a.openAccessPaused === b.openAccessPaused : a.known === b.known;

/**
 * The Circle's switch, read with the site's own parser. A row that is missing
 * reads as running, exactly as isCirclePaused reads it.
 */
function circleFrom(rows: { value: string | null }[]): CircleFacts {
  if (!Array.isArray(rows)) throw new TypeError("the Circle's switch did not come back as rows");
  return { known: true, paused: isPausedValue(rows[0]?.value) };
}

/**
 * Public campaigns, counted by example flag and status. A real campaign counts
 * in any public status, so one that has completed still counts as real.
 * The driver can hand a count back as a string, so each is read with Number().
 */
function campaignsFrom(rows: { isDemo: number; status: string; n: number | string }[]): CampaignFacts {
  if (!Array.isArray(rows)) throw new TypeError("the campaign counts did not come back as rows");
  let examples = false;
  let real = false;
  let realOpen = false;
  for (const row of rows) {
    const flag = Number(row?.isDemo);
    if (!Number.isFinite(flag)) throw new TypeError("a campaign count has no example flag");
    if (!(Number(row.n) > 0)) continue;
    if (flag !== 0) {
      examples = true;
    } else {
      real = true;
      if (row.status === "active") realOpen = true;
    }
  }
  return { known: true, examples, real, realOpen };
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Public, confirmed numbers that have a value, sorted by key. A row with no label or no value is left out. */
function numbersFrom(metrics: Record<string, PublicMetric>): PublishedNumber[] {
  const out: PublishedNumber[] = [];
  for (const key of Object.keys(metrics ?? {}).sort()) {
    const row = metrics[key];
    const label = oneLine(row?.label);
    const display = oneLine(row?.display);
    if (!label || !display) continue;
    const asOf = typeof row.asOf === "string" && ISO_DAY.test(row.asOf) ? row.asOf : null;
    out.push({ key, label, display, asOf });
  }
  return out;
}

/** An address the page would draw as a link: https only, the check the page itself makes. */
function httpsAddress(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

/**
 * The four addresses the offer page's switch opens. The page shows the other
 * three only beside the code link, so without that one none is given.
 */
function villageOsFrom(links: VillageOsLinks): VillageOsLinks {
  const repoUrl = httpsAddress(links?.repoUrl);
  if (!repoUrl) return NO_VILLAGE_OS_LINKS;
  return {
    repoUrl,
    setupPromptUrl: httpsAddress(links?.setupPromptUrl),
    guideUrl: httpsAddress(links?.guideUrl),
    starterKitUrl: httpsAddress(links?.starterKitUrl),
  };
}

// ── The production readers ───────────────────────────────────────────────────

type Db = NonNullable<Awaited<ReturnType<typeof import("../db").getDb>>>;

const moduleLog = logger("live-facts");

const productionDeps: LiveFactsDeps = {
  // The reading every page shares. Loaded on first use: its module reads the database.
  readLiveSessions: async () => (await import("../_core/crawler-content")).readLiveSessions(),

  getDb: async () => (await import("../db")).getDb(),

  // One row, by its key. It names its column.
  readCircleSwitch: async (db) => {
    const [{ eq }, { siteSettings }] = await Promise.all([import("drizzle-orm"), import("../../drizzle/schema")]);
    return (db as Db)
      .select({ value: siteSettings.value })
      .from(siteSettings)
      .where(eq(siteSettings.key, INTEROP_PAUSED_SETTING))
      .limit(1);
  },

  // Counts under the site's own rule for a public campaign: at most ten rows.
  readCampaignCounts: async (db) => {
    const [{ sql }, { campaigns }, { publicCampaignSql }] = await Promise.all([
      import("drizzle-orm"),
      import("../../drizzle/schema"),
      import("./project-steward"),
    ]);
    return (db as Db)
      .select({ isDemo: campaigns.isDemo, status: campaigns.status, n: sql<number>`COUNT(*)` })
      .from(campaigns)
      .where(publicCampaignSql)
      .groupBy(campaigns.isDemo, campaigns.status);
  },

  // The metrics reader keeps its own answer for five minutes.
  readMetrics: async () => (await import("../funding/metrics")).publicMetrics(),

  // The call the /village-os page makes, so one switch opens the addresses in both places.
  villageOsLinks: async () => {
    const [{ villageOsOfferFlags }, { ENV }] = await Promise.all([import("../routes/villageOs"), import("../_core/env")]);
    const flags = villageOsOfferFlags(ENV);
    return {
      repoUrl: flags.repoUrl,
      setupPromptUrl: flags.setupPromptUrl,
      guideUrl: flags.guideUrl,
      starterKitUrl: flags.starterKitUrl,
    };
  },

  log: (line) => moduleLog.info(line),
};

// ── The hold ─────────────────────────────────────────────────────────────────

/** The parts this reader reads itself. */
type OwnFacts = Pick<LiveFacts, "circle" | "campaigns" | "numbers" | "villageOs">;

const unknownOwn = (): OwnFacts => ({
  circle: { known: false },
  campaigns: { known: false },
  numbers: [],
  villageOs: NO_VILLAGE_OS_LINKS,
});

/** True when the Circle's switch and the campaigns were both read. The numbers do not count. */
const ownKnown = (own: OwnFacts): boolean => own.circle.known && own.campaigns.known;

const holdFor = (own: OwnFacts): number => (ownKnown(own) ? KNOWN_HOLD_MS : UNKNOWN_HOLD_MS);

type Slot = { startedAt: number; facts: OwnFacts };

type Wave = {
  startedAt: number;
  /** Parts that have not landed yet. */
  outstanding: number;
  /** What has landed so far. A part that has not landed reads as unknown. */
  facts: OwnFacts;
  /** True once the callers' wait is over: every part landed, or the cap ran out. */
  settled: boolean;
  /** Resolves with the facts at that moment. Never rejects. */
  answer: Promise<OwnFacts>;
  /** An answer callers get at once while this wave runs, when there is one. */
  held: OwnFacts | null;
  settle: () => void;
};

/**
 * A reader with its own slot. Tests make one with fakes. Production makes one
 * with the real readers.
 *
 * The two series are asked of the shared reading on every call. For the parts
 * this reader reads itself:
 * - One slot. A fully known answer is used for KNOWN_HOLD_MS, one with an
 *   unknown part for UNKNOWN_HOLD_MS, both counted from the start of the read.
 *   Nothing older is ever used as known.
 * - One wave of reads at a time. Callers that arrive together share it.
 * - A caller waits READ_CAP_MS at most. At the cap it gets the parts that have
 *   landed, with the others unknown. A part that lands later fills the slot.
 * - A wave that still has a part outstanding when its answer's hold has run
 *   out is given up: the next caller starts a new one, and what the old one
 *   brings later is dropped.
 * - A caller waits only when the answer it replaces was fully known, or there
 *   was none. While an answer with an unknown part is still inside
 *   KNOWN_HOLD_MS, the caller gets it at once and the new wave runs behind it.
 */
export function createLiveFactsReader(overrides: Partial<LiveFactsDeps> = {}): {
  read(nowMs?: number): Promise<LiveFacts>;
  reset(): void;
} {
  const deps: LiveFactsDeps = { ...productionDeps, ...overrides };
  let slot: Slot | null = null;
  let wave: Wave | null = null;
  /** The last answer given, so the same parts give the same object. */
  let last: { own: OwnFacts; series: SeriesFacts; facts: LiveFacts } | null = null;
  /** The time of the newest call, for the log's own pace. */
  let clock = 0;
  let logged = { known: true, at: Number.NEGATIVE_INFINITY };

  const report = (facts: LiveFacts) => {
    const known = isFullyKnown(facts);
    if (known === logged.known || clock - logged.at < LOG_EVERY_MS) return;
    logged = { known, at: clock };
    try {
      const notRead = [
        facts.series.known ? "" : "the Season 2 and Open Access switches",
        facts.circle.known ? "" : "the Circle's switch",
        facts.campaigns.known ? "" : "the campaign counts",
      ].filter(Boolean);
      deps.log(known ? "live facts: every part was read again" : `live facts: not read: ${notRead.join(", ")}`);
    } catch {
      // A log that cannot be written changes nothing about the answer.
    }
  };

  const start = (nowMs: number): Wave => {
    const previous = slot;
    const held = previous && !ownKnown(previous.facts) && nowMs - previous.startedAt < KNOWN_HOLD_MS ? previous.facts : null;

    let release!: (facts: OwnFacts) => void;
    const answer = new Promise<OwnFacts>((resolve) => {
      release = resolve;
    });
    const current: Wave = {
      startedAt: nowMs,
      outstanding: 4,
      facts: unknownOwn(),
      settled: false,
      answer,
      held,
      settle: () => {
        if (current.settled) return;
        current.settled = true;
        clearTimeout(timer);
        if (wave === current) slot = { startedAt: current.startedAt, facts: current.facts };
        release(current.facts);
      },
    };
    const timer: ReturnType<typeof setTimeout> = setTimeout(current.settle, READ_CAP_MS);
    timer.unref?.();
    wave = current;

    const land = (write: (facts: OwnFacts) => OwnFacts) => {
      // A wave that was given up brings nothing.
      if (wave !== current) return;
      current.facts = write(current.facts);
      current.outstanding -= 1;
      if (current.settled) {
        // A part that lands after the cap fills the slot. The start time stays.
        slot = { startedAt: current.startedAt, facts: current.facts };
      } else if (current.outstanding === 0) {
        current.settle();
      }
    };
    const part = <T>(read: () => Promise<T>, write: (facts: OwnFacts, value: T) => OwnFacts) => {
      Promise.resolve()
        .then(read)
        .then(
          (value) => land((facts) => write(facts, value)),
          () => land((facts) => facts),
        )
        .catch(() => undefined);
    };

    // No handle means every part read from the database is unknown. It never reads as "running".
    const handle: Promise<unknown | null> = Promise.resolve()
      .then(() => deps.getDb())
      .catch(() => null);
    const withHandle = async <T>(read: (db: unknown) => Promise<T>): Promise<T> => {
      const db = await handle;
      if (!db) throw new Error("no database handle");
      return read(db);
    };

    part(
      () => withHandle(async (db) => circleFrom(await deps.readCircleSwitch(db))),
      (facts, circle) => ({ ...facts, circle }),
    );
    part(
      () => withHandle(async (db) => campaignsFrom(await deps.readCampaignCounts(db))),
      (facts, campaigns) => ({ ...facts, campaigns }),
    );
    part(
      () => withHandle(async () => numbersFrom(await deps.readMetrics())),
      (facts, numbers) => ({ ...facts, numbers }),
    );
    part(
      async () => villageOsFrom(await deps.villageOsLinks()),
      (facts, villageOs) => ({ ...facts, villageOs }),
    );
    return current;
  };

  /** The parts this reader reads itself, from the slot or from a wave. Never rejects. */
  const readOwn = (nowMs: number): Promise<OwnFacts> => {
    if (slot && nowMs - slot.startedAt < holdFor(slot.facts)) return Promise.resolve(slot.facts);

    let current = wave;
    if (current && current.outstanding > 0 && nowMs - current.startedAt >= UNKNOWN_HOLD_MS) {
      // Given up. Anyone still waiting on it gets what it has.
      current.settle();
      current = null;
    }
    if (!current || current.outstanding === 0) current = start(nowMs);
    if (current.settled) return Promise.resolve(current.facts);
    return current.held ? Promise.resolve(current.held) : current.answer;
  };

  /** The two series, as the shared reading has them now. Never rejects, and never waits past SHARED_WAIT_MS. */
  const readSeries = (): Promise<SeriesFacts> =>
    new Promise<SeriesFacts>((resolve) => {
      const net: ReturnType<typeof setTimeout> = setTimeout(() => resolve(SERIES_UNKNOWN), SHARED_WAIT_MS);
      net.unref?.();
      const done = (series: SeriesFacts) => {
        clearTimeout(net);
        resolve(series);
      };
      Promise.resolve()
        .then(() => deps.readLiveSessions())
        .then(
          (live) => done(seriesFrom(live)),
          () => done(SERIES_UNKNOWN),
        )
        .catch(() => done(SERIES_UNKNOWN));
    });

  /** The parts put together. The same parts give the same object. */
  const combine = (own: OwnFacts, series: SeriesFacts): LiveFacts => {
    if (!last || last.own !== own || !sameSeries(last.series, series)) {
      last = { own, series, facts: { series, circle: own.circle, campaigns: own.campaigns, numbers: own.numbers, villageOs: own.villageOs } };
    }
    report(last.facts);
    return last.facts;
  };

  return {
    read(nowMs: number = Date.now()): Promise<LiveFacts> {
      clock = nowMs;
      return Promise.all([readOwn(nowMs), readSeries()]).then(([own, series]) => combine(own, series));
    },
    reset(): void {
      const current = wave;
      wave = null;
      slot = null;
      last = null;
      current?.settle();
    },
  };
}

const production = createLiveFactsReader();

/** The production reader. Never rejects. */
export function readLiveFacts(nowMs?: number): Promise<LiveFacts> {
  return production.read(nowMs);
}
