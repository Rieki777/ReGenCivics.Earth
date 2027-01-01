/**
 * The price of a custom game is one number, in shared/customGamePrice.ts.
 *
 * This draws the three places a person meets it (the page, the application and
 * the waitlist form), reads the words the server serves for the page, and holds
 * all of them to that one file. Then it reads the source of the whole site for
 * a price typed by hand.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COMPANION_FORMS } from "@shared/companions";
import {
  CUSTOM_GAME_PAYMENTS,
  CUSTOM_GAME_PAYMENTS_IN_WORDS,
  CUSTOM_GAME_PAYMENTS_LINE,
  CUSTOM_GAME_PRICE,
  CUSTOM_GAME_PRICE_BUYS,
  CUSTOM_GAME_PRICE_NUMBER,
} from "@shared/customGamePrice";
import { CUSTOM_GAMES_NOTE } from "@shared/machinePages";
import { VILLAGE_OS_OFFER } from "@shared/villageOsOffer";

/** Stands in for every query and mutation: no answer, and nothing sent. */
const trpc = vi.hoisted(() => {
  const any: unknown = new Proxy(function () {}, {
    get: (_target, key) =>
      key === "useQuery" ? () => ({ data: undefined, isLoading: false })
      : key === "useMutation" ? () => ({ mutate() {}, isPending: false })
      : any,
  });
  return any;
});
vi.mock("@/lib/trpc", () => ({ trpc }));
vi.mock("@/components/SEO", () => ({ SEO: ({ description }: { description: string }) => <p data-testid="head">{description}</p>, pageSEO: {} }));
vi.mock("@/components/AnimatedSection", () => ({ AnimatedSection: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
// Sylva's own context is words for a model: kept where the case below can read it.
vi.mock("@/components/companion", () => ({ FormCompanion: (props: Record<string, unknown>) => <pre data-testid="guide">{JSON.stringify(props)}</pre> }));

vi.mock("../../../server/db", () => ({}));
vi.mock("../../../server/lib/team-user", () => ({ jsonLdAuthor: () => ({}), landProjectTeamAttribution: () => null, TEAM_USER_NAME: "" }));
vi.mock("../../../server/lib/livePause", () => ({ livePauseStatus: async () => ({ season2: false, open_access: false }) }));
vi.mock("../../../server/lib/network-feed", () => ({ getNetworkFeed: async () => ({ games: [] }) }));

window.matchMedia = ((media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;

import { CustomGameWaitlistForm } from "../components/CustomGameWaitlistForm";
import { getStaticPageContent } from "../../../server/_core/crawler-content";
import { SHIP_PERSONAS } from "../../../server/lib/ship-personas";
import CustomGames from "./CustomGames";
import CustomGamesApply from "./CustomGamesApply";

const flat = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
const ROOT = resolve(__dirname, "../../..");

afterEach(cleanup);

describe("the price itself", () => {
  it("reads the same in every form, and the three payments make the whole", () => {
    expect(CUSTOM_GAME_PRICE).toMatch(/^\$\d{1,3}(,\d{3})+$/);
    expect(CUSTOM_GAME_PRICE.replace(/\D/g, "")).toBe(CUSTOM_GAME_PRICE_NUMBER);
    expect(CUSTOM_GAME_PAYMENTS.reduce((sum, p) => sum + Number.parseInt(p.pct, 10), 0)).toBe(100);
    // The words and the figures say the same thing, payment by payment.
    const inFigures = CUSTOM_GAME_PAYMENTS_IN_WORDS.replace("half", "50%").replaceAll("a quarter", "25%").replace("first playable draft", "first draft");
    expect(inFigures).toBe(CUSTOM_GAME_PAYMENTS_LINE);
  });

  // The ruling of 1 January 2027. A new price changes this line and that file, and nothing else.
  it("is $20,000, half at kickoff", () => {
    expect([CUSTOM_GAME_PRICE, CUSTOM_GAME_PAYMENTS[0].pct]).toEqual(["$20,000", "50%"]);
  });
});

describe("where a person meets it", () => {
  it("/custom-games: the card, the promise, the description and the structured data", () => {
    const { container, getByTestId } = render(<CustomGames />);
    const card = container.querySelector("#pricing")?.textContent ?? container.textContent;
    expect(flat(card)).toContain(`${CUSTOM_GAME_PRICE}${CUSTOM_GAME_PRICE_BUYS}`);
    expect(flat(card)).toContain(CUSTOM_GAME_PAYMENTS.map((p) => `${p.pct}${p.label}`).join(""));
    expect(flat(container.textContent)).toContain(`The ${CUSTOM_GAME_PRICE} buys the whole thing.`);
    expect(flat(getByTestId("head").textContent)).toContain(`${CUSTOM_GAME_PRICE}, delivered in 3 to 6 months.`);
    const nodes = Array.from(container.querySelectorAll('script[type="application/ld+json"]'), (s) => JSON.parse(s.textContent ?? "{}"));
    const offer = nodes.find((n) => n["@type"] === "Service").offers;
    expect([offer.price, offer.priceCurrency]).toEqual([CUSTOM_GAME_PRICE_NUMBER, "USD"]);
    expect(offer.description).toContain(`Milestone payments: ${CUSTOM_GAME_PAYMENTS_LINE}.`);
  });

  it("/custom-games/apply: the box they tick, and what the guide may tell them", () => {
    const { container, getByTestId } = render(<CustomGamesApply />);
    expect(getByTestId("guide").textContent).toContain(`the build costs ${CUSTOM_GAME_PRICE}, paid in milestones (${CUSTOM_GAME_PAYMENTS_IN_WORDS}).`);
    fireEvent.click(screen.getByRole("button", { name: "I'd rather fill out the form myself" }));
    expect(flat(container.textContent)).toContain(`I understand a custom game is a ${CUSTOM_GAME_PRICE} build, paid in milestones: ${CUSTOM_GAME_PAYMENTS_IN_WORDS}.`);
  });

  it("the waitlist form", () => {
    const { container } = render(<CustomGameWaitlistForm onClose={() => {}} />);
    expect(flat(container.textContent)).toContain(`I understand a Custom Land Game build is ${CUSTOM_GAME_PRICE} USD,`);
  });
});

describe("where a program meets it", () => {
  const served = getStaticPageContent("/custom-games")!.bodyHtml;
  const words = flat(served.match(/<div id="__crawler_content__"[^>]*>([\s\S]*)<\/div>/)![1].replace(/<[^>]+>/g, ""));

  it("the served words say what the pricing card says", () => {
    expect(words).toContain(`${CUSTOM_GAME_PRICE}. ${CUSTOM_GAME_PRICE_BUYS} You pay ${CUSTOM_GAME_PAYMENTS_LINE}.`);
    expect(words.match(/\$\d[\d,]*/g)).toEqual([CUSTOM_GAME_PRICE]);
  });

  it("the offer on /village-os, the line in llms.txt and the intake guide give the same price", () => {
    const guide = [JSON.stringify(COMPANION_FORMS["custom-game-application"]), JSON.stringify(SHIP_PERSONAS.sylva)];
    for (const text of [JSON.stringify(VILLAGE_OS_OFFER.custom), CUSTOM_GAMES_NOTE, ...guide]) {
      const amounts = (text.match(/\$\d[\d,]*\d/g) ?? []) as string[];
      expect(amounts.length, text.slice(0, 80)).toBeGreaterThan(0);
      expect(new Set(amounts)).toEqual(new Set([CUSTOM_GAME_PRICE]));
      // A price for a service: no line calls it an investment.
      expect(text).not.toMatch(/\$20,000 invest/i);
    }
    for (const text of guide) expect(text).toContain(CUSTOM_GAME_PAYMENTS_IN_WORDS);
  });
});

describe("nobody types it", () => {
  const PRICE = /\$\s?20,000|\$20k\b|["'`]20000["'`]/i;
  const ABOUT_A_BUILD = /\b(?:game|build|builds|village|milestones?|kickoff|handoff)\b|price:/i;
  /** A line with the amount and nothing else, as the pricing card had it. */
  const ALONE = /^[\s"'`{(]*\$\s?20(?:,000|k)[\s"'`}),;]*$/i;
  const PARTS = /half at kickoff|\b\d{1,3}%.{0,20}\b(?:kickoff|first (?:playable )?draft|handoff)\b/i;
  const typed = (line: string) =>
    (PRICE.test(line) && ABOUT_A_BUILD.test(line)) || ALONE.test(line.replace(/<[^<>]*>/g, "")) || PARTS.test(line);

  const files = ["client/src", "server", "shared"].flatMap((dir) =>
    (readdirSync(resolve(ROOT, dir), { recursive: true }) as string[])
      .map((name) => `${dir}/${name.replace(/\\/g, "/")}`)
      .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$|node_modules/.test(name) && name !== "shared/customGamePrice.ts"),
  );

  it("the pattern catches the lines that did", () => {
    for (const line of [
      '    price: "20000",',
      "                  The $20,000 buys the whole thing. When we hand your game off,",
      'priceBadge: "A paid build, $20,000",',
      "each one a $20k custom build or a village we host",
      "explain the milestones (half at kickoff, a quarter at first draft, a quarter at handoff)",
      // The pricing card as it was: the amount alone on its line, then a row for each payment.
      "                $20,000",
      "<strong>$20,000</strong>",
      '                  { pct: "50%", label: "at kickoff" },',
      '                  { pct: "25%", label: "at first draft" },',
      '                  { pct: "25%", label: "at handoff" },',
    ]) expect(typed(line), line).toBe(true);
    // A tool's price and a cost on another page are not ours.
    for (const line of ["'Grain Mill': 20000,", "most of the money would come back, and 3% or $20,000 (whichever"]) expect(typed(line), line).toBe(false);
  });

  it("in the whole of client/src, server and shared", () => {
    expect(files.length).toBeGreaterThan(900);
    const found = files.flatMap((file) =>
      readFileSync(resolve(ROOT, file), "utf8").split("\n").flatMap((line, i) => (typed(line) ? [`${file}:${i + 1} ${line.trim().slice(0, 120)}`] : [])),
    );
    expect(found).toEqual([]);
  });
});
