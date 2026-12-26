/**
 * The live-state reader (server/lib/liveFacts.ts) and the cleaner it puts
 * edited text through (server/lib/llmsShape.ts). Each test makes its own
 * reader with fakes, on fake timers: no database and no network.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPausedValue } from "@shared/interopCircle";
import {
  VILLAGE_OS_GUIDE_URL,
  VILLAGE_OS_REPO_URL,
  VILLAGE_OS_SETUP_PROMPT_URL,
  VILLAGE_OS_STARTER_KIT_URL,
} from "@shared/villageOsOffer";
import type { PublicMetric } from "./funding/metrics";
import {
  KNOWN_HOLD_MS,
  READ_CAP_MS,
  SHARED_WAIT_MS,
  UNKNOWN_HOLD_MS,
  campaignState,
  createLiveFactsReader,
  isFullyKnown,
  unknownFacts,
  type LiveFacts,
  type LiveFactsDeps,
  type SharedSessions,
  type VillageOsLinks,
} from "./lib/liveFacts";
import { oneLine } from "./lib/llmsShape";
import { villageOsOfferFlags } from "./routes/villageOs";

type CircleRow = { value: string | null };
type CountRow = { isDemo: number; status: string; n: number | string };

const DB = { handle: true };
const LINKS_OFF: VillageOsLinks = { repoUrl: null, setupPromptUrl: null, guideUrl: null, starterKitUrl: null };
const NEVER = () => new Promise<never>(() => {});
/** Both series running, as the shared reading gives it. */
const RUNNING: SharedSessions = { pause: { season2: false, open_access: false } };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** A reader whose every read answers at once, unless a test says otherwise. */
function make(over: Partial<LiveFactsDeps> = {}) {
  const deps = {
    readLiveSessions: vi.fn(async (): Promise<SharedSessions> => RUNNING),
    getDb: vi.fn(async (): Promise<unknown | null> => DB),
    readCircleSwitch: vi.fn(async (): Promise<CircleRow[]> => []),
    readCampaignCounts: vi.fn(async (): Promise<CountRow[]> => []),
    readMetrics: vi.fn(async (): Promise<Record<string, PublicMetric>> => ({})),
    villageOsLinks: vi.fn((): VillageOsLinks | Promise<VillageOsLinks> => LINKS_OFF),
    log: vi.fn(),
    ...over,
  };
  return { deps, reader: createLiveFactsReader(deps) };
}

/** Lets everything that needs no timer finish, and says whether the read had answered by then. */
async function withoutWaiting(read: Promise<LiveFacts>): Promise<{ answered: boolean; facts: LiveFacts | null }> {
  let facts: LiveFacts | null = null;
  void read.then((value) => {
    facts = value;
  });
  await vi.advanceTimersByTimeAsync(0);
  return { answered: facts !== null, facts };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the two series come from the shared reading of the live sessions", () => {
  it("takes Season 2 and the Open Access calls from the shared reading, and reads the Circle's switch itself", async () => {
    const { deps, reader } = make({
      readLiveSessions: vi.fn(async () => ({ pause: { season2: true, open_access: false } })),
      readCircleSwitch: vi.fn(async () => [{ value: "1" }]),
    });
    const facts = await reader.read();
    expect(facts.series).toEqual({ known: true, season2Paused: true, openAccessPaused: false });
    expect(facts.circle).toEqual({ known: true, paused: true });
    expect(deps.readLiveSessions).toHaveBeenCalledTimes(1);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(1);
    expect(deps.readCircleSwitch).toHaveBeenCalledWith(DB);
  });

  it("asks the shared reading on every call, and keeps no copy of its answer", async () => {
    let season2 = false;
    const { deps, reader } = make({
      readLiveSessions: vi.fn(async () => ({ pause: { season2, open_access: true } })),
    });
    const first = await reader.read();
    expect(first.series).toEqual({ known: true, season2Paused: false, openAccessPaused: true });

    // The shared reading changes its answer while this reader's own parts are still held.
    season2 = true;
    await vi.advanceTimersByTimeAsync(1_000);
    const second = await reader.read();
    expect(second.series).toEqual({ known: true, season2Paused: true, openAccessPaused: true });
    expect(second.circle).toBe(first.circle);
    expect(deps.readLiveSessions).toHaveBeenCalledTimes(2);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(1);
    expect(deps.readCampaignCounts).toHaveBeenCalledTimes(1);
  });

  it("a shared reading with no answer is unknown, and the rest stands", async () => {
    const { reader } = make({
      readLiveSessions: vi.fn(async () => ({ pause: null })),
      readCircleSwitch: vi.fn(async () => [{ value: "1" }]),
      readCampaignCounts: vi.fn(async () => [{ isDemo: 1, status: "active", n: 4 }]),
    });
    const facts = await reader.read();
    expect(facts.series).toEqual({ known: false });
    expect(facts.circle).toEqual({ known: true, paused: true });
    expect(campaignState(facts.campaigns)).toBe("examples");
    expect(isFullyKnown(facts)).toBe(false);
  });

  it("a shared reading that fails is unknown, whether it rejects, throws at once or answers with no object", async () => {
    const rejects = make({ readLiveSessions: vi.fn(async () => Promise.reject(new Error("no reading"))) });
    expect((await rejects.reader.read()).series).toEqual({ known: false });
    const throws = make({
      readLiveSessions: vi.fn(() => {
        throw new Error("thrown before any promise");
      }),
    });
    expect((await throws.reader.read()).series).toEqual({ known: false });
    const empty = make({ readLiveSessions: vi.fn(async () => undefined as unknown as SharedSessions) });
    const facts = await empty.reader.read();
    expect(facts.series).toEqual({ known: false });
    expect(facts.circle).toEqual({ known: true, paused: false });
  });

  it("a shared reading that never answers is unknown once the net runs out, and the rest stands", async () => {
    const { reader } = make({ readLiveSessions: vi.fn(NEVER) });
    const first = reader.read();
    expect((await withoutWaiting(first)).answered).toBe(false);
    await vi.advanceTimersByTimeAsync(SHARED_WAIT_MS - 1);
    expect((await withoutWaiting(first)).answered).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const facts = await first;
    expect(facts.series).toEqual({ known: false });
    expect(facts.circle).toEqual({ known: true, paused: false });
    expect(facts.campaigns.known).toBe(true);
  });

  it("the net is longer than the shared reading's own limit", () => {
    const source = readFileSync(path.resolve(__dirname, "_core/crawler-content.ts"), "utf8");
    const limit = /const LIVE_READ_LIMIT_MS = (\d[\d_]*);/.exec(source);
    expect(limit, "the shared reading's limit").not.toBeNull();
    expect(SHARED_WAIT_MS).toBeGreaterThan(Number(limit![1].replace(/_/g, "")));
  });
});

describe("the Circle's switch", () => {
  const PAUSED_SERIES = JSON.stringify({ pausedAt: "2026-11-09T18:00:00.000Z", cancelledIds: [3, 4] });
  const STORED: Array<[string, string | undefined]> = [
    ["a missing row", undefined],
    ["an empty value", ""],
    ["an empty object", "{}"],
    ["broken JSON", "{pausedAt"],
    ["a series' pause, which is no Circle value", PAUSED_SERIES],
    ["1", "1"],
    ["true", "true"],
    ["0", "0"],
  ];
  it.each(STORED)("reads the stored value as the site's own reader does: %s", async (_name, stored) => {
    const { reader } = make({ readCircleSwitch: vi.fn(async () => (stored === undefined ? [] : [{ value: stored }])) });
    expect((await reader.read()).circle).toEqual({ known: true, paused: isPausedValue(stored) });
  });

  it("is paused for the two values the site stores, and for nothing else in that list", async () => {
    expect(STORED.filter(([, stored]) => isPausedValue(stored)).map(([name]) => name)).toEqual(["1", "true"]);
  });
});

describe("a part that was not read is unknown", () => {
  it("no database handle is unknown, never running", async () => {
    const { deps, reader } = make({
      readLiveSessions: vi.fn(async () => ({ pause: null })),
      getDb: vi.fn(async () => null),
      readMetrics: vi.fn(async () => ({ quests: { key: "quests", label: "Quests completed", value: 5, display: "5", asOf: null } })),
    });
    const facts = await reader.read();
    expect(facts).toEqual(unknownFacts(LINKS_OFF));
    expect(facts.numbers).toEqual([]);
    expect(isFullyKnown(facts)).toBe(false);
    expect(deps.readCircleSwitch).not.toHaveBeenCalled();
    expect(deps.readCampaignCounts).not.toHaveBeenCalled();
  });

  it("a handle that cannot be had leaves the two series standing", async () => {
    const { reader } = make({ getDb: vi.fn(async () => Promise.reject(new Error("no handle"))) });
    const facts = await reader.read();
    expect(facts.circle).toEqual({ known: false });
    expect(facts.campaigns).toEqual({ known: false });
    expect(facts.series).toEqual({ known: true, season2Paused: false, openAccessPaused: false });
  });

  it("a failed read of the Circle's switch leaves the series and the campaigns standing", async () => {
    const { reader } = make({
      readLiveSessions: vi.fn(async () => ({ pause: { season2: true, open_access: true } })),
      readCircleSwitch: vi.fn(async () => Promise.reject(new Error("settings"))),
      readCampaignCounts: vi.fn(async () => [{ isDemo: 1, status: "active", n: 4 }]),
    });
    const facts = await reader.read();
    expect(facts.circle).toEqual({ known: false });
    expect(facts.series).toEqual({ known: true, season2Paused: true, openAccessPaused: true });
    expect(campaignState(facts.campaigns)).toBe("examples");
  });

  it("a failed campaign read leaves the switches standing", async () => {
    const { reader } = make({
      readCircleSwitch: vi.fn(async () => [{ value: "1" }]),
      readCampaignCounts: vi.fn(async () => Promise.reject(new Error("campaigns"))),
    });
    const facts = await reader.read();
    expect(facts.campaigns).toEqual({ known: false });
    expect(facts.circle).toEqual({ known: true, paused: true });
    expect(facts.series.known).toBe(true);
  });

  it("rows that are no rows are unknown, and a reader that throws at once rejects nothing", async () => {
    const { reader } = make({
      readLiveSessions: vi.fn(async () => ({ pause: null })),
      readCircleSwitch: vi.fn(async () => "nothing" as unknown as CircleRow[]),
      readCampaignCounts: vi.fn(() => {
        throw new Error("thrown before any promise");
      }),
      villageOsLinks: vi.fn(() => {
        throw new Error("no links");
      }),
    });
    expect(await reader.read()).toEqual(unknownFacts(LINKS_OFF));
  });
});

describe("campaigns", () => {
  const COUNTS: Array<[string, CountRow[], string, boolean]> = [
    ["none", [], "none", false],
    ["active examples", [{ isDemo: 1, status: "active", n: 4 }], "examples", false],
    ["one active real", [{ isDemo: 0, status: "active", n: 1 }], "real", true],
    [
      "one of each",
      [
        { isDemo: 1, status: "active", n: 4 },
        { isDemo: 0, status: "active", n: 1 },
      ],
      "real-and-examples",
      true,
    ],
    [
      "a completed real beside active examples",
      [
        { isDemo: 1, status: "active", n: 4 },
        { isDemo: 0, status: "completed", n: 1 },
      ],
      "real-and-examples",
      false,
    ],
    ["a completed real alone", [{ isDemo: 0, status: "completed", n: 1 }], "real", false],
  ];
  it.each(COUNTS)("tells examples from real campaigns: %s", async (_name, rows, state, realOpen) => {
    const { reader } = make({ readCampaignCounts: vi.fn(async () => rows) });
    const { campaigns } = await reader.read();
    expect(campaignState(campaigns)).toBe(state);
    expect(campaigns.known && campaigns.realOpen).toBe(realOpen);
  });

  it("a count that comes back as a string still counts", async () => {
    const two = make({ readCampaignCounts: vi.fn(async () => [{ isDemo: 0, status: "active", n: "2" }]) });
    expect((await two.reader.read()).campaigns).toEqual({ known: true, examples: false, real: true, realOpen: true });
    const zero = make({ readCampaignCounts: vi.fn(async () => [{ isDemo: 0, status: "active", n: "0" }]) });
    expect((await zero.reader.read()).campaigns).toEqual({ known: true, examples: false, real: false, realOpen: false });
  });

  it("a count row with no example flag is unknown, never an example and never real", async () => {
    const { reader } = make({
      readCampaignCounts: vi.fn(async () => [{ status: "active", n: 3 } as unknown as CountRow]),
    });
    expect((await reader.read()).campaigns).toEqual({ known: false });
  });

  it("names each state", () => {
    expect(campaignState({ known: false })).toBe("unknown");
    expect(campaignState({ known: true, examples: false, real: false, realOpen: false })).toBe("none");
    expect(campaignState({ known: true, examples: true, real: false, realOpen: false })).toBe("examples");
    expect(campaignState({ known: true, examples: false, real: true, realOpen: true })).toBe("real");
    expect(campaignState({ known: true, examples: true, real: true, realOpen: false })).toBe("real-and-examples");
  });
});

describe("the cap on this reader's own parts", () => {
  it("a slow part answers at the cap and the rest stands", async () => {
    const { deps, reader } = make({
      readCircleSwitch: vi.fn(NEVER),
      readCampaignCounts: vi.fn(async () => [{ isDemo: 1, status: "active", n: 4 }]),
    });
    const first = reader.read();
    expect((await withoutWaiting(first)).answered).toBe(false);
    await vi.advanceTimersByTimeAsync(READ_CAP_MS - 1);
    expect((await withoutWaiting(first)).answered).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const facts = await first;
    expect(facts.circle).toEqual({ known: false });
    expect(campaignState(facts.campaigns)).toBe("examples");
    expect(facts.series.known).toBe(true);

    await vi.advanceTimersByTimeAsync(5_000);
    const second = await withoutWaiting(reader.read());
    expect(second.answered).toBe(true);
    expect(second.facts).toBe(facts);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(1);
    expect(deps.readCampaignCounts).toHaveBeenCalledTimes(1);
  });

  it("a part that lands late fills the slot", async () => {
    const circle = deferred<CircleRow[]>();
    const { deps, reader } = make({ readCircleSwitch: vi.fn(() => circle.promise) });
    const first = reader.read();
    await vi.advanceTimersByTimeAsync(READ_CAP_MS);
    expect((await first).circle).toEqual({ known: false });

    await vi.advanceTimersByTimeAsync(500);
    circle.resolve([{ value: "1" }]);
    await vi.advanceTimersByTimeAsync(0);
    const next = await reader.read();
    expect(next.circle).toEqual({ known: true, paused: true });
    expect(isFullyKnown(next)).toBe(true);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(1);

    // The hold still counts from the start of the read, not from the late part.
    await vi.advanceTimersByTimeAsync(KNOWN_HOLD_MS - 2_000 - 1);
    await reader.read();
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    void reader.read();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(2);
  });

  it("a wave that never ends is given up", async () => {
    const old = deferred<CircleRow[]>();
    let waves = 0;
    const { deps, reader } = make({
      readCircleSwitch: vi.fn(() => (++waves === 1 ? old.promise : Promise.resolve([{ value: "1" }]))),
    });
    const first = reader.read();
    await vi.advanceTimersByTimeAsync(READ_CAP_MS);
    expect(isFullyKnown(await first)).toBe(false);

    await vi.advanceTimersByTimeAsync(UNKNOWN_HOLD_MS);
    await reader.read();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(2);
    const fresh = await reader.read();
    expect(fresh.circle).toEqual({ known: true, paused: true });

    old.resolve([{ value: "0" }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(await reader.read()).toBe(fresh);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(2);
  });

  it("while the answer stays unknown, later callers do not wait", async () => {
    let hangs = false;
    const failing = () => (hangs ? NEVER() : Promise.reject(new Error("not read")));
    const { deps, reader } = make({ readCircleSwitch: vi.fn(failing), readCampaignCounts: vi.fn(failing) });
    const first = await reader.read();
    expect(first.circle).toEqual({ known: false });
    expect(first.campaigns).toEqual({ known: false });

    hangs = true;
    await vi.advanceTimersByTimeAsync(UNKNOWN_HOLD_MS + 1_000);
    const later = await withoutWaiting(reader.read());
    expect(later.answered).toBe(true);
    expect(later.facts).toBe(first);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(2);

    // Someone who arrives while that wave runs shares it, and does not wait either.
    const beside = await withoutWaiting(reader.read());
    expect(beside.answered).toBe(true);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(2);
  });

  it("an answer with an unknown part that is over a minute old counts as none", async () => {
    let hangs = false;
    const failing = () => (hangs ? NEVER() : Promise.reject(new Error("not read")));
    const { reader } = make({ readCircleSwitch: vi.fn(failing), readCampaignCounts: vi.fn(failing) });
    await reader.read();

    hangs = true;
    await vi.advanceTimersByTimeAsync(KNOWN_HOLD_MS);
    const late = reader.read();
    expect((await withoutWaiting(late)).answered).toBe(false);
    await vi.advanceTimersByTimeAsync(READ_CAP_MS);
    const facts = await late;
    expect(facts.circle).toEqual({ known: false });
    expect(facts.campaigns).toEqual({ known: false });
  });
});

describe("the hold on this reader's own parts", () => {
  it("holds a good read for a minute", async () => {
    const { deps, reader } = make();
    const first = await reader.read();
    expect(isFullyKnown(first)).toBe(true);
    await vi.advanceTimersByTimeAsync(59_000);
    expect(await reader.read()).toBe(first);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_000);
    const third = await reader.read();
    expect(third).not.toBe(first);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(2);
    expect(deps.readCampaignCounts).toHaveBeenCalledTimes(2);
  });

  it("holds an unknown read for ten seconds only", async () => {
    const { deps, reader } = make({ getDb: vi.fn(async () => null) });
    await reader.read();
    await vi.advanceTimersByTimeAsync(9_000);
    await reader.read();
    expect(deps.getDb).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_000);
    await reader.read();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.getDb).toHaveBeenCalledTimes(2);
  });

  it("shares one read between requests that arrive together", async () => {
    const { deps, reader } = make();
    const [a, b] = await Promise.all([reader.read(), reader.read()]);
    expect(a).toBe(b);
    expect(deps.getDb).toHaveBeenCalledTimes(1);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(1);
    expect(deps.readCampaignCounts).toHaveBeenCalledTimes(1);
    expect(deps.readMetrics).toHaveBeenCalledTimes(1);
  });

  it("reset drops the answer, and the next call reads again", async () => {
    const { deps, reader } = make();
    await reader.read();
    reader.reset();
    await reader.read();
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(2);
  });

  it("takes the time it is given", async () => {
    const { deps, reader } = make();
    await reader.read(1_000);
    await reader.read(1_000 + KNOWN_HOLD_MS - 1);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(1);
    await reader.read(1_000 + KNOWN_HOLD_MS);
    expect(deps.readCircleSwitch).toHaveBeenCalledTimes(2);
  });
});

describe("numbers and addresses", () => {
  it("public numbers come sorted by key, and a row with no value is left out", async () => {
    const lineBreak = String.fromCharCode(10);
    const { reader } = make({
      readMetrics: vi.fn(async () => ({
        quests_completed: { key: "quests_completed", label: "Quests completed", value: 1234, display: "1,234", asOf: "2026-12-01" },
        land_projects: { key: "land_projects", label: "Season 2 land projects", value: 14, display: "14", asOf: null },
        hectares: { key: "hectares", label: "Hectares", value: null, display: null, asOf: "2026-12-01" },
        applications: { key: "applications", label: `Applications${lineBreak}received  [so far]`, value: 3, display: " 3 ", asOf: "last week" },
      })),
    });
    const { numbers } = await reader.read();
    expect(numbers).toEqual([
      { key: "applications", label: "Applications received so far", display: "3", asOf: null },
      { key: "land_projects", label: "Season 2 land projects", display: "14", asOf: null },
      { key: "quests_completed", label: "Quests completed", display: "1,234", asOf: "2026-12-01" },
    ]);
    expect(JSON.stringify(numbers)).not.toContain("Hectares");
    expect(JSON.stringify(numbers)).not.toContain("null,");
  });

  it("numbers that were not read are none, and the rest stands", async () => {
    const { reader } = make({ readMetrics: vi.fn(async () => Promise.reject(new Error("metrics"))) });
    const facts = await reader.read();
    expect(facts.numbers).toEqual([]);
    expect(isFullyKnown(facts)).toBe(true);
  });

  it("the Village OS addresses are null while the switch is off", async () => {
    const linksFor = (villageOsShowRepo: boolean) => () => {
      const flags = villageOsOfferFlags({ villageOsShowRepo, villageOsMembershipUrl: "" });
      return { repoUrl: flags.repoUrl, setupPromptUrl: flags.setupPromptUrl, guideUrl: flags.guideUrl, starterKitUrl: flags.starterKitUrl };
    };
    const off = make({ villageOsLinks: vi.fn(linksFor(false)) });
    expect((await off.reader.read()).villageOs).toEqual(LINKS_OFF);
    const on = make({ villageOsLinks: vi.fn(async () => linksFor(true)()) });
    expect((await on.reader.read()).villageOs).toEqual({
      repoUrl: VILLAGE_OS_REPO_URL,
      setupPromptUrl: VILLAGE_OS_SETUP_PROMPT_URL,
      guideUrl: VILLAGE_OS_GUIDE_URL,
      starterKitUrl: VILLAGE_OS_STARTER_KIT_URL,
    });
  });

  it("an address the page would not link is left out, and without the code link none is given", async () => {
    const plain = make({
      villageOsLinks: vi.fn(() => ({
        repoUrl: VILLAGE_OS_REPO_URL,
        setupPromptUrl: "http://example.invalid/setup",
        guideUrl: "no address at all",
        starterKitUrl: VILLAGE_OS_STARTER_KIT_URL,
      })),
    });
    expect((await plain.reader.read()).villageOs).toEqual({
      repoUrl: VILLAGE_OS_REPO_URL,
      setupPromptUrl: null,
      guideUrl: null,
      starterKitUrl: VILLAGE_OS_STARTER_KIT_URL,
    });
    const noCode = make({
      villageOsLinks: vi.fn(() => ({ ...LINKS_OFF, guideUrl: VILLAGE_OS_GUIDE_URL, starterKitUrl: VILLAGE_OS_STARTER_KIT_URL })),
    });
    expect((await noCode.reader.read()).villageOs).toEqual(LINKS_OFF);
  });
});

describe("the log", () => {
  it("logs a change of state, once", async () => {
    let reads = true;
    const { deps, reader } = make({ getDb: vi.fn(async () => (reads ? DB : null)) });
    reads = false;
    await reader.read();
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(20_000);
      await reader.read();
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(deps.log).toHaveBeenCalledTimes(1);
    expect(deps.log).toHaveBeenLastCalledWith("live facts: not read: the Circle's switch, the campaign counts");

    reads = true;
    await vi.advanceTimersByTimeAsync(20_000);
    await reader.read();
    await vi.advanceTimersByTimeAsync(0);
    expect(isFullyKnown(await reader.read())).toBe(true);
    expect(deps.log).toHaveBeenCalledTimes(2);
    expect(deps.log).toHaveBeenLastCalledWith("live facts: every part was read again");
  });

  it("names the shared reading when that is the part with no answer", async () => {
    const { deps, reader } = make({ readLiveSessions: vi.fn(async () => ({ pause: null })) });
    await reader.read();
    expect(deps.log).toHaveBeenCalledTimes(1);
    expect(deps.log).toHaveBeenLastCalledWith("live facts: not read: the Season 2 and Open Access switches");
  });

  it("a first read that goes well logs nothing", async () => {
    const { deps, reader } = make();
    await reader.read();
    expect(deps.log).not.toHaveBeenCalled();
  });
});

describe("unknown facts", () => {
  it("every part reads as unknown, with no number and no address", () => {
    const facts = unknownFacts();
    expect(facts.series).toEqual({ known: false });
    expect(facts.circle).toEqual({ known: false });
    expect(facts.campaigns).toEqual({ known: false });
    expect(facts.numbers).toEqual([]);
    expect(facts.villageOs).toEqual(LINKS_OFF);
    expect(isFullyKnown(facts)).toBe(false);
  });

  it("fully known takes both series, the Circle and the campaigns, and no number", () => {
    const known: LiveFacts = {
      series: { known: true, season2Paused: true, openAccessPaused: true },
      circle: { known: true, paused: true },
      campaigns: { known: true, examples: true, real: false, realOpen: false },
      numbers: [],
      villageOs: LINKS_OFF,
    };
    expect(isFullyKnown(known)).toBe(true);
    expect(isFullyKnown({ ...known, series: { known: false } })).toBe(false);
    expect(isFullyKnown({ ...known, circle: { known: false } })).toBe(false);
    expect(isFullyKnown({ ...known, campaigns: { known: false } })).toBe(false);
    expect(isFullyKnown(undefined as unknown as LiveFacts)).toBe(false);
  });
});

describe("text an admin or a curator can edit", () => {
  // Built from code points, so this file holds none of these characters itself.
  const at = (...codes: number[]) => String.fromCharCode(...codes);
  const LINE_BREAK = at(10);
  const NEXT_LINE = at(0x85);
  const LINE_SEPARATOR = at(0x2028);
  const PARAGRAPH_SEPARATOR = at(0x2029);
  const ZERO_WIDTH_SPACE = at(0x200b);
  const RIGHT_TO_LEFT_OVERRIDE = at(0x202e);
  const BYTE_ORDER_MARK = at(0xfeff);
  const NULL_CHARACTER = at(0);

  it("comes out as one clean line", () => {
    const edited = [
      "Quests",
      LINE_BREAK,
      "completed",
      NEXT_LINE,
      LINE_SEPARATOR,
      "[this",
      PARAGRAPH_SEPARATOR,
      "year](https://example.invalid)",
      ZERO_WIDTH_SPACE,
      RIGHT_TO_LEFT_OVERRIDE,
      BYTE_ORDER_MARK,
      NULL_CHARACTER,
      "`so far`",
    ].join("");
    const cleaned = oneLine(edited);
    expect(cleaned).toBe("Quests completed this year(https://example.invalid) so far");
    for (const mark of [LINE_BREAK, NEXT_LINE, LINE_SEPARATOR, PARAGRAPH_SEPARATOR, ZERO_WIDTH_SPACE, RIGHT_TO_LEFT_OVERRIDE, BYTE_ORDER_MARK, NULL_CHARACTER]) {
      expect(cleaned.includes(mark)).toBe(false);
    }
    expect(cleaned).not.toContain("](");
    expect(cleaned).not.toMatch(/\s{2,}/);
  });

  it("taking a hidden mark out leaves one space, never two", () => {
    expect(oneLine(`a ${ZERO_WIDTH_SPACE} b`)).toBe("a b");
    expect(oneLine(`a${BYTE_ORDER_MARK}b`)).toBe("ab");
  });

  it("anything that is no string gives nothing, and nothing throws", () => {
    for (const value of [null, undefined, 5, {}, [], true, Symbol("label"), () => "label"]) {
      expect(oneLine(value)).toBe("");
    }
  });

  it("is cut at the length it is given, at 300 characters when given none or a length that is no length", () => {
    const long = "a".repeat(400);
    expect(oneLine(long)).toHaveLength(300);
    expect(oneLine(long, 12)).toHaveLength(12);
    expect(oneLine(long, 0)).toHaveLength(300);
    expect(oneLine(long, Number.NaN)).toHaveLength(300);
    expect(oneLine("one two three", 8)).toBe("one two");
    expect(oneLine("  short  ")).toBe("short");
  });
});
