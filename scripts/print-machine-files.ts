/**
 * Prints one of the files the server writes for machines, for a state given
 * by name or as JSON: the hub's llms.txt, the same file as the church's host
 * gets it, and United Planet's llms.txt, robots.txt and sitemap.xml.
 *
 * It reads no database and no network. The live state is whatever it is told,
 * so the same arguments always print the same text. That makes it the way to
 * read a state before it happens, to hand a reviewer the exact text, and to
 * build a file again from the site's public answers and compare it with the
 * one that was served.
 *
 * Usage, from the repository root:
 *   pnpm exec tsx --tsconfig tsconfig.json scripts/print-machine-files.ts <file> [options]
 *
 *   <file>           hub-llms | core-llms | up-llms | up-robots | up-sitemap
 *   --state <name>   a named state of the live facts (see --list). Default: all-paused
 *   --facts <json>   the live facts as JSON, in place of a named state
 *   --day <day>      the UTC day of the render, as YYYY-MM-DD. Default: today
 *   --words <json>   words United Planet's editors changed, by key (up-llms only)
 *   --out <path>     write the text to this file. Default: print it
 *   --list           print the named states and stop
 *
 * The live facts have the shape of LiveFacts in server/lib/liveFacts.ts. A
 * part that is left out reads as not read, as it does on the server.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { UpWords } from "../shared/upWords";
import {
  VILLAGE_OS_GUIDE_URL,
  VILLAGE_OS_REPO_URL,
  VILLAGE_OS_SETUP_PROMPT_URL,
  VILLAGE_OS_STARTER_KIT_URL,
} from "../shared/villageOsOffer";
import { unknownFacts, type LiveFacts, type VillageOsLinks } from "../server/lib/liveFacts";
import { renderHubLlms } from "../server/lib/llmsHub";
import { renderUpLlms, renderUpRobots, renderUpSitemap } from "../server/lib/upMachineFiles";

export const MACHINE_FILES = ["hub-llms", "core-llms", "up-llms", "up-robots", "up-sitemap"] as const;
export type MachineFile = (typeof MACHINE_FILES)[number];

const CODE_LINK_OFF: VillageOsLinks = { repoUrl: null, setupPromptUrl: null, guideUrl: null, starterKitUrl: null };
const CODE_LINK_ON: VillageOsLinks = {
  repoUrl: VILLAGE_OS_REPO_URL,
  setupPromptUrl: VILLAGE_OS_SETUP_PROMPT_URL,
  guideUrl: VILLAGE_OS_GUIDE_URL,
  starterKitUrl: VILLAGE_OS_STARTER_KIT_URL,
};

const ALL_PAUSED: LiveFacts = {
  series: { known: true, season2Paused: true, openAccessPaused: true },
  circle: { known: true, paused: true },
  campaigns: { known: true, examples: true, real: false, realOpen: false },
  numbers: [],
  villageOs: CODE_LINK_OFF,
};
const from = (over: Partial<LiveFacts>): LiveFacts => ({ ...ALL_PAUSED, ...over });

/** Live facts by name. Each differs from the first in the one way its name says. */
export const NAMED_STATES: Record<string, { what: string; facts: LiveFacts }> = {
  "all-paused": {
    what: "Season 2, the Open Access calls and the Circle paused, example campaigns only, no number, the code link off",
    facts: ALL_PAUSED,
  },
  "season2-running": {
    what: "Season 2's switch reads off",
    facts: from({ series: { known: true, season2Paused: false, openAccessPaused: true } }),
  },
  "circle-running": {
    what: "the Circle's switch reads off",
    facts: from({ circle: { known: true, paused: false } }),
  },
  "all-running": {
    what: "all three switches read off",
    facts: from({ series: { known: true, season2Paused: false, openAccessPaused: false }, circle: { known: true, paused: false } }),
  },
  "real-and-examples": {
    what: "a real campaign is open beside the examples",
    facts: from({ campaigns: { known: true, examples: true, real: true, realOpen: true } }),
  },
  "real-only": {
    what: "a real campaign is open and no example is public",
    facts: from({ campaigns: { known: true, examples: false, real: true, realOpen: true } }),
  },
  "real-completed": {
    what: "a real campaign has completed, beside the examples",
    facts: from({ campaigns: { known: true, examples: true, real: true, realOpen: false } }),
  },
  "no-campaign": {
    what: "no campaign is public",
    facts: from({ campaigns: { known: true, examples: false, real: false, realOpen: false } }),
  },
  "code-link-on": {
    what: "the Village OS code link is on",
    facts: from({ villageOs: CODE_LINK_ON }),
  },
  "nothing-read": {
    what: "no part of the live state was read",
    facts: unknownFacts(),
  },
};

export type MachineFileOptions = {
  /** The live facts, for the hub's file and the church host's. Default: the state "all-paused". */
  facts?: LiveFacts;
  /** The moment of the render. Only its UTC day is printed. Default: now. */
  now?: Date;
  /** Words United Planet's editors changed, for United Planet's llms.txt. */
  words?: UpWords;
};

/** The text of one file, as the server writes it for these facts on this day. */
export function machineFileText(file: MachineFile, options: MachineFileOptions = {}): string {
  const facts = options.facts ?? ALL_PAUSED;
  const now = options.now ?? new Date();
  switch (file) {
    case "hub-llms":
      return renderHubLlms(facts, now);
    case "core-llms":
      return renderHubLlms(facts, now, { namesPeople: false });
    case "up-llms":
      return renderUpLlms(options.words);
    case "up-robots":
      return renderUpRobots();
    case "up-sitemap":
      return renderUpSitemap();
  }
}

// ── The command line ─────────────────────────────────────────────────────────

const USAGE = [
  "Usage: pnpm exec tsx --tsconfig tsconfig.json scripts/print-machine-files.ts <file> [options]",
  `  <file>           ${MACHINE_FILES.join(" | ")}`,
  "  --state <name>   a named state of the live facts (see --list). Default: all-paused",
  "  --facts <json>   the live facts as JSON, in place of a named state",
  "  --day <day>      the UTC day of the render, as YYYY-MM-DD. Default: today",
  "  --words <json>   words United Planet's editors changed, by key (up-llms only)",
  "  --out <path>     write the text to this file. Default: print it",
  "  --list           print the named states and stop",
].join("\n");

class UsageError extends Error {}

const isMachineFile = (name: string): name is MachineFile => (MACHINE_FILES as readonly string[]).includes(name);

/** A JSON object given on the command line, or a usage error that says which option it came with. */
function objectFrom(option: string, json: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new UsageError(`${option} takes JSON, and this is none: ${json}`);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new UsageError(`${option} takes a JSON object`);
  return value as Record<string, unknown>;
}

type Asked = { list: boolean; file: MachineFile | null; options: MachineFileOptions; out: string | null };

function read(args: readonly string[]): Asked {
  const asked: Asked = { list: false, file: null, options: {}, out: null };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--list") {
      asked.list = true;
      continue;
    }
    if (arg.startsWith("--")) {
      const value = args[i + 1];
      if (value === undefined) throw new UsageError(`${arg} needs a value`);
      i += 1;
      if (arg === "--state") {
        const named = NAMED_STATES[value];
        if (!named) throw new UsageError(`No state is named ${value}. The names: ${Object.keys(NAMED_STATES).join(", ")}`);
        asked.options.facts = named.facts;
      } else if (arg === "--facts") {
        // Taken as it comes: the generator reads a part that is missing or malformed as not read.
        asked.options.facts = objectFrom(arg, value) as unknown as LiveFacts;
      } else if (arg === "--day") {
        const now = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(Number.NaN);
        if (Number.isNaN(now.getTime())) throw new UsageError(`--day takes a day as YYYY-MM-DD, and this is none: ${value}`);
        asked.options.now = now;
      } else if (arg === "--words") {
        const words: Record<string, string> = {};
        for (const [key, text] of Object.entries(objectFrom(arg, value))) if (typeof text === "string") words[key] = text;
        asked.options.words = words;
      } else if (arg === "--out") {
        asked.out = value;
      } else {
        throw new UsageError(`No option is called ${arg}`);
      }
      continue;
    }
    if (asked.file) throw new UsageError(`One file at a time: ${asked.file}, then ${arg}`);
    if (!isMachineFile(arg)) throw new UsageError(`No file is called ${arg}`);
    asked.file = arg;
  }
  return asked;
}

function main(args: readonly string[]): number {
  let asked: Asked;
  try {
    asked = read(args);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    process.stderr.write(`${err.message}\n\n${USAGE}\n`);
    return 2;
  }
  if (asked.list) {
    for (const [name, state] of Object.entries(NAMED_STATES)) process.stdout.write(`${name}: ${state.what}\n`);
    return 0;
  }
  if (!asked.file) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const text = machineFileText(asked.file, asked.options);
  if (asked.out) writeFileSync(asked.out, text);
  else process.stdout.write(text);
  return 0;
}

/** True when this file is the program that was started, and false when another module imports it. */
function startedDirectly(): boolean {
  const started = process.argv[1];
  if (!started) return false;
  const same = (a: string, b: string) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
  return same(path.resolve(started), fileURLToPath(import.meta.url));
}

if (startedDirectly()) process.exitCode = main(process.argv.slice(2));
