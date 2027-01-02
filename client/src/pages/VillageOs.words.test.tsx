/**
 * /village-os: the words the server serves, held against the page a signed-out
 * visitor sees.
 *
 * The server builds its words for a reader without JavaScript from
 * shared/villageOsOffer.ts, the module this page reads
 * (server/_core/crawler-content.ts). This draws the real page in each state of
 * its two switches, opens every folded note so all of its words are on the
 * screen, and holds the served words to it:
 *
 *   - every sentence the server serves is a sentence the page shows, in the
 *     page's order and no more often;
 *   - every link the server serves is a link the page shows, and the four that
 *     point into the repository are served only when the page shows them;
 *   - every amount the page states is in the served words, and no other;
 *   - the sentences the module holds back stay on the page and out of the
 *     served words.
 *
 * So the served words can leave a sentence of the page out, and they can never
 * say something the page does not.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  AMORA_VILLAGE_URL,
  CORE_DONATE_PAGE_URL,
  VILLAGE_OS_GUIDE_URL,
  VILLAGE_OS_HEAD,
  VILLAGE_OS_HELD_BACK,
  VILLAGE_OS_HOST_PATH,
  VILLAGE_OS_OFFER,
  VILLAGE_OS_REPO_URL,
  VILLAGE_OS_SETUP_PROMPT_URL,
  VILLAGE_OS_STARTER_KIT_URL,
} from "@shared/villageOsOffer";

type Flags = {
  showRepo: boolean;
  repoUrl: string | null;
  starterKitUrl: string | null;
  guideUrl: string | null;
  setupPromptUrl: string | null;
  membershipUrl: string | null;
};

const offerQuery = vi.fn((): { data: Flags | undefined; isLoading: boolean } => ({ data: undefined, isLoading: false }));
/** The pause switches as the page asks for them. No answer until a case gives one. */
const pauseQuery = vi.fn((): { data?: { season2: boolean; open_access: boolean }; isLoading: boolean } => ({ data: undefined, isLoading: false }));

vi.mock("@/lib/trpc", () => ({
  trpc: {
    villageOs: {
      // No prompt text: with the switch on, the page links to the setup guide's own page.
      setupPrompt: { useQuery: () => ({ data: { text: null }, isLoading: false }) },
      offer: { useQuery: () => offerQuery() },
    },
    churchDonations: {
      zeffyEnabled: { useQuery: () => ({ data: { enabled: false, embedUrl: null }, isLoading: false }) },
    },
    events: { livePause: { useQuery: () => pauseQuery() } },
  },
}));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/PageWrapper", () => ({
  PageWrapper: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/AnimatedSection", () => ({
  AnimatedSection: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("wouter", () => ({
  Link: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));

// The server module is read for its Village OS words only. Nothing here asks
// a database or another site, so the parts that would are stood in for.
vi.mock("../../../server/db", () => ({}));
vi.mock("../../../server/lib/team-user", () => ({
  jsonLdAuthor: () => ({}),
  landProjectTeamAttribution: () => null,
  TEAM_USER_NAME: "",
}));
vi.mock("../../../server/lib/livePause", () => ({ livePauseStatus: async () => ({ season2: false, open_access: false }) }));
vi.mock("../../../server/lib/network-feed", () => ({ getNetworkFeed: async () => ({ games: [] }) }));

import VillageOs from "./VillageOs";
import { villageOsContent } from "../../../server/_core/crawler-content";

const o = VILLAGE_OS_OFFER;

const CLOSED: Flags = { showRepo: false, repoUrl: null, starterKitUrl: null, guideUrl: null, setupPromptUrl: null, membershipUrl: null };
const CODE_OPEN: Flags = {
  showRepo: true,
  repoUrl: VILLAGE_OS_REPO_URL,
  starterKitUrl: VILLAGE_OS_STARTER_KIT_URL,
  guideUrl: VILLAGE_OS_GUIDE_URL,
  setupPromptUrl: VILLAGE_OS_SETUP_PROMPT_URL,
  membershipUrl: null,
};
const STATES: [string, Flags][] = [
  ["both switches off", CLOSED],
  ["the code link on", CODE_OPEN],
  ["the membership link on", { ...CLOSED, membershipUrl: CORE_DONATE_PAGE_URL }],
  ["both switches on", { ...CODE_OPEN, membershipUrl: CORE_DONATE_PAGE_URL }],
];

/** The four addresses the code link switch opens. */
const REPO_LINKS = [VILLAGE_OS_SETUP_PROMPT_URL, VILLAGE_OS_STARTER_KIT_URL, VILLAGE_OS_GUIDE_URL, VILLAGE_OS_REPO_URL];

const flat = (text: string) => text.replace(/\s+/g, " ").trim();

/** The page as a signed-out visitor can read it: drawn, with every folded note opened. */
async function drawPage(flags: Flags): Promise<{ text: string; links: string[] }> {
  offerQuery.mockReturnValue({ data: flags, isLoading: false });
  render(<VillageOs />);
  const user = userEvent.setup();
  for (const toggle of screen.getAllByRole("button", { name: /Open the notes/ })) await user.click(toggle);
  await user.click(screen.getByRole("button", { name: o.fieldGuide.open }));
  return {
    text: flat(document.body.textContent ?? ""),
    links: Array.from(document.querySelectorAll("a[href]"), (a) => a.getAttribute("href") ?? ""),
  };
}

/** The served words: each run of text between two tags, and each link's address. */
function servedWords(flags: Flags): { pieces: string[]; links: string[]; text: string } {
  const html = villageOsContent(flags).bodyHtml.match(/<div id="__crawler_content__"[^>]*>([\s\S]*)<\/div>/)?.[1] ?? "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  const pieces: string[] = [];
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const piece = flat(node.textContent ?? "");
    if (piece) pieces.push(piece);
  }
  return {
    pieces,
    links: Array.from(doc.querySelectorAll("a[href]"), (a) => a.getAttribute("href") ?? ""),
    text: flat(doc.body.textContent ?? ""),
  };
}

/** A served piece is on the page as written, or without the full stop the server closes a label with. */
const onPage = (page: string, piece: string) => page.includes(piece) || page.includes(piece.replace(/\.$/, ""));

/** Every amount of money a text states. */
const amounts = (text: string) => Array.from(new Set(text.match(/[$£€]\s?\d[\d,.]*\d|[$£€]\s?\d/g) ?? [])).sort();

afterEach(() => {
  cleanup();
  pauseQuery.mockReturnValue({ data: undefined, isLoading: false });
});

describe.each(STATES)("/village-os served words against the page, with %s", (_state, flags) => {
  it("serves no sentence the page does not show", async () => {
    const page = await drawPage(flags);
    const served = servedWords(flags);
    expect(served.pieces.length).toBeGreaterThan(30);
    const added = served.pieces.filter((piece) => !onPage(page.text, piece));
    expect(added).toEqual([]);
    // Each stands after the one before it, so a repeat or a shuffle finds no place.
    let at = 0;
    for (const piece of served.pieces) {
      const words = page.text.indexOf(piece, at) < 0 ? piece.replace(/\.$/, "") : piece;
      const found = page.text.indexOf(words, at);
      expect(found, piece).toBeGreaterThanOrEqual(at);
      at = found + words.length;
    }
  });

  it("serves no link the page does not show, and follows the code link switch", async () => {
    const page = await drawPage(flags);
    const served = servedWords(flags);
    expect(served.links).toContain(AMORA_VILLAGE_URL);
    expect(served.links).toContain(VILLAGE_OS_HOST_PATH);
    for (const href of served.links) expect(page.links, href).toContain(href);
    // The four addresses the switch opens are served exactly when the page shows them.
    for (const href of REPO_LINKS) {
      expect(page.links.includes(href), href).toBe(flags.showRepo);
      expect(served.links.includes(href), href).toBe(flags.showRepo);
    }
    if (!flags.showRepo) expect(served.text).not.toMatch(/github|\.zip\b/i);
  });

  it("speaks of the setup guide only when it links one, while the page shows its note in both states", async () => {
    const page = await drawPage(flags);
    const served = servedWords(flags);
    const note = o.self.lines[1];
    expect(note).toMatch(/^Give the setup guide to an AI assistant/);
    expect(page.text).toContain(note);
    expect(served.text.includes(note)).toBe(flags.showRepo);
    expect(/setup guide/i.test(served.text)).toBe(flags.showRepo);
    expect(served.links.includes(VILLAGE_OS_SETUP_PROMPT_URL)).toBe(flags.showRepo);
  });

  it("states every amount the page states, and no other", async () => {
    const page = await drawPage(flags);
    const served = servedWords(flags);
    expect(amounts(page.text)).toEqual(["$20,000"]);
    expect(amounts(served.text)).toEqual(amounts(page.text));
    // Each way to start reads with the tag or the price its card shows.
    for (const card of [o.self, o.hosted, o.custom]) {
      const badge = "priceBadge" in card ? card.priceBadge : card.tag;
      expect(page.text, card.title).toContain(badge);
      expect(served.text, card.title).toContain(badge);
    }
  });

  it("leaves the held-back sentences on the page and out of the served words", async () => {
    const page = await drawPage(flags);
    const served = servedWords(flags);
    for (const line of Object.values(VILLAGE_OS_HELD_BACK).flat()) {
      expect(served.text, line).not.toContain(line);
      // The page shows each one. The line about the code opening soon shows while the code link is off.
      const shown = line === o.selfPending ? !flags.showRepo : true;
      expect(page.text.includes(line), line).toBe(shown);
    }
  });

  it("serves nothing about membership, whichever way the page's membership switch is set", async () => {
    const page = await drawPage(flags);
    const served = servedWords(flags);
    const membershipOn = flags.membershipUrl !== null;
    expect(page.text.includes(o.circle.lines[1])).toBe(membershipOn);
    expect(page.links.includes(CORE_DONATE_PAGE_URL)).toBe(true);
    expect(served.text).not.toContain(o.circle.lines[1]);
    expect(served.text).not.toContain(o.circle.button);
    expect(served.links).not.toContain(CORE_DONATE_PAGE_URL);
  });
});

describe("/village-os served words and the weekly calls", () => {
  const WEEKLY = o.circle.lines[3];
  const answers: [string, { season2: boolean; open_access: boolean } | undefined][] = [
    ["no answer from the switches", undefined],
    ["the calls running", { season2: false, open_access: false }],
    ["every call paused", { season2: true, open_access: true }],
  ];

  it("the page's weekly line is the one about meeting each week", () => {
    expect(WEEKLY).toMatch(/^Each week, Game Creators meet/);
    expect(o.circle.paused).toMatch(/on pause/);
  });

  it.each(answers)("with %s, the served words promise no weekly call and say nothing the page does not", async (_name, pause) => {
    for (const [, flags] of STATES) {
      pauseQuery.mockReturnValue({ data: pause, isLoading: false });
      const page = await drawPage(flags);
      const served = servedWords(flags);
      // The page says one of the two lines, by the switches. The served words say neither.
      const resting = !!pause && pause.season2 && pause.open_access;
      expect(page.text.includes(o.circle.paused)).toBe(resting);
      expect(page.text.includes(WEEKLY)).toBe(!resting);
      expect(served.text).not.toContain(WEEKLY);
      expect(served.text).not.toContain(o.circle.paused);
      expect(served.text).not.toMatch(/each week|weekly|join the call|on pause/i);
      expect(served.pieces.filter((piece) => !onPage(page.text, piece))).toEqual([]);
      cleanup();
    }
  });
});
