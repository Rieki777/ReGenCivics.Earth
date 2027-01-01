import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { getUpQuest, UP_QUEST_SLUGS } from "@shared/upGame";
import { upQuestIsTold, upQuestTelling } from "@shared/upQuestFuture";
import { UP_WORD_FIELDS } from "@shared/upWordFields";
import type { UpWords } from "@shared/upWords";
import { upWordsTag } from "../../../../server/_core/up-crawler";
import { UP_REPAINT_JS, upFirstPaintHtml, upNavHtml } from "../../../../server/_core/up-first-paint";
import UpCouncil from "./UpCouncil";
import { UpCouncilView, type CouncilMember } from "./UpCouncilView";
import { UpHomeHero } from "./UpHomeHero";
import UpNav from "./UpNav";
import UpQuest from "./UpQuest";
import { UpQuestRest, type QuestPerson } from "./UpQuestRest";
import { UpQuestView } from "./UpQuestView";
import UpQuests from "./UpQuests";
import { UpWordsFromPage, wordsInPage } from "./UpWordsFromPage";

// UpNav as a signed-out visitor sees it, which is what the server draws.
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: false, loading: false, user: null }) }));
// The pages as the app first renders them: the Upgrades still on their way.
vi.mock("@/lib/trpc", () => {
  const loading = { useQuery: () => ({ data: undefined, isLoading: true }) };
  // The edited words come inside the page, so nothing is asked for.
  const upWords = { newestForEditor: loading, current: { useQuery: (_input: undefined, opts: { initialData?: unknown }) => ({ data: opts.initialData }) } };
  const act = { useMutation: () => ({ mutate: () => {}, isPending: false }) };
  return { trpc: { useUtils: () => ({}), upGame: { overview: loading, me: loading, joinQuest: act, leaveQuest: act }, upCouncil: { council: loading }, upWords } };
});

/**
 * Elements, sorted attributes and text, in document order: the same page
 * whatever the attribute order or entity spelling.
 */
function canon(html: string): string[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const out: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as Element;
      // React 19's server renderer adds image preload hints that a browser render never has.
      if (el.tagName === "LINK") return;
      const attrs = [...el.attributes].map((a) => `${a.name}=${a.value}`).sort().join(" ");
      out.push(`<${el.tagName.toLowerCase()} ${attrs}>`);
      el.childNodes.forEach(walk);
      out.push(`</${el.tagName.toLowerCase()}>`);
    } else if (n.nodeType === Node.TEXT_NODE) {
      const t = (n.textContent ?? "").replace(/\s+/g, " ").trim();
      if (t) out.push(t);
    }
  };
  doc.body.childNodes.forEach(walk);
  return out;
}

/** What the server put inside <main>. */
function drawnMain(base: string, appPath: string, now?: Date, words?: UpWords): string {
  const html = upFirstPaintHtml(base, appPath, { now, words });
  if (!html) throw new Error(`nothing drawn for ${appPath}`);
  return html.slice(html.indexOf('<main id="up-main" class="up-main">') + 35, html.lastIndexOf("</main>"));
}

/** A component as the app mounts it at this path. */
function mounted(base: string, appPath: string, el: ReactElement): string {
  return renderToStaticMarkup(<Router base={base} ssrPath={base + appPath}>{el}</Router>);
}

describe("the server's first paint matches the app (ADR-82, ADR-85)", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
  });
  afterEach(() => vi.useRealTimers());

  it("draws the home hero exactly as UpHomeHero renders it", () => {
    expect(canon(drawnMain("", "/", now))).toEqual(canon(mounted("", "/", <UpHomeHero now={now} />)));
  });

  it("draws the nav exactly as UpNav renders it signed out, menu closed", () => {
    for (const path of ["/", "/quests", "/quests/nutritious-food", "/quests/nutritious-food/council"]) {
      expect(canon(upNavHtml("", path, now))).toEqual(canon(mounted("", path, <UpNav />)));
      expect(canon(upNavHtml("/up", path, now))).toEqual(canon(mounted("/up", path, <UpNav />)));
    }
    expect(upNavHtml("", "/quests/nutritious-food", now)).toContain('href="/quests" aria-current="page"');
    expect(upNavHtml("", "/", now)).not.toContain("aria-current");
  });

  // The page around the view counts too: a line added to UpQuest.tsx outside
  // UpQuestView would appear only once the app had loaded, and move the page.
  it("draws the Quest list and every Quest as the app first renders them", () => {
    for (const base of ["", "/up"]) {
      expect(canon(drawnMain(base, "/quests"))).toEqual(canon(mounted(base, "/quests", <UpQuests />)));
      for (const slug of UP_QUEST_SLUGS) {
        const path = `/quests/${slug}`;
        expect(canon(drawnMain(base, path))).toEqual(canon(mounted(base, path, <UpQuest slug={slug} />)));
      }
    }
  });

  it("draws every Council as the app first renders it", () => {
    for (const base of ["", "/up"]) {
      for (const slug of UP_QUEST_SLUGS) {
        const path = `/quests/${slug}/council`;
        expect(canon(drawnMain(base, path))).toEqual(canon(mounted(base, path, <UpCouncil slug={slug} />)));
      }
    }
  });

  it("claims nothing about who is on a Council until it knows, and holds the page under it", () => {
    const quest = getUpQuest("nutritious-food")!;
    const page = (members: CouncilMember[] | null, failed?: ReactElement) =>
      mounted("", "/quests/nutritious-food/council", <UpCouncilView quest={quest} members={members} failed={failed}><p>The rest</p></UpCouncilView>);
    const waiting = page(null);
    expect(waiting).toContain("Opening the Council.");
    expect(waiting).toContain("up-loading-rest");
    for (const later of ["being gathered", "How someone joins"]) expect(waiting).not.toContain(later);
    const ana: CouncilMember = { id: 1, name: "Ana Ribeiro", kind: "member", councilRole: null, line: null, organisation: null, isFounding: true };
    for (const known of [page([]), page([ana]), page(null, <p>This Council didn't load.</p>)]) {
      expect(known).toContain("How someone joins");
      expect(known).not.toContain("Opening the Council.");
      expect(known).not.toContain("up-loading-rest");
    }
    expect(page([ana])).toContain("Ana Ribeiro");
    expect(page([ana])).not.toContain("Each name appears here");
  });

  it("draws an editor's words the same in both, from the one set inside the page", () => {
    // Every piece changed, in words that would break a page that printed them raw.
    const words = Object.fromEntries(UP_WORD_FIELDS.map((f, i) => [f.key, `Words ${i} & "more", 1 < 2 {{NONCE}} $& $' done`]));
    document.body.innerHTML = upWordsTag(words);
    try {
      expect(wordsInPage()).toEqual(words);
      const app = (path: string, page: ReactElement) => canon(mounted("", path, <UpWordsFromPage>{page}</UpWordsFromPage>));
      const drawn = (path: string) => canon(drawnMain("", path, undefined, words));
      expect(drawn("/quests")).toEqual(app("/quests", <UpQuests />));
      for (const slug of UP_QUEST_SLUGS) {
        const path = `/quests/${slug}`;
        expect(drawn(path)).toEqual(app(path, <UpQuest slug={slug} />));
        const page = drawn(path).join(" ");
        for (const part of ["opening", "line"]) expect(page).toContain(words[`quest.${slug}.${part}`]);
        // They are United Planet's own words now, so nothing calls them an example or says nobody has told it.
        expect(page).not.toContain("An example of its achieved future");
        expect(page).not.toContain("Nobody has told this future yet.");
      }
    } finally {
      document.body.innerHTML = "";
    }
  });

  it("reads no words from a page without them, or with something else in their place", () => {
    expect(wordsInPage()).toBeNull();
    for (const [sent, read] of [["not json", null], ["[1]", null], ["null", null], ['{"a":"b","c":1}', { a: "b" }]] as const) {
      document.body.innerHTML = `<script type="application/json" id="up-words">${sent}</script>`;
      expect(wordsInPage()).toEqual(read);
    }
    document.body.innerHTML = "";
  });

  it("claims no Upgrade count before the Upgrades have loaded", () => {
    expect(drawnMain("", "/quests")).not.toMatch(/\d+ Upgrades? so far/);
    expect(drawnMain("", "/quests/nutritious-food")).not.toContain("up-stat-value");
  });

  it("shows a Quest's score only once a count is above zero", () => {
    // Every live Quest scored 0 five times on 2026-12-22, at the top of its page.
    const quest = getUpQuest("nutritious-food")!;
    const upgrade = (status: string, teams: number) =>
      [{ slug: "a", title: "A", story: "A", questSlugs: ["nutritious-food"], status, signals: 2, teams }] as unknown as Parameters<typeof UpQuestView>[0]["upgrades"];
    const page = (upgrades: Parameters<typeof UpQuestView>[0]["upgrades"]) => mounted("", "/quests/nutritious-food", <UpQuestView quest={quest} upgrades={upgrades} />);
    const quiet = page(upgrade("sample", 0));
    expect(quiet).not.toContain("up-stat-value");
    for (const live of [page(upgrade("curated", 0)), page(upgrade("proposed", 0)), page(upgrade("sample", 1))]) {
      expect(live).toContain("up-stat-value");
    }
  });

  it("says the Upgrades are examples while every one of them is a sample", () => {
    const quest = getUpQuest("nutritious-food")!;
    const page = (...statuses: string[]) =>
      mounted("", "/quests/nutritious-food", <UpQuestView quest={quest} upgrades={statuses.map((status, i) => ({ slug: `s${i}`, title: "A", story: "A", questSlugs: ["nutritious-food"], status, signals: 0, teams: 0 })) as unknown as Parameters<typeof UpQuestView>[0]["upgrades"]} />);
    expect(page("sample", "sample")).toContain("These are examples");
    expect(page("sample", "curated")).not.toContain("These are examples");
    expect(page()).not.toContain("These are examples");
  });

  it("draws nothing below the missions until they have loaded, so nothing there moves", () => {
    const quest = getUpQuest("nutritious-food")!;
    const page = (upgrades: Parameters<typeof UpQuestView>[0]["upgrades"]) =>
      mounted("", "/quests/nutritious-food", <UpQuestView quest={quest} upgrades={upgrades}><p>The rest of the page</p></UpQuestView>);
    expect(page(null)).not.toContain("The rest of the page");
    expect(page([])).toContain("The rest of the page");
  });

  it("opens every Quest on its future, and says so when nobody has told it", () => {
    for (const slug of UP_QUEST_SLUGS) {
      const telling = upQuestTelling(slug);
      const page = canon(drawnMain("", `/quests/${slug}`)).join(" ");
      if (telling) expect(page).toContain(telling);
      expect(page.includes("Nobody has told this future yet.")).toBe(!upQuestIsTold(slug));
      // Its missions are offered whether or not the telling shows, from the first paint on.
      expect(page.includes("Join one of its missions")).toBe(upQuestIsTold(slug));
      expect(page.includes("still to come")).toBe(!upQuestIsTold(slug));
      // A made-up future says it is an example before anyone reads it as news.
      const label = page.indexOf("An example of its achieved future");
      if (telling) expect(label).toBeLessThan(page.indexOf(telling));
      expect(label > 0).toBe(Boolean(telling));
    }
  });

  it("claims nothing about the Council until it has loaded, and holds the page under it", () => {
    const quest = getUpQuest("nutritious-food")!;
    const page = (people: QuestPerson[] | null) => mounted("", "/quests/nutritious-food", <UpQuestRest quest={quest} people={people} now={now} />);
    const waiting = page(null);
    expect(waiting).toContain("Opening the Council.");
    expect(waiting).toContain("up-circle");
    expect(waiting).not.toContain("being gathered");
    // The button and the section under it wait too: the names go above them.
    expect(waiting).not.toContain("Meet this Council");
    expect(waiting).not.toContain("up-q-partner");
    const empty = page([]);
    expect(empty).toContain("The founding Council is being gathered.");
    expect(empty).not.toContain("up-quest-people");
    expect(empty).toContain("up-q-partner");
    expect(page([{ id: 1, name: "Ana Ribeiro", kind: "member", councilRole: null, organisation: null }])).toContain("Ana Ribeiro");
  });

  it("draws nothing for a page it doesn't know, or for a signed-in visitor's home", () => {
    expect(upFirstPaintHtml("", "/quests/no-such-quest")).toBeUndefined();
    expect(upFirstPaintHtml("", "/quests/nutritious-food/more")).toBeUndefined();
    expect(upFirstPaintHtml("", "/quests/no-such-quest/council")).toBeUndefined();
    expect(upFirstPaintHtml("", "/quests/nutritious-food/council/more")).toBeUndefined();
    expect(upFirstPaintHtml("", "/passport")).toBeUndefined();
    expect(upFirstPaintHtml("", "/", { signedIn: true })).toBeUndefined();
  });

  it("says when it was drawn without a session, which the home page relies on", () => {
    expect(upFirstPaintHtml("", "/quests")).toContain(" data-signed-out>");
    expect(upFirstPaintHtml("", "/quests", { signedIn: true })).not.toContain("data-signed-out");
  });

  it("carries the date-dependent words of the day it is served", () => {
    const html = upFirstPaintHtml("", "/", { now });
    expect(html).toContain("Davos in 31 days");
    expect(html).toContain("Three are launching, and all sixteen are open to explore.");
    const during = upFirstPaintHtml("", "/", { now: new Date("2027-01-19T12:00:00Z") });
    expect(during).toContain("Live in Davos");
    expect(during).toContain("Future Quests is playing in Davos this week.");
  });

  it("prefixes its links under /up, and keeps one h1", () => {
    for (const path of ["/", "/quests", "/quests/nutritious-food", "/quests/nutritious-food/council"]) {
      const html = upFirstPaintHtml("/up", path, { now })!;
      expect(html).toContain('href="/up/quests"');
      expect(html).toContain('href="/up/games"');
      expect(html).not.toMatch(/href="\/(?!up[/"])/);
      expect(html.match(/<h1/g)).toHaveLength(1);
      expect(html.startsWith('<div id="up-first-paint" class="up-root" data-signed-out>')).toBe(true);
    }
  });
});

describe("the drawing's words again when Averta arrives", () => {
  const fonts = Object.getOwnPropertyDescriptor(document, "fonts");
  let arrive: EventTarget;
  const words = () => [...document.querySelectorAll("main h1, main p")];
  beforeEach(() => {
    arrive = new EventTarget();
    Object.defineProperty(document, "fonts", { configurable: true, value: arrive });
    document.body.innerHTML = `${upFirstPaintHtml("", "/quests/nutritious-food")}<div id="root"></div>`;
    // The script in the drawing, as the page runs it.
    const script = document.querySelector("#up-first-paint script")!;
    expect(script.getAttribute("nonce")).toBe("{{NONCE}}");
    expect(script.textContent).toBe(UP_REPAINT_JS);
    new Function(script.textContent!)();
  });
  afterEach(() => {
    if (fonts) Object.defineProperty(document, "fonts", fonts);
    else Reflect.deleteProperty(document, "fonts");
    document.body.innerHTML = "";
  });

  it("puts the same words in new elements, and changes nothing else", () => {
    const before = words();
    const html = document.body.innerHTML;
    const button = document.querySelector("main .up-btn");
    arrive.dispatchEvent(new Event("loadingdone"));
    expect(document.body.innerHTML).toBe(html);
    expect(before.length).toBeGreaterThan(4);
    expect(words().filter((e) => before.includes(e))).toEqual([]);
    expect(document.querySelector("main .up-btn")).toBe(button);
  });

  it("leaves alone what someone has focused", () => {
    const link = document.querySelector<HTMLElement>("main p a")!;
    link.focus();
    arrive.dispatchEvent(new Event("loadingdone"));
    expect(document.activeElement).toBe(link);
    expect(link.isConnected).toBe(true);
  });

  it("does nothing once the app has taken the drawing away", () => {
    document.getElementById("up-first-paint")!.remove();
    expect(() => arrive.dispatchEvent(new Event("loadingdone"))).not.toThrow();
  });
});
