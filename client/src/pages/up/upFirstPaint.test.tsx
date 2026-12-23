import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { getUpQuest, UP_QUEST_SLUGS } from "@shared/upGame";
import { upFirstPaintHtml, upNavHtml } from "../../../../server/_core/up-first-paint";
import { UpHomeHero } from "./UpHomeHero";
import UpNav from "./UpNav";
import UpQuest from "./UpQuest";
import { UpQuestView } from "./UpQuestView";
import UpQuests from "./UpQuests";

// UpNav as a signed-out visitor sees it, which is what the server draws.
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: false, loading: false, user: null }) }));
// The pages as the app first renders them: the Upgrades still on their way.
vi.mock("@/lib/trpc", () => {
  const loading = { useQuery: () => ({ data: undefined, isLoading: true }) };
  return { trpc: { upGame: { overview: loading, me: loading } } };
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
function drawnMain(base: string, appPath: string, now?: Date): string {
  const html = upFirstPaintHtml(base, appPath, { now });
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
    for (const path of ["/", "/quests", "/quests/nutritious-food"]) {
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

  it("draws nothing below the Upgrades until they have loaded, so nothing there moves", () => {
    const quest = getUpQuest("nutritious-food")!;
    expect(drawnMain("", "/quests/nutritious-food")).not.toContain("The Quest Council");
    expect(mounted("", "/quests/nutritious-food", <UpQuestView quest={quest} upgrades={[]} />)).toContain("The Quest Council");
  });

  it("draws nothing for a page it doesn't know, or for a signed-in visitor's home", () => {
    expect(upFirstPaintHtml("", "/quests/no-such-quest")).toBeUndefined();
    expect(upFirstPaintHtml("", "/quests/nutritious-food/more")).toBeUndefined();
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
    for (const path of ["/", "/quests", "/quests/nutritious-food"]) {
      const html = upFirstPaintHtml("/up", path, { now })!;
      expect(html).toContain('href="/up/quests"');
      expect(html).toContain('href="/up/games"');
      expect(html).not.toMatch(/href="\/(?!up[/"])/);
      expect(html.match(/<h1/g)).toHaveLength(1);
      expect(html.startsWith('<div id="up-first-paint" class="up-root" data-signed-out>')).toBe(true);
    }
  });
});
