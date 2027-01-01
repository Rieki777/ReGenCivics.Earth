/**
 * Which addresses name a record that exists (server/lib/recordExists.ts).
 *
 * The table is held to shared/appRoutes.ts, so a new route with a parameter
 * needs a place in it or a reason here. There is no database in this file, so
 * a family that asks it says "unknown": its questions are in
 * server/record-questions.test.ts. The address is held to the app's own
 * router, so the server reads a name the way the page does. What the server
 * answers is in server/made-up-records-served.test.ts.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Route, Router } from "wouter";
import { APP_ROUTE_PATTERNS } from "@shared/appRoutes";
import { songFromSlug, PLAYLIST } from "@shared/hymns";
import { MULTIPLAYER_QUESTS } from "@shared/multiplayerQuests";
import { FIRST_BOARD_WEEK, hasSessionBoard, LAST_BOARD_WEEK } from "@shared/sessionBoard";
import { isYoutubeVideoId } from "@shared/youtubeVideoId";
import { blogPosts } from "../client/src/data/blogPosts";
import { songFromSlug as songThePlayerFinds } from "../client/src/utils/songSlug";
import { NEVER_JUDGED, RECORD_FAMILIES, recordStanding } from "./lib/recordExists";
import { DATABASE_FAMILIES } from "./lib/recordQuestions";

/** Routes this table leaves alone, each with its reason. */
const LEFT_ALONE: Record<string, string> = {
  "/admin/application/:id": "The admin area, behind sign-in.",
  "/campaign/:id/analytics": "A steward's page about their own campaign, behind sign-in.",
  "/campaign/:id/manage": "A steward's page about their own campaign, behind sign-in.",
  "/gov/:slug/backfield": "A working page of a governance space, and the page has no words of its own for a space nobody made.",
  "/learn/:slug": "server/_core/vite.ts has its own rule for an article nobody wrote, and its own canonical.",
  "/messages/:conversationId?": "A member's private messages, behind sign-in.",
};

type AuditHost = { id: string; neverJudged: Record<string, string>; routeExamples: Record<string, string> };
const facts = JSON.parse(readFileSync(new URL("../scripts/llm-audit/facts.json", import.meta.url), "utf8")) as { hosts: AuditHost[] };
const hub = facts.hosts.find((host) => host.id === "hub")!;

// No database stands behind this file, also where the run has one: getDb reads the address when it is asked.
beforeAll(() => { vi.stubEnv("DATABASE_URL", ""); });
afterAll(() => { vi.unstubAllEnvs(); });

describe("the table and the app's routes", () => {
  const withParameter = APP_ROUTE_PATTERNS.filter((route) => route.includes(":"));

  it("gives every route with a parameter a place, and names no route the app lacks", () => {
    const placed = [...Object.keys(RECORD_FAMILIES), ...Object.keys(NEVER_JUDGED), ...Object.keys(LEFT_ALONE)];
    expect([...new Set(placed)].sort()).toEqual([...withParameter].sort());
    expect(placed.filter((route, i) => placed.indexOf(route) !== i)).toEqual([]);
    for (const reason of [...Object.values(NEVER_JUDGED), ...Object.values(LEFT_ALONE)]) expect(reason.length).toBeGreaterThan(20);
  });

  it("says unknown for every route outside the families, whatever name the address carries", async () => {
    for (const route of withParameter.filter((r) => !(r in RECORD_FAMILIES))) {
      for (const name of ["made-up-name-xyz", "999999991", "1"]) {
        expect(await recordStanding(route.replace(/:\w+\??/, name)), route).toBe("unknown");
      }
    }
    for (const route of APP_ROUTE_PATTERNS.filter((r) => !r.includes(":"))) expect(await recordStanding(route), route).toBe("unknown");
    expect(await recordStanding("/totally-made-up-route")).toBe("unknown");
  });

  it("says unknown for every record the database knows, where there is no database", async () => {
    for (const route of Object.keys(DATABASE_FAMILIES)) expect(await recordStanding(route.replace(/:\w+/, "999999991")), route).toBe("unknown");
  });

  it("is held to the audit: the same three families are never judged, and no stored example is missing", async () => {
    expect(Object.keys(hub.neverJudged).sort()).toEqual(Object.keys(NEVER_JUDGED).sort());
    for (const example of Object.values(hub.routeExamples)) expect(await recordStanding(example), example).not.toBe("missing");
  });
});

describe("the names each family knows", () => {
  it("has a board for each week the page has one for", async () => {
    for (let week = FIRST_BOARD_WEEK; week <= LAST_BOARD_WEEK; week++) expect(await recordStanding(`/season2/week/${week}`)).toBe("exists");
    for (const week of [0, 1, LAST_BOARD_WEEK + 1, 2.5, -3, "four", 999999991]) {
      expect(await recordStanding(`/season2/week/${week}`), String(week)).toBe("missing");
    }
  });

  it("goes by the eleven-character form of a film's id", async () => {
    for (const id of ["dQw4w9WgXcQ", "IiGZBOB8QlM", "a_b-c_d-e_f"]) expect(await recordStanding(`/watch/${id}`)).toBe("exists");
    for (const id of ["999999991", "dQw4w9WgXc", "dQw4w9WgXcQQ", "dQw4w9WgXc!"]) expect(await recordStanding(`/watch/${id}`), id).toBe("missing");
  });

  it("knows every song on the playlist, by the slug the player reads", async () => {
    for (const song of PLAYLIST) expect(await recordStanding(`/hymn-book/${song.slug}`)).toBe("exists");
    for (const slug of ["made-up-song", "We-Are-The-Land", "constructor"]) expect(await recordStanding(`/hymn-book/${slug}`), slug).toBe("missing");
  });

  it("knows every quest the board draws, by slug, by number or key, and by title", async () => {
    for (const name of [
      "fire", "0", "quest-0", // the first
      "saving-seeds", "2", "Saving-Seeds", // a rite
      "fasting", "13", // a routine quest, which has no slug of its own
      "love-to-heal-your-body", "food-foresting", "honey-moon", "epic-block-food-forest",
    ]) {
      expect(await recordStanding(`/quest/${name}`), name).toBe("exists");
    }
    for (const name of ["zz-llm-audit-not-here", "15", "quest-15", "quest-undefined", "undefined"]) {
      expect(await recordStanding(`/quest/${name}`), name).toBe("missing");
    }
    // A crew quest counts once players can see it. A draft reads like a quest nobody wrote.
    for (const quest of MULTIPLAYER_QUESTS) {
      for (const name of [quest.slug, quest.questId]) {
        expect(await recordStanding(`/quest/${name}`), name).toBe(quest.status === "live" ? "exists" : "missing");
      }
    }
  });

  it("knows a post the files hold, and leaves every other one to the database", async () => {
    for (const post of blogPosts) expect(await recordStanding(`/blog/${post.slug}`)).toBe("exists");
    expect(await recordStanding("/blog/made-up-post")).toBe("unknown");
  });
});

/** The parameter the app's router hands the page at this address, or null where the route does not fit. */
function asThePageReads(route: string, path: string): string | null {
  let read: string | null = null;
  renderToStaticMarkup(
    createElement(
      Router,
      // wouter asks for children among the props; the route below is what it draws.
      { ssrPath: path, children: null },
      createElement(Route, {
        path: route,
        children: (params: Record<string, string>) => {
          read = Object.entries(params).find(([key]) => key !== "0")![1];
          return null;
        },
      } as never),
    ),
  );
  return read;
}

describe("the address is read the way the page reads it", () => {
  const PAGES: Array<[route: string, draws: (name: string) => boolean, addresses: string[]]> = [
    ["/season2/week/:week", (name) => hasSessionBoard(Number(name)), [
      "/season2/week/4", "/season2/week/4/", "/season2/week/%34", "/season2/week/04", "/season2/week/4%20", "/Season2/Week/4",
      "/season2/week/+4", "/season2/week/%2B4", "/season2/week/99", "/season2/week/99/", "/season2/week/%39%39",
    ]],
    ["/watch/:videoId", isYoutubeVideoId, [
      "/watch/dQw4w9WgXcQ", "/watch/dQw4w9WgXcQ/", "/watch/%64Qw4w9WgXcQ", "/Watch/dQw4w9WgXcQ", "/watch/dQw4w9WgXcQ%20",
      "/watch/dQw4w9WgXc%2F", "/watch/%2564Qw4w9WgXcQ", "/watch/made-up", "/watch/%C3%A9%C3%A9",
    ]],
    ["/hymn-book/:slug", (name) => songFromSlug(name) !== null, [
      "/hymn-book/we-are-the-land", "/hymn-book/we-are-the-land/", "/hymn-book/we%2Dare%2Dthe%2Dland", "/HYMN-BOOK/we-are-the-land",
      "/hymn-book/we-are-the-land%0A", "/hymn-book/We-Are-The-Land", "/hymn-book/we%252Dare%252Dthe%252Dland", "/hymn-book/%2F",
    ]],
  ];

  it.each(PAGES)("under %s", async (route, draws, addresses) => {
    const standings = new Set<string>();
    for (const address of addresses) {
      const name = asThePageReads(route, address);
      expect(name, address).not.toBeNull();
      const standing = await recordStanding(address);
      expect(standing, address).toBe(draws(name!) ? "exists" : "missing");
      standings.add(standing);
    }
    // The list holds both kinds, so neither answer passes for all of them.
    expect([...standings].sort()).toEqual(["exists", "missing"]);
  });

  it("goes by the rule each page's own file holds", () => {
    // The rules above are written out here, so each page's file is held to the same words.
    const page = (name: string) => readFileSync(new URL(`../client/src/pages/${name}.tsx`, import.meta.url), "utf8");
    expect(page("SessionBoard")).toContain("const week = Number(params.week);\n  if (!hasSessionBoard(week)) return <NoBoard />;");
    expect(page("Watch")).toContain('const videoId = params?.videoId ?? "";\n  const valid = isYoutubeVideoId(videoId);');
    expect(page("HymnPlayer")).toContain("const song = params.slug ? songFromSlug(params.slug) : null");
    expect(songThePlayerFinds).toBe(songFromSlug);
  });

  it("says unknown for an address that cannot be decoded", async () => {
    for (const address of ["/hymn-book/%E0%A4%A", "/watch/%", "/watch/%zz", "/season2/week/4%", "/quest/%C3", "/%/made-up"]) {
      expect(await recordStanding(address), address).toBe("unknown");
    }
  });

  it("leaves an address of another shape unknown", async () => {
    for (const address of ["/watch", "/watch/", "/watch/one/two", "/watch/made-up//", "/x/watch/made-up", "/hymn-book"]) {
      expect(await recordStanding(address), address).toBe("unknown");
    }
  });
});
