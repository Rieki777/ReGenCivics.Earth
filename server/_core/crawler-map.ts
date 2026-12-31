/**
 * /map for a reader without JavaScript.
 *
 * The page draws its map with JavaScript. A reader that runs none gets these
 * words: each accepted land project by name and place, with a link to its own
 * page on this site.
 *
 * The rows are the public project list's (GET /api/federation/projects.json).
 * They come from the same read through the same function (federationProjects
 * in server/lib/public-projects.ts), so the words and the JSON hold the same
 * projects in the same order. A project is on the list once it is accepted
 * (isPublicProject in shared/projectStatus.ts).
 *
 * Of each project the words give three things the list gives: its name, its
 * place and its page. Nothing else of the list or of the application is
 * printed or held.
 *
 * Every other word is one the site already says. The heading and the two
 * closing links carry the labels the hub's llms.txt prints for them, and the
 * opening sentence is the page's own description (shared/machinePages.ts).
 * With no accepted project, or no answer from the database, the words are
 * the heading, that sentence and the two links, and no list.
 *
 * The words set no title and no description: the route table holds the
 * page's own (server/_core/vite.ts).
 */
import * as db from "../db";
import { federationProjects } from "../lib/public-projects";
import { withLimit } from "../lib/timeLimit";
import { FEED_LINKS, HUB_PAGES, PAGE_DESCRIPTIONS } from "../../shared/machinePages";
import { placeLine } from "../../shared/placeLine";
import { absoluteSiteUrl } from "../../shared/siteContext";
import { escapeHtml, plain, wrapForInjection, type CrawlerContent } from "./crawler-content";

/** What the words say of one project: these fields of its row in the public project list. */
export type MapProject = {
  name: string;
  location: string | null;
  country: string | null;
  /** The project's own page on this site, as the list gives it. */
  profileUrl: string;
};

// ── The read ─────────────────────────────────────────────────────────────────
// One question to the database, the one the public project list asks
// (db.getAllApplications), and one at a time: everyone who asks while it is
// out shares its answer. The answer is held ten minutes, as the lists of
// /campaigns and /bounties are. A read that fails, or takes longer than two
// seconds, counts as no answer and is asked again after half a minute. Each
// read with no answer writes one line in the server's log, with the reason.
//
// A program that reads the page waits four seconds for its words
// (server/_core/vite.ts), so the limit here ends first and the fixed words
// are served.
const MAP_KEPT_MS = 10 * 60 * 1000;
const MAP_RETRY_MS = 30 * 1000;
export const MAP_READ_LIMIT_MS = 2000;

let listRead: { until: number; value: Promise<MapProject[] | null> } | null = null;

/** The accepted projects in the list's own order, or null with no answer in time. */
async function askProjects(): Promise<MapProject[] | null> {
  try {
    return await withLimit(MAP_READ_LIMIT_MS, async () =>
      federationProjects(await db.getAllApplications()).map(({ name, location, country, profileUrl }) => ({ name, location, country, profileUrl })),
    );
  } catch (err) {
    console.warn("[crawler-map] no answer from the project list:", (err as Error)?.message);
    return null;
  }
}

/** The accepted projects, read once for everyone who asks while the answer is held. */
function readMapProjects(): Promise<MapProject[] | null> {
  const now = Date.now();
  if (listRead && now < listRead.until) return listRead.value;
  const entry = { until: now + MAP_KEPT_MS, value: askProjects() };
  listRead = entry;
  void entry.value.then((projects) => {
    if (!projects) entry.until = Math.min(entry.until, Date.now() + MAP_RETRY_MS);
  });
  return entry.value;
}

// ── The words ────────────────────────────────────────────────────────────────

/** A hub page's label, as the hub's llms.txt prints it. */
function labelOf(pagePath: string): string {
  return HUB_PAGES.find((page) => page.path === pagePath)?.label ?? pagePath;
}

/** A link to an address on this site. */
function link(pagePath: string, label: string): string {
  return `<a href="${escapeHtml(absoluteSiteUrl(pagePath))}">${escapeHtml(label)}</a>`;
}

/**
 * One project: its name as a link to its own page, then its place, said once
 * (shared/placeLine.ts). Stored text is decoded once and escaped, as the
 * project's own page writes it.
 */
function projectHtml(project: MapProject): string {
  const name = plain(project.name) || "Land project";
  const place = placeLine(plain(project.location), plain(project.country));
  return `<li><a href="${escapeHtml(project.profileUrl)}">${escapeHtml(name)}</a>${place ? `, ${escapeHtml(place)}` : ""}</li>`;
}

/**
 * /map, for one reading of the accepted projects. The heading, the opening
 * sentence and the two links are the same in every state. The list and the
 * heading over it are written only when there is a project to list.
 */
export function mapContent(projects: readonly MapProject[] | null): CrawlerContent {
  const landLabel = labelOf("/land");
  const listed = (projects ?? []).map(projectHtml);
  const list = listed.length
    ? `<h2>${escapeHtml(landLabel)}</h2>
        <ul>${listed.join("")}</ul>`
    : "";

  const inner = `
      <article>
        <h1>${escapeHtml(labelOf("/map"))}</h1>
        <p>${escapeHtml(PAGE_DESCRIPTIONS["/map"])}</p>
        ${list}
        <p>${link(FEED_LINKS.projects.path, FEED_LINKS.projects.label)}. ${link("/land", landLabel)}.</p>
      </article>
    `;

  // No title and no description here: /map has its own in the route table (server/_core/vite.ts).
  return { bodyHtml: wrapForInjection(inner) };
}

/** /map as it stands now. One wait on the database when the list is due, and none while it is held. */
export async function getMapContent(): Promise<CrawlerContent | null> {
  return mapContent(await readMapProjects());
}
