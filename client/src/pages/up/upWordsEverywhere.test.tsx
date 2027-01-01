/**
 * Every place that shows a piece an editor can change shows the editor's words
 * (ADR-93). Each piece is marked, each page that shows any is drawn, and none
 * of the words in the code may be left over. A page that reads a Quest or a
 * League past questInWords or leagueInWords fails here, and so does a piece on
 * the list that no page reads.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UP_LEAGUE_KEYS, UP_QUESTS } from "@shared/upGame";
import { UP_ROUTE_PATTERNS } from "@shared/upRoutes";
import { pageWord, UP_COUNCIL_WAYS, UP_PAGE_KEYS, UP_PAGES, type UpPageWordKey } from "@shared/upPageWords";
import { UP_WORD_FIELDS } from "@shared/upWordFields";
import { questOpeningKey, type UpWords } from "@shared/upWords";
import { getUpPageContent } from "../../../../server/_core/up-crawler";
import { upFirstPaintHtml } from "../../../../server/_core/up-first-paint";

vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: false, loading: false, user: null }) }));
vi.mock("@/lib/upPrivateLink", () => ({ readUpPrivateLink: () => "a-private-link", forgetUpPrivateLink: () => {} }));
const PACK = { questSlug: "regenerative-living", organisation: "Example Homes", intro: null, currency: "EUR", lines: [{ label: "A line", amount: 10, note: null }], version: "v1" };
vi.mock("@/lib/trpc", () => {
  const query = (data: unknown) => ({ useQuery: () => ({ data, isLoading: false, isFetching: false, isPaused: false, errorUpdateCount: 0, refetch: () => {} }) });
  const quiet = { useMutation: () => ({ mutate: () => {}, isPending: false }) };
  return {
    trpc: {
      useUtils: () => ({ upGame: { overview: {}, me: {}, upgrade: {} } }),
      upGame: { overview: query({ upgrades: [], score: {} }), me: query(undefined), signal: quiet, unsignal: quiet, joinQuest: quiet, leaveQuest: quiet },
      upCouncil: {
        standForward: quiet, standBehind: quiet, standBack: quiet, recommend: quiet,
        council: query({ members: [], bioregional: [], standing: [], places: [{ id: 1, name: "Cascadia" }], viewer: null }),
        partners: { view: { useMutation: (o: { onSuccess: (p: unknown) => void }) => ({ mutate: () => o.onSuccess(PACK), isPending: false }) }, sendLetter: quiet },
      },
    },
  };
});

import { QuestRing } from "./upOrbit";
import UpCouncil from "./UpCouncil";
import UpEmbassies from "./UpEmbassies";
import UpFooter from "./UpFooter";
import UpGames from "./UpGames";
import UpHome from "./UpHome";
import UpHowItWorks from "./UpHowItWorks";
import UpLeague from "./UpLeague";
import UpPartner from "./UpPartner";
import UpPassport from "./UpPassport";
import UpQuest from "./UpQuest";
import UpQuests from "./UpQuests";
import { UpSignInProvider } from "./upUi";
import { UpWordsProvider } from "./UpWords";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Every piece marked with its own key, so a page shows which it read. */
const marked = Object.fromEntries(UP_WORD_FIELDS.map((f) => [f.key, `[${f.key}]`]));
/** As a page would show them. A page's short pieces ("Stars", "28") are ordinary words in other places too, so only the long ones tell. */
const inCode = UP_WORD_FIELDS.flatMap((f) => {
  if (!f.draft) return [];
  if (!f.page) return [f.draft];
  const words = f.key.startsWith("page.") ? pageWord(f.key as UpPageWordKey) : f.draft;
  return words.length >= 30 ? [words] : [];
});
const textOf = (html: string) => new DOMParser().parseFromString(html, "text/html").body.textContent ?? "";
const leftovers = (text: string) => inCode.filter((words) => text.includes(words));
const shown = (text: string) => UP_WORD_FIELDS.map((f) => f.key).filter((key) => text.includes(`[${key}]`));

/** A page as the app draws it, once its first effects have run. */
async function drawn(path: string, page: ReactElement, words: UpWords = marked): Promise<string> {
  const box = document.createElement("div");
  document.body.append(box);
  const root = createRoot(box);
  const { hook } = memoryLocation({ path });
  await act(async () =>
    root.render(
      <Router hook={hook}>
        <UpSignInProvider>
          <UpWordsProvider value={words}>{page}</UpWordsProvider>
        </UpSignInProvider>
      </Router>,
    ),
  );
  const text = box.textContent ?? "";
  await act(async () => root.unmount());
  box.remove();
  return text;
}

describe("an editor's words, everywhere they show", () => {
  afterEach(() => vi.useRealTimers());

  it("leave none of the words in the code on any page of the app", async () => {
    // A day when the next game is a Quest's own and has no note, so the home page shows that Quest's line.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-05-10T12:00:00Z"));
    const pages: Record<string, ReactElement> = {
      "/": <UpHome />,
      "/quests": <UpQuests />,
      "/partner": <UpPartner />,
      "/games": <UpGames />,
      "/how-it-works": <UpHowItWorks />,
      "/quests/nutritious-food/council": <UpCouncil slug="nutritious-food" />,
      "/embassies": <UpEmbassies />,
      "/passport": <UpPassport />,
      "the footer": <UpFooter />,
      ...Object.fromEntries(UP_LEAGUE_KEYS.map((l) => [`/leagues/${l}`, <UpLeague key={l} league={l} />])),
      ...Object.fromEntries(UP_QUESTS.map((q) => [`/quests/${q.slug}`, <UpQuest key={q.slug} slug={q.slug} />])),
    };
    const seen = new Set<string>();
    for (const [path, page] of Object.entries(pages)) {
      const text = await drawn(path, page);
      expect([path, leftovers(text)]).toEqual([path, []]);
      expect([path, shown(text).length > 0]).toEqual([path, true]);
      shown(text).forEach((key) => seen.add(key));
    }
    // A Quest nobody has told yet shows two pieces that no other page does.
    const { [questOpeningKey("gender-harmony")]: _told, ...untold } = marked;
    shown(await drawn("/quests/gender-harmony", <UpQuest slug="gender-harmony" />, untold)).forEach((key) => seen.add(key));
    // The missions' own heading waits for missions, and the server draws it before any have loaded.
    shown(textOf(upFirstPaintHtml("", "/quests/nutritious-food", { words: marked }) ?? "")).forEach((key) => seen.add(key));
    // And between them they show every piece an editor can change.
    // Apart from a page's share line, and the passport of someone signed in.
    const elsewhere = (key: string) => key.endsWith(".share") || (key.startsWith("page.passport.") && !["eyebrow", "title", "lead"].some((n) => key.endsWith(`.${n}`)));
    expect(UP_WORD_FIELDS.map((f) => f.key).filter((key) => !seen.has(key) && !elsewhere(key))).toEqual([]);
  }, 60_000);

  it("and every piece of a page's wording is read by a page, or by what describes it", () => {
    const here = import.meta.dirname;
    const source = [...readdirSync(here).filter((f) => f.endsWith(".tsx") && !f.includes(".test.")).map((f) => path.join(here, f)), path.resolve(here, "../../../../shared/upMeta.ts")].map((f) => readFileSync(f, "utf8")).join("\n");
    const keys = UP_PAGE_KEYS.flatMap((page) => Object.keys(UP_PAGES[page].words).map((name) => `page.${page}.${name}`));
    // A Council's page reads its four ways as a list.
    const listed = new Set<string>(UP_COUNCIL_WAYS.flatMap((w) => [w.title, w.words]));
    expect(keys.filter((key) => !listed.has(key) && !source.includes(`"${key}"`))).toEqual([]);
  });

  it("show on the ring, whichever Quest it opens on", () => {
    const ring = textOf(renderToStaticMarkup(<Router ssrPath="/"><UpWordsProvider value={marked}><QuestRing missionCount={() => 1} /></UpWordsProvider></Router>));
    expect(leftovers(ring)).toEqual([]);
    expect(shown(ring)).toHaveLength(1);
  });

  it("leave none in what the server draws, describes or writes for readers without JavaScript", () => {
    const paths = ["/", "/quests", ...UP_LEAGUE_KEYS.map((l) => `/leagues/${l}`), ...UP_QUESTS.flatMap((q) => [`/quests/${q.slug}`, `/quests/${q.slug}/council`]), ...UP_ROUTE_PATTERNS.filter((r) => !r.includes(":"))];
    for (const path of new Set(paths)) {
      const content = getUpPageContent(path, null, marked);
      const text = [content.title, content.description, textOf(content.bodyHtml), JSON.stringify(content.jsonld ?? ""), textOf(upFirstPaintHtml("", path, { words: marked }) ?? "")].join("\n");
      expect([path, leftovers(text)]).toEqual([path, []]);
    }
  });
});
